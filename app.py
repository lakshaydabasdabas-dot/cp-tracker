#!/usr/bin/env python3
"""CP Contest & Rating Tracker — public weekly (Sunday-to-Sunday) & platform-wise tracker."""

from __future__ import annotations

import hashlib
import hmac
import json
import mimetypes
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from contextlib import closing, contextmanager
from datetime import datetime, timedelta, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from typing import Iterator

DB_PATH = Path(__file__).resolve().parent / "cp_tracker.db"
DIST_DIR = Path(__file__).resolve().parent / "frontend" / "dist"
USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"
IST = timezone(timedelta(hours=5, minutes=30))
PLATFORMS = ("codeforces", "leetcode", "codechef", "atcoder", "hackerrank")
PLATFORM_LABELS = {
    "codeforces": "Codeforces",
    "leetcode": "LeetCode",
    "codechef": "CodeChef",
    "atcoder": "AtCoder",
    "hackerrank": "HackerRank",
}
HANDLE_RE = re.compile(r"^[A-Za-z0-9._-]+$")
PIN_RE = re.compile(r"^\d{8}$")
MAX_PIN_FAILS = 5
PIN_LOCK_SEC = 15 * 60
MAX_BODY_BYTES = 16384
MAX_HTTP_BYTES = 5 * 1024 * 1024
MAX_NAME_LEN = 80
MAX_COLLEGE_LEN = 100
MAX_LINKEDIN_LEN = 120
MAX_BIO_LEN = 400
MAX_HANDLE_LEN = 60
MAX_WEEKS_AGO = 520
SYNC_COOLDOWN_SEC = 60

_SYNC_LOCK = threading.Lock()
_MANUAL_SYNC_LOCK = threading.Lock()
_LAST_MANUAL_SYNC_TS = 0.0

FALLBACK_HTML = (
    "<!doctype html><html lang='en'><head><meta charset='utf-8'/>"
    "<title>CP Weekly Tracker</title></head>"
    "<body style='background:#06070a;color:#f1f5f9;font-family:system-ui;padding:2rem'>"
    "<h1>CP Weekly Tracker</h1>"
    "<p>Frontend build not found in <code>frontend/dist</code>. Run <code>npm run build</code>.</p>"
    "</body></html>"
)


@contextmanager
def _db() -> Iterator[sqlite3.Connection]:
    with closing(sqlite3.connect(DB_PATH, timeout=15.0)) as conn:
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON")
        conn.execute("PRAGMA busy_timeout = 15000")
        try:
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise


def init_db() -> None:
    with _db() as conn:
        conn.execute("PRAGMA journal_mode = WAL")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS people (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                member_id TEXT,
                name TEXT NOT NULL,
                codeforces TEXT DEFAULT '',
                leetcode TEXT DEFAULT '',
                codechef TEXT DEFAULT '',
                atcoder TEXT DEFAULT '',
                hackerrank TEXT DEFAULT '',
                profile_json TEXT DEFAULT '{}',
                created_at TEXT DEFAULT CURRENT_TIMESTAMP
            );
            CREATE UNIQUE INDEX IF NOT EXISTS idx_people_name_nocase ON people(LOWER(name));
            CREATE TABLE IF NOT EXISTS contest_history (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                platform TEXT NOT NULL,
                handle TEXT NOT NULL,
                contest_name TEXT NOT NULL,
                contest_ts INTEGER NOT NULL,
                contest_index INTEGER NOT NULL,
                old_rating REAL,
                new_rating REAL,
                rating_delta REAL,
                problems_solved INTEGER,
                rank INTEGER,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                UNIQUE(person_id, platform, contest_name, contest_ts)
            );
            CREATE TABLE IF NOT EXISTS solved_stats (
                person_id INTEGER NOT NULL REFERENCES people(id) ON DELETE CASCADE,
                platform TEXT NOT NULL,
                handle TEXT NOT NULL,
                lifetime_solved INTEGER DEFAULT 0,
                weekly_solved INTEGER DEFAULT 0,
                week_start_ts INTEGER DEFAULT 0,
                week_start_snapshot INTEGER DEFAULT 0,
                updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY(person_id, platform)
            );
        """)
        cols = {r[1] for r in conn.execute("PRAGMA table_info(people)").fetchall()}
        if "profile_json" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN profile_json TEXT DEFAULT '{}'")
        if "college" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN college TEXT DEFAULT ''")
        if "username" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN username TEXT DEFAULT ''")
        if "linkedin" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN linkedin TEXT DEFAULT ''")
        if "bio" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN bio TEXT DEFAULT ''")
        if "pin_hash" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN pin_hash TEXT DEFAULT ''")
        if "pin_fails" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN pin_fails INTEGER DEFAULT 0")
        if "pin_locked_until" not in cols:
            conn.execute("ALTER TABLE people ADD COLUMN pin_locked_until INTEGER DEFAULT 0")
        for plat in PLATFORMS:
            conn.execute(
                f"CREATE UNIQUE INDEX IF NOT EXISTS idx_people_{plat}_nocase "
                f"ON people(LOWER({plat})) WHERE {plat} != ''"
            )


def _log(msg: str) -> None:
    print(msg, file=sys.stderr, flush=True)


def _hash_pin(pin: str) -> str:
    salt = secrets.token_hex(16)
    derived = hashlib.scrypt(pin.encode("utf-8"), salt=salt.encode("utf-8"), n=16384, r=8, p=1, dklen=32).hex()
    return f"scrypt${salt}${derived}"


def _verify_pin(pin: str, stored: str | None) -> bool:
    if not stored or not isinstance(stored, str):
        return False
    parts = stored.split("$")
    if len(parts) != 3 or parts[0] != "scrypt":
        return False
    derived = hashlib.scrypt(pin.encode("utf-8"), salt=parts[1].encode("utf-8"), n=16384, r=8, p=1, dklen=32).hex()
    return hmac.compare_digest(derived, parts[2])


def _quote_handle(handle: str) -> str:
    h = handle.strip()
    if not h or len(h) > MAX_HANDLE_LEN or not HANDLE_RE.fullmatch(h):
        raise ValueError("Invalid handle format")
    return urllib.parse.quote(h, safe="")


def _http_get(url: str, data: bytes | None = None, headers: dict[str, str] | None = None) -> str:
    hdrs = {"User-Agent": USER_AGENT}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=data, headers=hdrs)
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = resp.read(MAX_HTTP_BYTES + 1)
        if len(raw) > MAX_HTTP_BYTES:
            raise ValueError("Upstream response exceeded 5 MB limit")
        return raw.decode("utf-8", errors="replace")


def _parse_codechef_all_rating(body: str) -> list[dict]:
    m = re.search(r"var all_rating\s*=\s*", body)
    if not m:
        return []
    rows, _ = json.JSONDecoder().raw_decode(body, m.end())
    return rows if isinstance(rows, list) else []


def verify_handle(platform: str, handle: str) -> str:
    """Return 'ok', 'not_found', or 'upstream_error'."""
    raw_h = handle.strip()
    try:
        h = _quote_handle(raw_h)
    except ValueError:
        return "not_found"
    try:
        if platform == "codeforces":
            d = json.loads(_http_get(f"https://codeforces.com/api/user.info?handles={h}"))
            if d.get("status") == "OK" and bool(d.get("result")):
                return "ok"
            comment = str(d.get("comment") or "").lower()
            if d.get("status") == "FAILED" and "not found" in comment:
                return "not_found"
            return "upstream_error"
        if platform == "leetcode":
            payload = json.dumps({
                "query": "query($u: String!) { matchedUser(username: $u) { username } }",
                "variables": {"u": raw_h},
            }).encode("utf-8")
            d = json.loads(_http_get(
                "https://leetcode.com/graphql",
                data=payload,
                headers={"Content-Type": "application/json"},
            ))
            if (d.get("data") or {}).get("matchedUser"):
                return "ok"
            errs = d.get("errors") or []
            if errs and not any("does not exist" in str(e.get("message") or "").lower() for e in errs if isinstance(e, dict)):
                return "upstream_error"
            return "not_found"
        if platform == "atcoder":
            body = _http_get(f"https://atcoder.jp/users/{h}")
            if re.search(rf"/users/{re.escape(raw_h)}/history(?:\"|'|\?|/|\s|$)", body, re.I):
                return "ok"
            return "not_found"
        if platform == "codechef":
            body = _http_get(f"https://www.codechef.com/users/{h}")
            has_user_link = bool(re.search(rf"/users/{re.escape(raw_h)}(?:[\"'/?#\s]|$)", body, re.I))
            has_profile_marker = ("var all_rating" in body) or ("rating-number" in body) or ("user-details-container" in body)
            return "ok" if (has_user_link and has_profile_marker) else "not_found"
        if platform == "hackerrank":
            d = json.loads(_http_get(f"https://www.hackerrank.com/rest/hackers/{h}/rating_histories_elo"))
            return "ok" if isinstance(d, dict) and isinstance(d.get("models"), list) else "upstream_error"
    except urllib.error.HTTPError as exc:
        if exc.code == 404:
            return "not_found"
        # Codeforces returns HTTP 400 with {"status":"FAILED","comment":"...not found"} for missing handles.
        if platform == "codeforces" and exc.code == 400:
            try:
                body = exc.read(4096).decode("utf-8", errors="replace")
                d = json.loads(body)
                if d.get("status") == "FAILED" and "not found" in str(d.get("comment") or "").lower():
                    return "not_found"
            except Exception:
                pass
        return "upstream_error"
    except (urllib.error.URLError, TimeoutError, OSError, json.JSONDecodeError, ValueError):
        return "upstream_error"
    return "not_found"


def _fetch_codeforces_bundle(handle: str) -> tuple[list[dict], dict | None]:
    h = _quote_handle(handle)
    rows = json.loads(_http_get(f"https://codeforces.com/api/user.rating?handle={h}")).get("result") or []
    out: list[dict] = []
    if rows:
        solved_by_cid: dict[int, set[str]] = {}
        try:
            subs = json.loads(_http_get(f"https://codeforces.com/api/user.status?handle={h}&from=1&count=300")).get("result") or []
            for s in subs:
                if s.get("verdict") == "OK" and s.get("author", {}).get("participantType") in ("CONTESTANT", "OUT_OF_COMPETITION"):
                    cid = s.get("contestId")
                    idx = s.get("problem", {}).get("index")
                    if cid and idx:
                        solved_by_cid.setdefault(cid, set()).add(idx)
        except Exception as exc:
            _log(f"[cf user.status] {handle}: {exc}")
        for i, r in enumerate(rows, start=1):
            old_r = float(r["oldRating"])
            new_r = float(r["newRating"])
            cid = r["contestId"]
            out.append({
                "contest_name": r["contestName"],
                "contest_ts": int(r["ratingUpdateTimeSeconds"]),
                "contest_index": i,
                "old_rating": old_r,
                "new_rating": new_r,
                "rating_delta": new_r - old_r,
                "problems_solved": len(solved_by_cid[cid]) if cid in solved_by_cid else None,
                "rank": int(r.get("rank") or 0),
            })
    profile: dict | None = None
    try:
        info = json.loads(_http_get(f"https://codeforces.com/api/user.info?handles={h}"))
        info_rows = info.get("result") or []
        profile = info_rows[0] if info_rows else {}
    except Exception as exc:
        _log(f"[cf user.info] {handle}: {exc}")
    return out, profile


def _fetch_leetcode_bundle(handle: str) -> tuple[list[dict], dict | None]:
    raw_h = handle.strip()
    _quote_handle(raw_h)
    payload = json.dumps({
        "query": (
            "query($u: String!) { "
            "userContestRankingHistory(username: $u) { attended rating problemsSolved contest { title startTime } } "
            "userContestRanking(username: $u) { attendedContestsCount rating globalRanking totalParticipants topPercentage badge { name } } "
            "}"
        ),
        "variables": {"u": raw_h},
    }).encode("utf-8")
    data = json.loads(_http_get(
        "https://leetcode.com/graphql",
        data=payload,
        headers={"Content-Type": "application/json"},
    ))
    root = data.get("data") or {}
    hist = [x for x in (root.get("userContestRankingHistory") or []) if x.get("attended")]
    out = []
    prev_r = 1500.0
    for i, r in enumerate(hist, start=1):
        new_r = round(float(r["rating"]), 1)
        out.append({
            "contest_name": r["contest"]["title"],
            "contest_ts": int(r["contest"]["startTime"]),
            "contest_index": i,
            "old_rating": prev_r,
            "new_rating": new_r,
            "rating_delta": round(new_r - prev_r, 1),
            "problems_solved": int(r.get("problemsSolved") or 0),
            "rank": None,
        })
        prev_r = new_r
    ranking = root.get("userContestRanking") or {}
    if isinstance(ranking, dict) and isinstance(ranking.get("badge"), dict):
        ranking = {**ranking, "badge": ranking["badge"].get("name")}
    return out, ranking if isinstance(ranking, dict) else {}


def _fetch_atcoder_bundle(handle: str) -> tuple[list[dict], dict | None]:
    h = _quote_handle(handle)
    rows = [r for r in json.loads(_http_get(f"https://atcoder.jp/users/{h}/history/json")) if r.get("IsRated")]
    parsed = [
        (int(datetime.fromisoformat(r["EndTime"]).timestamp()), r)
        for r in rows
    ]
    parsed.sort(key=lambda pair: (pair[0], pair[1].get("ContestName") or ""))
    out = []
    for i, (ts, r) in enumerate(parsed, start=1):
        old_r = float(r["OldRating"])
        new_r = float(r["NewRating"])
        out.append({
            "contest_name": r["ContestName"],
            "contest_ts": ts,
            "contest_index": i,
            "old_rating": old_r,
            "new_rating": new_r,
            "rating_delta": new_r - old_r,
            "problems_solved": None,
            "rank": int(r.get("Place") or 0),
        })
    if not parsed:
        return out, {}
    last = parsed[-1][1]
    profile = {
        "latest_performance": last.get("Performance"),
        "latest_inner_performance": last.get("InnerPerformance"),
        "peak_performance": max((int(r.get("Performance") or 0) for _, r in parsed), default=0),
        "rated_contests": len(parsed),
    }
    return out, profile


def _fetch_codechef_bundle(handle: str) -> tuple[list[dict], dict | None]:
    h = _quote_handle(handle)
    body = _http_get(f"https://www.codechef.com/users/{h}")
    rows = _parse_codechef_all_rating(body)
    if not rows:
        return [], {}
    parsed = []
    for r in rows:
        dt = datetime.strptime(r["end_date"], "%Y-%m-%d %H:%M:%S").replace(tzinfo=IST)
        parsed.append((int(dt.timestamp()), r))
    parsed.sort(key=lambda pair: (pair[0], pair[1].get("name") or ""))
    out = []
    prev_r: float | None = None
    for i, (ts, r) in enumerate(parsed, start=1):
        new_r = float(r["rating"])
        old_r = prev_r if prev_r is not None else 0.0
        out.append({
            "contest_name": r["name"],
            "contest_ts": ts,
            "contest_index": i,
            "old_rating": old_r,
            "new_rating": new_r,
            "rating_delta": new_r - old_r,
            "problems_solved": None,
            "rank": int(r.get("rank") or 0),
        })
        prev_r = new_r
    last = parsed[-1][1]
    profile = {
        "latest_color": last.get("color"),
        "latest_rank": last.get("rank"),
        "penalised_entries": sum(1 for _, r in parsed if r.get("penalised_in")),
        "rated_contests": len(parsed),
    }
    return out, profile


def _fetch_hackerrank_bundle(handle: str) -> tuple[list[dict], dict | None]:
    h = _quote_handle(handle)
    data = json.loads(_http_get(f"https://www.hackerrank.com/rest/hackers/{h}/rating_histories_elo"))
    models = data.get("models") or []
    cats = [m.get("category") for m in models if m.get("category")]
    out = []
    for model in models:
        events = list(model.get("events") or [])
        events.sort(key=lambda e: e.get("date", ""))
        prev_r: float | None = None
        for e in events:
            new_r = round(float(e["rating"]), 1)
            old_r = prev_r if prev_r is not None else 0.0
            ts = int(datetime.fromisoformat(e["date"].replace("Z", "+00:00")).timestamp())
            out.append({
                "contest_name": e["contest_name"],
                "contest_ts": ts,
                "contest_index": 0,
                "old_rating": old_r,
                "new_rating": new_r,
                "rating_delta": round(new_r - old_r, 1),
                "problems_solved": None,
                "rank": int(e.get("rank") or 0),
            })
            prev_r = new_r
    out.sort(key=lambda row: (row["contest_ts"], row["contest_name"]))
    for i, row in enumerate(out, start=1):
        row["contest_index"] = i
    profile = {"categories": ", ".join(cats)} if cats else {}
    return out, profile


def fetch_codeforces_history(handle: str) -> list[dict]:
    return _fetch_codeforces_bundle(handle)[0]


def fetch_leetcode_history(handle: str) -> list[dict]:
    return _fetch_leetcode_bundle(handle)[0]


def fetch_atcoder_history(handle: str) -> list[dict]:
    return _fetch_atcoder_bundle(handle)[0]


def fetch_codechef_history(handle: str) -> list[dict]:
    return _fetch_codechef_bundle(handle)[0]


def fetch_hackerrank_history(handle: str) -> list[dict]:
    return _fetch_hackerrank_bundle(handle)[0]


FETCHERS = {
    "codeforces": fetch_codeforces_history,
    "leetcode": fetch_leetcode_history,
    "codechef": fetch_codechef_history,
    "atcoder": fetch_atcoder_history,
    "hackerrank": fetch_hackerrank_history,
}

BUNDLERS = {
    "codeforces": _fetch_codeforces_bundle,
    "leetcode": _fetch_leetcode_bundle,
    "codechef": _fetch_codechef_bundle,
    "atcoder": _fetch_atcoder_bundle,
    "hackerrank": _fetch_hackerrank_bundle,
}


def fetch_platform_profile(platform: str, handle: str) -> dict:
    bundler = BUNDLERS.get(platform)
    if not bundler:
        return {}
    return bundler(handle)[1] or {}


def fetch_solved_counts(platform: str, handle: str, week_start_ts: int) -> tuple[int, int | None]:
    """Return (lifetime_solved, exact_weekly_solved_or_None_if_snapshot_delta_needed)."""
    h = _quote_handle(handle)
    if platform == "codeforces":
        subs = json.loads(_http_get(f"https://codeforces.com/api/user.status?handle={h}&from=1&count=2000")).get("result") or []
        life: set[tuple] = set()
        wk: set[tuple] = set()
        for s in subs:
            if s.get("verdict") == "OK":
                prob = s.get("problem") or {}
                key = (prob.get("contestId"), prob.get("index"), prob.get("name"))
                life.add(key)
                if int(s.get("creationTimeSeconds") or 0) >= week_start_ts:
                    wk.add(key)
        return len(life), len(wk)
    if platform == "leetcode":
        payload = json.dumps({
            "query": "query($u: String!) { matchedUser(username: $u) { submitStatsGlobal { acSubmissionNum { difficulty count } } } }",
            "variables": {"u": handle.strip()},
        }).encode("utf-8")
        d = json.loads(_http_get("https://leetcode.com/graphql", data=payload, headers={"Content-Type": "application/json"}))
        nums = (((d.get("data") or {}).get("matchedUser") or {}).get("submitStatsGlobal") or {}).get("acSubmissionNum") or []
        total = next((int(x.get("count") or 0) for x in nums if x.get("difficulty") == "All"), 0)
        return total, None
    if platform == "codechef":
        body = _http_get(f"https://www.codechef.com/users/{h}")
        m = re.search(r"Total Problems Solved:\s*(\d+)", body, re.I)
        return (int(m.group(1)) if m else 0), None
    if platform == "atcoder":
        d = json.loads(_http_get(f"https://kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user={h}"))
        life_cnt = int(d.get("count") or 0) if isinstance(d, dict) else 0
        wk_set: set[str] = set()
        try:
            subs = json.loads(_http_get(f"https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user={h}&from_second={week_start_ts}"))
            if isinstance(subs, list):
                for s in subs:
                    if s.get("result") == "AC" and s.get("problem_id"):
                        wk_set.add(str(s["problem_id"]))
        except Exception as exc:
            _log(f"[atcoder wk subs] {handle}: {exc}")
        return life_cnt, len(wk_set)
    if platform == "hackerrank":
        d = json.loads(_http_get(f"https://www.hackerrank.com/rest/hackers/{h}/badges"))
        models = d.get("models") if isinstance(d, dict) else []
        total = sum(int(m.get("solved") or 0) for m in (models or []) if isinstance(m, dict))
        return total, None
    return 0, None


def sync_all(person_id: int | None = None) -> dict:
    with _SYNC_LOCK:
        week_start_ts, _, _ = sunday_week_bounds(0)
        with _db() as conn:
            q = (
                "SELECT * FROM people WHERE id = ? AND COALESCE(member_id, '') NOT LIKE 'DEMO%'"
                if person_id is not None
                else "SELECT * FROM people WHERE COALESCE(member_id, '') NOT LIKE 'DEMO%'"
            )
            people = [dict(r) for r in conn.execute(q, (person_id,) if person_id is not None else ()).fetchall()]
            prev_stats = {
                (r["person_id"], r["platform"]): dict(r)
                for r in conn.execute("SELECT * FROM solved_stats").fetchall()
            }

        synced = 0
        errors: list[str] = []
        for p in people:
            try:
                api_profile = json.loads(p.get("profile_json") or "{}")
                if not isinstance(api_profile, dict):
                    api_profile = {}
            except Exception:
                api_profile = {}

            # Fetch all external data outside any SQLite write lock.
            fetched_rows: list[tuple[str, str, list[dict]]] = []
            fetched_solved: list[tuple[str, str, int, int | None]] = []
            for plat in PLATFORMS:
                handle = (p.get(plat) or "").strip()
                if not handle:
                    api_profile.pop(plat, None)
                    continue
                try:
                    hist, extra = BUNDLERS[plat](handle)
                    fetched_rows.append((plat, handle, hist))
                    if extra is not None:
                        if extra:
                            api_profile[plat] = extra
                        else:
                            api_profile.pop(plat, None)
                    synced += 1
                except Exception as exc:
                    errors.append(f"{p['name']} ({plat}:{handle}): {exc}")
                try:
                    life_cnt, exact_wk = fetch_solved_counts(plat, handle, week_start_ts)
                    fetched_solved.append((plat, handle, life_cnt, exact_wk))
                except Exception as exc:
                    _log(f"[solved_stats] {p['name']} ({plat}:{handle}): {exc}")

            with _db() as conn:
                for plat, handle, hist in fetched_rows:
                    for row in hist:
                        conn.execute(
                            """
                            INSERT INTO contest_history (
                                person_id, platform, handle, contest_name, contest_ts,
                                contest_index, old_rating, new_rating, rating_delta, problems_solved, rank
                            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            ON CONFLICT(person_id, platform, contest_name, contest_ts) DO UPDATE SET
                                contest_index=excluded.contest_index,
                                old_rating=excluded.old_rating,
                                new_rating=excluded.new_rating,
                                rating_delta=excluded.rating_delta,
                                problems_solved=COALESCE(excluded.problems_solved, contest_history.problems_solved),
                                rank=excluded.rank,
                                updated_at=CURRENT_TIMESTAMP
                            """,
                            (
                                p["id"], plat, handle, row["contest_name"], row["contest_ts"],
                                row["contest_index"], row["old_rating"], row["new_rating"],
                                row["rating_delta"], row["problems_solved"], row["rank"],
                            ),
                        )
                for plat, handle, life_cnt, exact_wk in fetched_solved:
                    prev = prev_stats.get((p["id"], plat))
                    if prev and prev.get("week_start_ts") == week_start_ts:
                        snap = int(prev.get("week_start_snapshot") or life_cnt)
                    else:
                        snap = life_cnt
                    wk_cnt = exact_wk if exact_wk is not None else max(0, life_cnt - snap)
                    conn.execute(
                        """
                        INSERT INTO solved_stats (
                            person_id, platform, handle, lifetime_solved, weekly_solved,
                            week_start_ts, week_start_snapshot, updated_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                        ON CONFLICT(person_id, platform) DO UPDATE SET
                            handle=excluded.handle,
                            lifetime_solved=excluded.lifetime_solved,
                            weekly_solved=excluded.weekly_solved,
                            week_start_ts=excluded.week_start_ts,
                            week_start_snapshot=excluded.week_start_snapshot,
                            updated_at=CURRENT_TIMESTAMP
                        """,
                        (p["id"], plat, handle, life_cnt, wk_cnt, week_start_ts, snap),
                    )
                conn.execute(
                    "UPDATE people SET profile_json = ? WHERE id = ?",
                    (json.dumps(api_profile), p["id"]),
                )
        return {"synced": synced, "errors": errors}


def sunday_week_bounds(weeks_ago: int = 0) -> tuple[int, int, str]:
    now_ist = datetime.now(IST)
    # Sunday = weekday() 6 -> days since Sunday = (weekday + 1) % 7
    days_since_sunday = (now_ist.weekday() + 1) % 7
    this_sunday = (now_ist - timedelta(days=days_since_sunday)).replace(hour=0, minute=0, second=0, microsecond=0)
    start_dt = this_sunday - timedelta(days=7 * weeks_ago)
    end_dt = start_dt + timedelta(days=7)
    label = f"{start_dt.strftime('%d %b %Y')} (Sun) → {end_dt.strftime('%d %b %Y')} (Sun)"
    return int(start_dt.timestamp()), int(end_dt.timestamp()), label


def get_person_profile(name: str | None = None, person_id: int | None = None) -> dict | None:
    cur_week_start, _, _ = sunday_week_bounds(0)
    with _db() as conn:
        if person_id is not None:
            row = conn.execute("SELECT * FROM people WHERE id = ?", (person_id,)).fetchone()
        elif name is not None and name.strip():
            row = conn.execute(
                "SELECT * FROM people WHERE LOWER(name) = LOWER(?)",
                (name.strip(),),
            ).fetchone()
        else:
            return None
        if row is None:
            return None
        person = {k: row[k] for k in ("id", "name", "codeforces", "leetcode", "codechef", "atcoder", "hackerrank", "created_at")}
        person["user_id"] = row["name"]
        person["username"] = ((row["username"] or "") if "username" in row.keys() else "") or row["name"]
        person["college"] = (row["college"] or "") if "college" in row.keys() else ""
        person["linkedin"] = (row["linkedin"] or "") if "linkedin" in row.keys() else ""
        person["bio"] = (row["bio"] or "") if "bio" in row.keys() else ""
        hist = conn.execute(
            """
            SELECT platform, handle, contest_name, contest_ts, contest_index,
                   old_rating, new_rating, rating_delta, problems_solved, rank
            FROM contest_history
            WHERE person_id = ?
            ORDER BY contest_ts DESC, contest_index DESC
            """,
            (row["id"],),
        ).fetchall()
        solved_rows = {
            r["platform"]: dict(r)
            for r in conn.execute(
                "SELECT platform, lifetime_solved, weekly_solved, week_start_ts FROM solved_stats WHERE person_id = ?",
                (row["id"],),
            ).fetchall()
        }

    contests = [dict(h) for h in hist]
    platform_summary: dict[str, dict] = {}
    weekly_questions_total = 0
    lifetime_questions_total = 0
    for p in PLATFORMS:
        handle = (person.get(p) or "").strip()
        p_rows = [c for c in contests if c["platform"] == p]
        ratings = [float(c["new_rating"]) for c in p_rows if c["new_rating"] is not None]
        st = solved_rows.get(p)
        life_q = int(st.get("lifetime_solved") or 0) if st else 0
        wk_q = int(st.get("weekly_solved") or 0) if (st and int(st.get("week_start_ts") or 0) == cur_week_start) else 0
        weekly_questions_total += wk_q
        lifetime_questions_total += life_q
        platform_summary[p] = {
            "label": PLATFORM_LABELS[p],
            "handle": handle,
            "linked": bool(handle),
            "contests": len(p_rows),
            "latest_rating": ratings[0] if ratings else None,
            "peak_rating": max(ratings) if ratings else None,
            "net_delta": round(sum(float(c["rating_delta"] or 0.0) for c in p_rows), 1),
            "total_solved": sum(int(c["problems_solved"] or 0) for c in p_rows),
            "weekly_solved": wk_q,
            "lifetime_solved": life_q,
        }
    all_ratings = [float(c["new_rating"]) for c in contests if c["new_rating"] is not None]
    totals = {
        "contests": len(contests),
        "total_solved": sum(int(c["problems_solved"] or 0) for c in contests),
        "weekly_questions": weekly_questions_total,
        "lifetime_questions": lifetime_questions_total,
        "peak_rating": max(all_ratings) if all_ratings else 0.0,
        "net_delta": round(sum(float(c["rating_delta"] or 0.0) for c in contests), 1),
    }
    try:
        api_profile = json.loads(row["profile_json"] or "{}") if "profile_json" in row.keys() else {}
    except Exception:
        api_profile = {}
    return {
        "person": person,
        "platform_summary": platform_summary,
        "totals": totals,
        "contests": contests,
        "api_profile": api_profile,
    }


def _created_ts(val: str | None) -> int | None:
    if not val:
        return None
    try:
        return int(datetime.strptime(val, "%Y-%m-%d %H:%M:%S").replace(tzinfo=timezone.utc).timestamp())
    except ValueError:
        return None


def get_dashboard(weeks_ago: int = 0) -> dict:
    start_ts, end_ts, week_label = sunday_week_bounds(weeks_ago)
    ref_ts = min(int(time.time()), end_ts)
    with _db() as conn:
        raw_people = [
            dict(r) for r in conn.execute(
                """
                SELECT id, name, username, codeforces, leetcode, codechef, atcoder, hackerrank, created_at,
                       CASE WHEN COALESCE(member_id, '') LIKE 'DEMO%' THEN 1 ELSE 0 END AS is_demo
                FROM people
                ORDER BY id DESC
                """
            ).fetchall()
        ]
        week_rows = [
            dict(r) for r in conn.execute(
                """
                SELECT h.person_id, h.platform, h.handle, h.contest_name, h.contest_ts,
                       h.contest_index, h.old_rating, h.new_rating, h.rating_delta,
                       h.problems_solved, h.rank, p.name
                FROM contest_history h
                JOIN people p ON p.id = h.person_id
                WHERE h.contest_ts >= ? AND h.contest_ts < ?
                ORDER BY h.contest_ts DESC
                """,
                (start_ts, end_ts),
            ).fetchall()
        ]
        last_rows = {
            r["person_id"]: r["last_ts"]
            for r in conn.execute(
                "SELECT person_id, MAX(contest_ts) AS last_ts FROM contest_history WHERE contest_ts < ? GROUP BY person_id",
                (end_ts,),
            ).fetchall()
        }
        solved_rows = [
            dict(r) for r in conn.execute(
                """
                SELECT s.person_id, s.platform, s.handle, s.weekly_solved, s.lifetime_solved, p.name
                FROM solved_stats s
                JOIN people p ON p.id = s.person_id
                WHERE s.week_start_ts = ?
                """,
                (start_ts,),
            ).fetchall()
        ]

    by_platform = {}
    for plat in PLATFORMS:
        prows = [r for r in week_rows if r["platform"] == plat]
        agg: dict[int, dict] = {}
        debuts = []
        for r in prows:
            pid = r["person_id"]
            entry = agg.setdefault(pid, {
                "person_id": pid,
                "name": r["name"],
                "handle": r["handle"],
                "contests_in_week": 0,
                "net_delta": 0.0,
                "total_solved": 0,
                "has_solved": False,
                "latest_rating": r["new_rating"],
                "latest_ts": r["contest_ts"],
            })
            entry["contests_in_week"] += 1
            if r["rating_delta"] is not None:
                entry["net_delta"] = round(entry["net_delta"] + float(r["rating_delta"]), 1)
            if r["problems_solved"] is not None:
                entry["total_solved"] += int(r["problems_solved"])
                entry["has_solved"] = True
            if r["contest_ts"] >= entry["latest_ts"]:
                entry["latest_ts"] = r["contest_ts"]
                entry["latest_rating"] = r["new_rating"]
            if r["contest_index"] == 1:
                debuts.append({
                    "name": r["name"],
                    "handle": r["handle"],
                    "contest_name": r["contest_name"],
                    "new_rating": r["new_rating"],
                })

        members = list(agg.values())
        most_correct = sorted(
            [m for m in members if m["has_solved"]],
            key=lambda m: (m["total_solved"], m["net_delta"]),
            reverse=True,
        )[:5]
        max_gain = sorted(members, key=lambda m: m["net_delta"], reverse=True)[:5]
        plat_q = [
            {
                "person_id": r["person_id"],
                "name": r["name"],
                "handle": r["handle"],
                "weekly_solved": int(r["weekly_solved"] or 0),
                "lifetime_solved": int(r["lifetime_solved"] or 0),
            }
            for r in solved_rows
            if r["platform"] == plat and (int(r["weekly_solved"] or 0) > 0 or int(r["lifetime_solved"] or 0) > 0)
        ]
        plat_q.sort(key=lambda x: (x["weekly_solved"], x["lifetime_solved"], x["name"].lower()), reverse=True)

        by_platform[plat] = {
            "label": PLATFORM_LABELS[plat],
            "most_correct": most_correct,
            "most_questions_weekly": plat_q[:5],
            "first_contest": debuts,
            "max_gain": max_gain,
            "contest_count": len(prows),
        }

    q_agg: dict[int, dict] = {}
    for r in solved_rows:
        wk = int(r["weekly_solved"] or 0)
        lf = int(r["lifetime_solved"] or 0)
        if wk <= 0 and lf <= 0:
            continue
        pid = r["person_id"]
        item = q_agg.setdefault(pid, {
            "id": pid,
            "name": r["name"],
            "weekly_solved": 0,
            "lifetime_solved": 0,
            "platforms": [],
        })
        item["weekly_solved"] += wk
        item["lifetime_solved"] += lf
        if r["platform"] not in item["platforms"]:
            item["platforms"].append(r["platform"])
    top_questions_weekly = sorted(
        q_agg.values(),
        key=lambda x: (x["weekly_solved"], x["lifetime_solved"]),
        reverse=True,
    )[:10]

    active_pids = {r["person_id"] for r in week_rows}
    shame_list = []
    for p in raw_people:
        if p["id"] in active_pids:
            continue
        # Hide non-DEMO users registered after a past week ended; keep DEMO rows for demo consistency.
        if weeks_ago > 0 and not p["is_demo"]:
            cts = _created_ts(p.get("created_at"))
            if cts is not None and cts >= end_ts:
                continue
        last_ts = last_rows.get(p["id"])
        weeks_mia = max(1, (ref_ts - last_ts) // (7 * 86400)) if last_ts else 1
        handles = [f"{PLATFORM_LABELS[pl]}: {p[pl]}" for pl in PLATFORMS if (p[pl] or "").strip()]
        shame_list.append({
            "id": p["id"],
            "name": p["name"],
            "weeks_mia": int(weeks_mia),
            "handles": ", ".join(handles),
        })
    shame_list.sort(key=lambda x: (-x["weeks_mia"], x["name"].lower()))

    public_people = [
        {
            **{k: p[k] for k in ("id", "name", "codeforces", "leetcode", "codechef", "atcoder", "hackerrank", "created_at")},
            "user_id": p["name"],
            "username": (p.get("username") or "").strip() or p["name"],
        }
        for p in raw_people
    ]
    return {
        "week_label": week_label,
        "weeks_ago": weeks_ago,
        "platforms": by_platform,
        "top_questions_weekly": top_questions_weekly,
        "wall_of_shame": shame_list,
        "week_contests": week_rows,
        "people": public_people,
    }


class Handler(BaseHTTPRequestHandler):
    def _send_security_headers(self) -> None:
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")

    def _send_bytes(
        self,
        raw: bytes,
        content_type: str,
        status: int = 200,
        cache_control: str | None = None,
        extra_headers: dict[str, str] | None = None,
        head_only: bool = False,
    ) -> None:
        try:
            self.send_response(status)
            self.send_header("Content-Type", content_type)
            if cache_control:
                self.send_header("Cache-Control", cache_control)
            self._send_security_headers()
            if extra_headers:
                for k, v in extra_headers.items():
                    self.send_header(k, v)
            self.send_header("Content-Length", str(len(raw)))
            self.end_headers()
            if not head_only and raw:
                self.wfile.write(raw)
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _send_json(
        self,
        obj: dict,
        status: int = 200,
        extra_headers: dict[str, str] | None = None,
        head_only: bool = False,
    ) -> None:
        raw = json.dumps(obj, allow_nan=False).encode("utf-8")
        self._send_bytes(
            raw,
            "application/json; charset=utf-8",
            status=status,
            extra_headers=extra_headers,
            head_only=head_only,
        )

    def _send_no_content(self) -> None:
        try:
            self.send_response(HTTPStatus.NO_CONTENT)
            self._send_security_headers()
            self.send_header("Content-Length", "0")
            self.end_headers()
        except (BrokenPipeError, ConnectionResetError):
            pass

    def _handle_get(self, head_only: bool) -> None:
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/favicon.ico":
            self._send_no_content()
            return
        if parsed.path == "/api/dashboard":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_w = (qs.get("weeks_ago", ["0"])[0] or "0").strip()
            try:
                weeks_ago = int(raw_w)
            except ValueError:
                self._send_json({"error": f"weeks_ago must be an integer between 0 and {MAX_WEEKS_AGO}."}, 400, head_only=head_only)
                return
            if weeks_ago < 0 or weeks_ago > MAX_WEEKS_AGO:
                self._send_json({"error": f"weeks_ago must be between 0 and {MAX_WEEKS_AGO}."}, 400, head_only=head_only)
                return
            self._send_json(get_dashboard(weeks_ago), head_only=head_only)
            return
        if parsed.path == "/api/person":
            qs = urllib.parse.parse_qs(parsed.query)
            raw_name = (qs.get("name", [""])[0] or "").strip()
            raw_id = (qs.get("id", [""])[0] or "").strip()
            if raw_name and raw_id:
                self._send_json({"error": "Provide either 'name' or 'id', not both."}, 400, head_only=head_only)
                return
            pid_val: int | None = None
            if raw_id:
                try:
                    pid_val = int(raw_id)
                except ValueError:
                    self._send_json({"error": "Invalid person id."}, 400, head_only=head_only)
                    return
            if not raw_name and pid_val is None:
                self._send_json({"error": "Query parameter 'name' or 'id' is required."}, 400, head_only=head_only)
                return
            prof = get_person_profile(name=raw_name or None, person_id=pid_val)
            if prof is None:
                self._send_json({"error": f"User '{raw_name or pid_val}' not found."}, 404, head_only=head_only)
                return
            self._send_json(prof, head_only=head_only)
            return

        dist_root = DIST_DIR.resolve()
        rel = parsed.path.lstrip("/") or "index.html"
        target = (dist_root / rel).resolve()
        if DIST_DIR.exists() and target.is_file() and target.is_relative_to(dist_root):
            raw = target.read_bytes()
            ctype, _ = mimetypes.guess_type(str(target))
            ctype = ctype or "application/octet-stream"
            if ctype.startswith("text/") or target.name == "index.html":
                ctype = f"{ctype}; charset=utf-8"
            cache_ctrl = "no-store" if target.name == "index.html" else "public, max-age=3600"
            self._send_bytes(raw, ctype, cache_control=cache_ctrl, head_only=head_only)
            return

        is_spa_route = not parsed.path.startswith("/api/") and "." not in Path(parsed.path).name
        if is_spa_route:
            index_file = (dist_root / "index.html").resolve()
            if index_file.is_file() and index_file.is_relative_to(dist_root):
                self._send_bytes(
                    index_file.read_bytes(),
                    "text/html; charset=utf-8",
                    cache_control="no-store",
                    head_only=head_only,
                )
                return
            if parsed.path == "/":
                self._send_bytes(
                    FALLBACK_HTML.encode("utf-8"),
                    "text/html; charset=utf-8",
                    cache_control="no-store",
                    head_only=head_only,
                )
                return

        self._send_json({"error": "Not found."}, 404, head_only=head_only)

    def do_GET(self) -> None:
        self._handle_get(head_only=False)

    def do_HEAD(self) -> None:
        self._handle_get(head_only=True)

    def _verify_account_pin(self, user_id: str, pin: str):
        with _db() as conn:
            existing = conn.execute(
                "SELECT * FROM people WHERE LOWER(name) = LOWER(?)",
                (user_id,),
            ).fetchone()
        if existing is None:
            self._send_json({"error": f"ID '{user_id}' not found."}, 404)
            return None
        stored_hash = existing["pin_hash"] if "pin_hash" in existing.keys() else ""
        if not stored_hash:
            self._send_json(
                {"error": f"ID '{existing['name']}' has no Edit PIN set yet. Contact the admin to set your PIN."},
                409,
            )
            return None
        now_ts = int(time.time())
        locked_until = int(existing["pin_locked_until"] or 0) if "pin_locked_until" in existing.keys() else 0
        if locked_until > now_ts:
            retry_after = max(1, locked_until - now_ts)
            self._send_json(
                {"error": f"Too many incorrect PIN attempts for ID '{existing['name']}'. Try again in {(retry_after + 59) // 60} min."},
                429,
                extra_headers={"Retry-After": str(retry_after)},
            )
            return None
        if not _verify_pin(pin, stored_hash):
            fails = (int(existing["pin_fails"] or 0) if "pin_fails" in existing.keys() else 0) + 1
            with _db() as conn:
                if fails >= MAX_PIN_FAILS:
                    conn.execute(
                        "UPDATE people SET pin_fails = 0, pin_locked_until = ? WHERE id = ?",
                        (now_ts + PIN_LOCK_SEC, existing["id"]),
                    )
                else:
                    conn.execute("UPDATE people SET pin_fails = ? WHERE id = ?", (fails, existing["id"]))
            self._send_json({"error": f"Incorrect 8-digit PIN for ID '{existing['name']}'."}, 403)
            return None
        if (existing["pin_fails"] if "pin_fails" in existing.keys() else 0) or locked_until:
            with _db() as conn:
                conn.execute("UPDATE people SET pin_fails = 0, pin_locked_until = 0 WHERE id = ?", (existing["id"],))
        return existing

    def _clean_optional_fields(self, body: dict):
        college = body.get("college", "")
        linkedin = body.get("linkedin", "")
        bio = body.get("bio", "")
        college = "" if college is None else college
        linkedin = "" if linkedin is None else linkedin
        bio = "" if bio is None else bio
        if not isinstance(college, str) or len(college.strip()) > MAX_COLLEGE_LEN:
            return None, f"College Name must be a string up to {MAX_COLLEGE_LEN} characters."
        if not isinstance(linkedin, str) or len(linkedin.strip()) > MAX_LINKEDIN_LEN:
            return None, f"LinkedIn ID must be a string up to {MAX_LINKEDIN_LEN} characters."
        if not isinstance(bio, str) or len(bio.strip()) > MAX_BIO_LEN:
            return None, f"Bio must be a string up to {MAX_BIO_LEN} characters."
        return (college.strip(), linkedin.strip(), bio.strip()), None

    def do_POST(self) -> None:
        global _LAST_MANUAL_SYNC_TS
        path = urllib.parse.urlparse(self.path).path
        if path not in ("/api/register", "/api/profile/load", "/api/profile/update", "/api/sync"):
            self._send_json({"error": "Not found."}, 404)
            return

        raw_len = self.headers.get("Content-Length", "0")
        try:
            length = int(raw_len)
        except ValueError:
            self._send_json({"error": "Invalid Content-Length header."}, 400)
            return
        if length < 0:
            self._send_json({"error": "Invalid Content-Length header."}, 400)
            return
        if length > MAX_BODY_BYTES:
            self._send_json({"error": f"Request body too large (max {MAX_BODY_BYTES} bytes)."}, 413)
            return

        raw_body = self.rfile.read(length) if length else b""
        try:
            body = json.loads(raw_body.decode("utf-8")) if raw_body else {}
        except (ValueError, UnicodeDecodeError):
            self._send_json({"error": "Invalid JSON body."}, 400)
            return
        if not isinstance(body, dict):
            self._send_json({"error": "JSON body must be an object."}, 400)
            return

        if path == "/api/profile/load":
            raw_uid = body.get("user_id") if body.get("user_id") is not None else body.get("name", "")
            raw_pin = body.get("pin", "")
            if not isinstance(raw_uid, str) or not raw_uid.strip():
                self._send_json({"error": "ID is required."}, 400)
                return
            if not isinstance(raw_pin, str) or not PIN_RE.fullmatch(raw_pin.strip()):
                self._send_json({"error": "An 8-digit numeric PIN (0-9 only) is required."}, 400)
                return
            existing = self._verify_account_pin(raw_uid.strip(), raw_pin.strip())
            if existing is None:
                return
            keys = set(existing.keys())
            self._send_json({
                "person": {
                    "id": existing["id"],
                    "user_id": existing["name"],
                    "name": existing["name"],
                    "username": ((existing["username"] or "") if "username" in keys else "") or existing["name"],
                    "college": (existing["college"] or "") if "college" in keys else "",
                    "linkedin": (existing["linkedin"] or "") if "linkedin" in keys else "",
                    "bio": (existing["bio"] or "") if "bio" in keys else "",
                    **{p: (existing[p] or "") for p in PLATFORMS},
                }
            }, 200)
            return

        if path == "/api/profile/update":
            raw_uid = body.get("user_id") if body.get("user_id") is not None else body.get("name", "")
            raw_pin = body.get("pin", "")
            if not isinstance(raw_uid, str) or not raw_uid.strip():
                self._send_json({"error": "ID is required."}, 400)
                return
            if not isinstance(raw_pin, str) or not PIN_RE.fullmatch(raw_pin.strip()):
                self._send_json({"error": "An 8-digit numeric PIN (0-9 only) is required."}, 400)
                return
            raw_username = body.get("username", "")
            if not isinstance(raw_username, str) or not raw_username.strip():
                self._send_json({"error": "Username is required."}, 400)
                return
            username = raw_username.strip()
            if len(username) > MAX_NAME_LEN:
                self._send_json({"error": f"Username must be at most {MAX_NAME_LEN} characters."}, 400)
                return
            opts, opt_err = self._clean_optional_fields(body)
            if opt_err:
                self._send_json({"error": opt_err}, 400)
                return
            college, linkedin, bio = opts
            handles: dict[str, str] = {}
            for plat in PLATFORMS:
                raw_h = body.get(plat, "")
                raw_h = "" if raw_h is None else raw_h
                if not isinstance(raw_h, str):
                    self._send_json({"error": f"{PLATFORM_LABELS[plat]} handle must be a string."}, 400)
                    return
                h = raw_h.strip()
                if h and (len(h) > MAX_HANDLE_LEN or not HANDLE_RE.fullmatch(h)):
                    self._send_json(
                        {"error": f"Invalid {PLATFORM_LABELS[plat]} handle '{h}'. Use letters, digits, '.', '_', or '-' (max {MAX_HANDLE_LEN})."},
                        400,
                    )
                    return
                handles[plat] = h
            if not any(handles.values()):
                self._send_json({"error": "Keep at least one platform handle linked."}, 400)
                return

            existing = self._verify_account_pin(raw_uid.strip(), raw_pin.strip())
            if existing is None:
                return
            changed_handles: dict[str, str] = {}
            with _db() as conn:
                for plat, h in handles.items():
                    cur_h = (existing[plat] or "").strip()
                    if h.lower() == cur_h.lower():
                        continue
                    if h:
                        dup = conn.execute(
                            f"SELECT name FROM people WHERE LOWER({plat}) = LOWER(?) AND id != ?",
                            (h, existing["id"]),
                        ).fetchone()
                        if dup:
                            self._send_json({"error": f"{PLATFORM_LABELS[plat]} handle '{h}' is already registered under ID '{dup[0]}'."}, 409)
                            return
                    changed_handles[plat] = h

            to_verify = {p: h for p, h in changed_handles.items() if h}
            if to_verify:
                invalid, upstream_err = [], []
                for plat, h in to_verify.items():
                    status = verify_handle(plat, h)
                    if status == "not_found":
                        invalid.append(f"{PLATFORM_LABELS[plat]}:{h}")
                    elif status == "upstream_error":
                        upstream_err.append(f"{PLATFORM_LABELS[plat]}:{h}")
                if upstream_err:
                    self._send_json({"error": f"Unable to verify handle right now (platform unavailable or rate-limited): {', '.join(upstream_err)}"}, 503)
                    return
                if invalid:
                    self._send_json({"error": f"ID not found on platform: {', '.join(invalid)}"}, 400)
                    return

            update_fields = {
                "username": username,
                "college": college,
                "linkedin": linkedin,
                "bio": bio,
                **changed_handles,
            }
            try:
                cols_sql = ", ".join(f"{c} = ?" for c in update_fields)
                with _db() as conn:
                    conn.execute(f"UPDATE people SET {cols_sql} WHERE id = ?", [*update_fields.values(), existing["id"]])
            except sqlite3.IntegrityError:
                self._send_json({"error": "One of the platform handles is already registered."}, 409)
                return

            res = sync_all(existing["id"]) if changed_handles else {"synced": 0, "errors": []}
            self._send_json({"id": existing["id"], "user_id": existing["name"], "action": "updated", "synced": res["synced"], "errors": []}, 200)
            return

        if path == "/api/register":
            raw_name = body.get("user_id") if body.get("user_id") is not None else body.get("name", "")
            if raw_name is None:
                raw_name = ""
            if not isinstance(raw_name, str):
                self._send_json({"error": "ID must be a string."}, 400)
                return
            name = raw_name.strip()
            if not name:
                self._send_json({"error": "Unique ID and at least one platform handle are required."}, 400)
                return
            if len(name) > MAX_NAME_LEN:
                self._send_json({"error": f"ID must be at most {MAX_NAME_LEN} characters."}, 400)
                return

            raw_username = body.get("username", "")
            if raw_username is None:
                raw_username = ""
            if not isinstance(raw_username, str):
                self._send_json({"error": "Username must be a string."}, 400)
                return
            username = raw_username.strip() or name
            if len(username) > MAX_NAME_LEN:
                self._send_json({"error": f"Username must be at most {MAX_NAME_LEN} characters."}, 400)
                return

            raw_pin = body.get("pin", "")
            if not isinstance(raw_pin, str) or not PIN_RE.fullmatch(raw_pin.strip()):
                self._send_json({"error": "An 8-digit numeric PIN (0-9 only) is required."}, 400)
                return
            pin = raw_pin.strip()

            if "pin_confirm" in body:
                raw_confirm = body.get("pin_confirm", "")
                if not isinstance(raw_confirm, str) or raw_confirm.strip() != pin:
                    self._send_json({"error": "PIN and Retype PIN do not match."}, 400)
                    return

            opts, opt_err = self._clean_optional_fields(body)
            if opt_err:
                self._send_json({"error": opt_err}, 400)
                return
            college, linkedin, bio = opts

            handles: dict[str, str] = {}
            for plat in PLATFORMS:
                raw_h = body.get(plat, "")
                if raw_h is None:
                    raw_h = ""
                if not isinstance(raw_h, str):
                    self._send_json({"error": f"{PLATFORM_LABELS[plat]} handle must be a string."}, 400)
                    return
                h = raw_h.strip()
                if h:
                    if len(h) > MAX_HANDLE_LEN or not HANDLE_RE.fullmatch(h):
                        self._send_json(
                            {"error": f"Invalid {PLATFORM_LABELS[plat]} handle '{h}'. Use letters, digits, '.', '_', or '-' (max {MAX_HANDLE_LEN})."},
                            400,
                        )
                        return
                handles[plat] = h

            with _db() as conn:
                existing = conn.execute(
                    "SELECT * FROM people WHERE LOWER(name) = LOWER(?)",
                    (name,),
                ).fetchone()

            if existing is None and not any(handles.values()):
                self._send_json({"error": "Display Name and at least one platform ID are required."}, 400)
                return

            if existing is not None:
                if not any(handles.values()) and not college:
                    self._send_json({"error": "Enter a new platform handle or College Name to update."}, 400)
                    return
                # Existing account: verify 8-digit PIN and allow add-only links (+ optional college update).
                stored_hash = existing["pin_hash"] if "pin_hash" in existing.keys() else ""
                if not stored_hash:
                    self._send_json(
                        {"error": f"Username '{existing['name']}' has no Edit PIN set yet. Contact the admin to set your PIN before linking more platforms."},
                        409,
                    )
                    return
                now_ts = int(time.time())
                locked_until = int(existing["pin_locked_until"] or 0) if "pin_locked_until" in existing.keys() else 0
                if locked_until > now_ts:
                    retry_after = max(1, locked_until - now_ts)
                    self._send_json(
                        {"error": f"Too many incorrect PIN attempts for '{existing['name']}'. Try again in {(retry_after + 59) // 60} min."},
                        429,
                        extra_headers={"Retry-After": str(retry_after)},
                    )
                    return
                if not _verify_pin(pin, stored_hash):
                    fails = (int(existing["pin_fails"] or 0) if "pin_fails" in existing.keys() else 0) + 1
                    with _db() as conn:
                        if fails >= MAX_PIN_FAILS:
                            conn.execute(
                                "UPDATE people SET pin_fails = 0, pin_locked_until = ? WHERE id = ?",
                                (now_ts + PIN_LOCK_SEC, existing["id"]),
                            )
                        else:
                            conn.execute("UPDATE people SET pin_fails = ? WHERE id = ?", (fails, existing["id"]))
                    self._send_json({"error": f"Incorrect 8-digit PIN for '{existing['name']}'."}, 403)
                    return
                with _db() as conn:
                    conn.execute("UPDATE people SET pin_fails = 0, pin_locked_until = 0 WHERE id = ?", (existing["id"],))
                    to_add: dict[str, str] = {}
                    for plat, h in handles.items():
                        if not h:
                            continue
                        cur_h = (existing[plat] or "").strip()
                        if cur_h:
                            if cur_h.lower() == h.lower():
                                continue
                            self._send_json(
                                {"error": f"{PLATFORM_LABELS[plat]} is already linked to '{cur_h}' on '{existing['name']}'."},
                                409,
                            )
                            return
                        dup = conn.execute(
                            f"SELECT name FROM people WHERE LOWER({plat}) = LOWER(?) AND id != ?",
                            (h, existing["id"]),
                        ).fetchone()
                        if dup:
                            self._send_json({"error": f"{PLATFORM_LABELS[plat]} handle '{h}' is already registered under {dup[0]}."}, 409)
                            return
                        to_add[plat] = h

                cur_college = (existing["college"] or "") if "college" in existing.keys() else ""
                college_changed = bool(college and college != cur_college)

                if not to_add and not college_changed:
                    self._send_json({"id": existing["id"], "action": "unchanged", "added": [], "synced": 0, "errors": []}, 200)
                    return

                if to_add:
                    invalid: list[str] = []
                    upstream_err: list[str] = []
                    for plat, h in to_add.items():
                        status = verify_handle(plat, h)
                        if status == "not_found":
                            invalid.append(f"{PLATFORM_LABELS[plat]}:{h}")
                        elif status == "upstream_error":
                            upstream_err.append(f"{PLATFORM_LABELS[plat]}:{h}")
                    if upstream_err:
                        self._send_json(
                            {"error": f"Unable to verify handle right now (platform unavailable or rate-limited): {', '.join(upstream_err)}"},
                            503,
                        )
                        return
                    if invalid:
                        self._send_json({"error": f"ID not found on platform: {', '.join(invalid)}"}, 400)
                        return

                update_fields = dict(to_add)
                if college_changed:
                    update_fields["college"] = college
                try:
                    cols_sql = ", ".join(f"{col} = ?" for col in update_fields)
                    vals = [*update_fields.values(), existing["id"]]
                    with _db() as conn:
                        conn.execute(f"UPDATE people SET {cols_sql} WHERE id = ?", vals)
                except sqlite3.IntegrityError:
                    self._send_json({"error": "One of the platform handles is already registered."}, 409)
                    return

                added_labels = [PLATFORM_LABELS[p] for p in to_add]
                if college_changed:
                    added_labels.append("College")
                res = sync_all(existing["id"]) if to_add else {"synced": 0, "errors": []}
                self._send_json(
                    {
                        "id": existing["id"],
                        "action": "updated",
                        "added": added_labels,
                        "synced": res["synced"],
                        "errors": [e.split(": ", 1)[0] + ": sync failed" for e in res["errors"]],
                    },
                    200,
                )
                return

            with _db() as conn:
                for plat, h in handles.items():
                    if h:
                        dup = conn.execute(
                            f"SELECT name FROM people WHERE LOWER({plat}) = LOWER(?)",
                            (h,),
                        ).fetchone()
                        if dup:
                            self._send_json({"error": f"{PLATFORM_LABELS[plat]} handle '{h}' is already registered under {dup[0]}."}, 409)
                            return

            invalid = []
            upstream_err = []
            for plat, h in handles.items():
                if not h:
                    continue
                status = verify_handle(plat, h)
                if status == "not_found":
                    invalid.append(f"{PLATFORM_LABELS[plat]}:{h}")
                elif status == "upstream_error":
                    upstream_err.append(f"{PLATFORM_LABELS[plat]}:{h}")
            if upstream_err:
                self._send_json(
                    {"error": f"Unable to verify handle right now (platform unavailable or rate-limited): {', '.join(upstream_err)}"},
                    503,
                )
                return
            if invalid:
                self._send_json({"error": f"ID not found on platform: {', '.join(invalid)}"}, 400)
                return

            try:
                with _db() as conn:
                    cur = conn.execute(
                        "INSERT INTO people (name, username, pin_hash, college, linkedin, bio, codeforces, leetcode, codechef, atcoder, hackerrank) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                        (name, username, _hash_pin(pin), college, linkedin, bio, handles["codeforces"], handles["leetcode"], handles["codechef"], handles["atcoder"], handles["hackerrank"]),
                    )
                    pid = cur.lastrowid
            except sqlite3.IntegrityError:
                self._send_json({"error": "ID or one of the platform handles is already registered."}, 409)
                return

            res = sync_all(pid)
            self._send_json({"id": pid, "action": "created", "synced": res["synced"], "errors": [e.split(": ", 1)[0] + ": sync failed" for e in res["errors"]]}, 201)
            return

        # POST /api/sync with cooldown
        with _MANUAL_SYNC_LOCK:
            now = time.monotonic()
            elapsed = now - _LAST_MANUAL_SYNC_TS
            if _LAST_MANUAL_SYNC_TS > 0 and elapsed < SYNC_COOLDOWN_SEC:
                retry_after = max(1, int(SYNC_COOLDOWN_SEC - elapsed + 0.999))
                self._send_json(
                    {"error": f"Sync was triggered recently. Retry in {retry_after}s."},
                    429,
                    extra_headers={"Retry-After": str(retry_after)},
                )
                return
            _LAST_MANUAL_SYNC_TS = now
        self._send_json(sync_all())

    def log_message(self, format: str, *args) -> None:
        return


def _auto_sync_loop(interval_sec: int = 300) -> None:
    while True:
        try:
            res = sync_all()
            if res.get("errors"):
                _log(f"[auto-sync] {len(res['errors'])} error(s): {'; '.join(res['errors'])}")
        except Exception as exc:
            _log(f"[auto-sync] fatal error: {exc}")
        time.sleep(interval_sec)


def seed_demo() -> int:
    start_ts, _, _ = sunday_week_bounds(0)
    demo_people = [
        ("Aarav Sharma", "aarav_cf", "aarav_lc", "aarav_cc", "aarav_ac", "aarav_hr"),       # 0  - Global #1 & CF solves
        ("Priya Verma", "priya_cf", "priya_lc", "priya_cc", "priya_ac", "priya_hr"),       # 1  - LeetCode topper
        ("Rohan Gupta", "rohan_cf", "rohan_lc", "rohan_cc", "rohan_ac", "rohan_hr"),       # 2  - CodeChef topper
        ("Sneha Nair", "sneha_cf", "sneha_lc", "sneha_cc", "sneha_ac", "sneha_hr"),        # 3  - Multi-debut rookie
        ("Vikram Rao", "vikram_cf", "vikram_lc", "vikram_cc", "vikram_ac", "vikram_hr"),   # 4  - Peak rating #1 (2310)
        ("Ananya Joshi", "ananya_cf", "ananya_lc", "ananya_cc", "ananya_ac", "ananya_hr"), # 5  - AtCoder topper
        ("Ishaan Patel", "ishaan_cf", "ishaan_lc", "ishaan_cc", "", "ishaan_hr"),          # 6  - HackerRank topper
        ("Meera Iyer", "", "meera_lc", "meera_cc", "meera_ac", ""),                        # 7  - LC rookie debut
        ("Dev Kulkarni", "dev_cf", "", "dev_cc", "dev_ac", "dev_hr"),                      # 8  - CF rookie debut
        ("Tanvi Malhotra", "tanvi_cf", "tanvi_lc", "tanvi_cc", "tanvi_ac", "tanvi_hr"),    # 9  - CF gain topper
        ("Nikhil Bansal", "nikhil_cf", "nikhil_lc", "", "nikhil_ac", ""),                  # 10 - Solid mid-tier
        ("Diya Kapoor", "diya_cf", "diya_lc", "diya_cc", "diya_ac", ""),                   # 11 - CC rookie debut
        ("Siddharth Roy", "sid_cf", "sid_lc", "sid_cc", "sid_ac", "sid_hr"),               # 12 - Consistency 5/5
        ("Kavya Menon", "", "kavya_lc", "", "kavya_ac", "kavya_hr"),                       # 13 - AC rookie debut
        ("Harsh Vardhan", "harsh_cf", "", "harsh_cc", "", "harsh_hr"),                     # 14 - HR rookie debut
        ("Kabir Mehta", "kabir_cf", "", "kabir_cc", "", ""),                               # 15 - MIA 5w
        ("Riya Sen", "riya_cf", "riya_lc", "", "", ""),                                    # 16 - MIA 2w
        ("Arjun Das", "", "arjun_lc", "arjun_cc", "arjun_ac", ""),                         # 17 - MIA 3w
        ("Pooja Hegde", "pooja_cf", "pooja_lc", "", "", ""),                               # 18 - MIA 4w
        ("Karan Gill", "", "", "karan_cc", "karan_ac", "karan_hr"),                        # 19 - MIA 6w
    ]
    with _db() as conn:
        conn.execute("DELETE FROM people WHERE COALESCE(member_id, '') LIKE 'DEMO%'")
        pids = []
        for idx, (name, cf, lc, cc, ac, hr) in enumerate(demo_people, start=1):
            cur = conn.execute(
                "INSERT INTO people (member_id, name, codeforces, leetcode, codechef, atcoder, hackerrank) VALUES (?, ?, ?, ?, ?, ?, ?)",
                (f"DEMO_{idx}", name, cf, lc, cc, ac, hr),
            )
            pids.append(cur.lastrowid)

        # (person_idx, plat, handle, contest_name, offset_hours, idx, old_r, new_r, solved, rank)
        demo_contests = [
            # Codeforces Round 1141 (Div. 2) — Tanvi Malhotra tops delta (+142), Aarav tops solves (6)
            (0, "codeforces", "aarav_cf", "Codeforces Round 1141 (Div. 2)", 10, 18, 1620, 1718, 6, 94),
            (1, "codeforces", "priya_cf", "Codeforces Round 1141 (Div. 2)", 10, 12, 1410, 1472, 4, 520),
            (2, "codeforces", "rohan_cf", "Codeforces Round 1141 (Div. 2)", 10, 8, 1260, 1308, 3, 1140),
            (3, "codeforces", "sneha_cf", "Codeforces Round 1141 (Div. 2)", 10, 1, 0, 1185, 2, 2310),
            (4, "codeforces", "vikram_cf", "Codeforces Round 1141 (Div. 2)", 10, 29, 2248, 2310, 5, 18),
            (5, "codeforces", "ananya_cf", "Codeforces Round 1141 (Div. 2)", 10, 15, 1510, 1546, 3, 680),
            (6, "codeforces", "ishaan_cf", "Codeforces Round 1141 (Div. 2)", 10, 6, 1140, 1196, 3, 1410),
            (8, "codeforces", "dev_cf", "Codeforces Round 1141 (Div. 2)", 10, 1, 0, 1062, 2, 3190),
            (9, "codeforces", "tanvi_cf", "Codeforces Round 1141 (Div. 2)", 10, 14, 1480, 1622, 5, 142),
            (10, "codeforces", "nikhil_cf", "Codeforces Round 1141 (Div. 2)", 10, 9, 1320, 1358, 3, 1020),
            (12, "codeforces", "sid_cf", "Codeforces Round 1141 (Div. 2)", 10, 17, 1560, 1598, 4, 480),

            # Educational Codeforces Round 197
            (0, "codeforces", "aarav_cf", "Educational Codeforces Round 197", 36, 19, 1718, 1775, 4, 212),
            (4, "codeforces", "vikram_cf", "Educational Codeforces Round 197", 36, 30, 2310, 2338, 5, 24),
            (9, "codeforces", "tanvi_cf", "Educational Codeforces Round 197", 36, 15, 1622, 1678, 4, 290),
            (12, "codeforces", "sid_cf", "Educational Codeforces Round 197", 36, 18, 1598, 1632, 3, 610),

            # LeetCode Weekly Contest 533 — Priya Verma tops LC gain (+138.4), Vikram & Priya top 4/4 AC
            (0, "leetcode", "aarav_lc", "Weekly Contest 533", 14, 24, 1980.4, 2032.0, 3, 390),
            (1, "leetcode", "priya_lc", "Weekly Contest 533", 14, 14, 1810.0, 1948.4, 4, 62),
            (2, "leetcode", "rohan_lc", "Weekly Contest 533", 14, 9, 1590.2, 1628.4, 3, 980),
            (3, "leetcode", "sneha_lc", "Weekly Contest 533", 14, 1, 1500.0, 1568.4, 2, 1850),
            (4, "leetcode", "vikram_lc", "Weekly Contest 533", 14, 31, 2180.0, 2246.5, 4, 31),
            (5, "leetcode", "ananya_lc", "Weekly Contest 533", 14, 16, 1845.0, 1891.2, 3, 450),
            (7, "leetcode", "meera_lc", "Weekly Contest 533", 14, 1, 1500.0, 1604.0, 3, 1210),
            (9, "leetcode", "tanvi_lc", "Weekly Contest 533", 14, 11, 1730.0, 1796.2, 3, 540),
            (12, "leetcode", "sid_lc", "Weekly Contest 533", 14, 20, 1910.0, 1954.8, 3, 410),

            # CodeChef Starters 269 — Rohan Gupta tops CodeChef gain (+146)
            (0, "codechef", "aarav_cc", "Starters 269 (Rated)", 18, 13, 1760, 1822, None, 195),
            (1, "codechef", "priya_cc", "Starters 269 (Rated)", 18, 8, 1605, 1650, None, 410),
            (2, "codechef", "rohan_cc", "Starters 269 (Rated)", 18, 5, 1620, 1766, None, 39),
            (4, "codechef", "vikram_cc", "Starters 269 (Rated)", 18, 19, 2040, 2098, None, 22),
            (6, "codechef", "ishaan_cc", "Starters 269 (Rated)", 18, 4, 1420, 1474, None, 730),
            (7, "codechef", "meera_cc", "Starters 269 (Rated)", 18, 6, 1510, 1545, None, 515),
            (9, "codechef", "tanvi_cc", "Starters 269 (Rated)", 18, 10, 1680, 1724, None, 280),
            (11, "codechef", "diya_cc", "Starters 269 (Rated)", 18, 1, 1400, 1512, None, 640),
            (12, "codechef", "sid_cc", "Starters 269 (Rated)", 18, 12, 1740, 1778, None, 240),

            # AtCoder Beginner Contest 489 — Ananya Joshi tops AtCoder gain (+158)
            (0, "atcoder", "aarav_ac", "AtCoder Beginner Contest 489", 20, 17, 1120, 1192, None, 520),
            (1, "atcoder", "priya_ac", "AtCoder Beginner Contest 489", 20, 11, 980, 1042, None, 890),
            (2, "atcoder", "rohan_ac", "AtCoder Beginner Contest 489", 20, 8, 890, 960, None, 1120),
            (4, "atcoder", "vikram_ac", "AtCoder Beginner Contest 489", 20, 22, 1610, 1674, None, 132),
            (5, "atcoder", "ananya_ac", "AtCoder Beginner Contest 489", 20, 14, 1240, 1398, None, 74),
            (7, "atcoder", "meera_ac", "AtCoder Beginner Contest 489", 20, 3, 720, 795, None, 1680),
            (9, "atcoder", "tanvi_ac", "AtCoder Beginner Contest 489", 20, 9, 1010, 1068, None, 760),
            (10, "atcoder", "nikhil_ac", "AtCoder Beginner Contest 489", 20, 5, 840, 888, None, 1410),
            (12, "atcoder", "sid_ac", "AtCoder Beginner Contest 489", 20, 16, 1290, 1335, None, 410),
            (13, "atcoder", "kavya_ac", "AtCoder Beginner Contest 489", 20, 1, 0, 748, None, 2110),

            # HackerRank Algorithms Sprint — Ishaan Patel tops HR gain (+134.5)
            (0, "hackerrank", "aarav_hr", "HackerRank Algorithms Sprint", 22, 6, 1810.0, 1862.5, None, 48),
            (1, "hackerrank", "priya_hr", "HackerRank Algorithms Sprint", 22, 4, 1680.0, 1742.0, None, 96),
            (2, "hackerrank", "rohan_hr", "HackerRank Algorithms Sprint", 22, 3, 1620.0, 1674.0, None, 130),
            (4, "hackerrank", "vikram_hr", "HackerRank Algorithms Sprint", 22, 10, 2020.0, 2068.0, None, 14),
            (5, "hackerrank", "ananya_hr", "HackerRank Algorithms Sprint", 22, 5, 1750.0, 1805.0, None, 72),
            (6, "hackerrank", "ishaan_hr", "HackerRank Algorithms Sprint", 22, 7, 1710.0, 1844.5, None, 29),
            (8, "hackerrank", "dev_hr", "HackerRank Algorithms Sprint", 22, 2, 1540.0, 1592.0, None, 210),
            (9, "hackerrank", "tanvi_hr", "HackerRank Algorithms Sprint", 22, 6, 1780.0, 1828.0, None, 58),
            (12, "hackerrank", "sid_hr", "HackerRank Algorithms Sprint", 22, 8, 1860.0, 1906.0, None, 36),
            (14, "hackerrank", "harsh_hr", "HackerRank Algorithms Sprint", 22, 1, 1500.0, 1612.0, None, 182),
        ]
        older_rows = [
            (15, "codeforces", "kabir_cf", "Codeforces Round 1134 (Div. 2)", -35 * 86400, 11, 1300, 1342, 2, 1800),
            (16, "leetcode", "riya_lc", "Weekly Contest 529", -14 * 86400, 7, 1620.0, 1665.0, 2, 1450),
            (17, "codechef", "arjun_cc", "Starters 265 (Rated)", -21 * 86400, 9, 1550, 1584, None, 690),
            (18, "codeforces", "pooja_cf", "Codeforces Round 1136 (Div. 2)", -28 * 86400, 4, 1190, 1228, 1, 2410),
            (19, "atcoder", "karan_ac", "AtCoder Beginner Contest 482", -42 * 86400, 6, 940, 978, None, 1520),
        ]
        for pidx, plat, h, cname, hrs, cidx, old_r, new_r, solved, rank in demo_contests:
            conn.execute(
                """
                INSERT INTO contest_history (
                    person_id, platform, handle, contest_name, contest_ts,
                    contest_index, old_rating, new_rating, rating_delta, problems_solved, rank
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pids[pidx], plat, h, cname, start_ts + hrs * 3600,
                    cidx, old_r, new_r, round(new_r - old_r, 1), solved, rank,
                ),
            )
        for pidx, plat, h, cname, offset_sec, cidx, old_r, new_r, solved, rank in older_rows:
            conn.execute(
                """
                INSERT INTO contest_history (
                    person_id, platform, handle, contest_name, contest_ts,
                    contest_index, old_rating, new_rating, rating_delta, problems_solved, rank
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    pids[pidx], plat, h, cname, start_ts + offset_sec,
                    cidx, old_r, new_r, round(new_r - old_r, 1), solved, rank,
                ),
            )
    return len(demo_people)


def main() -> int:
    init_db()
    if "--seed-demo" in sys.argv:
        n = seed_demo()
        print(f"Seeded {n} demo people and their weekly contests.")
        return 0
    if "--clear-demo" in sys.argv:
        with _db() as conn:
            conn.execute("DELETE FROM people WHERE COALESCE(member_id, '') LIKE 'DEMO%'")
        print("Cleared demo data.")
        return 0
    if "--check" in sys.argv:
        print("DB & fetchers initialized OK")
        return 0
    if "--sync" in sys.argv:
        print(json.dumps(sync_all()))
        return 0
    port = 8765
    pos_args = [a for a in sys.argv[1:] if not a.startswith("-")]
    if pos_args:
        try:
            port = int(pos_args[0])
        except ValueError:
            _log(f"Invalid port: {pos_args[0]!r}")
            return 2
        if not (1 <= port <= 65535):
            _log(f"Port out of range: {port}")
            return 2
    threading.Thread(target=_auto_sync_loop, args=(300,), daemon=True).start()
    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    print(f"CP Tracker running publicly at http://0.0.0.0:{port}")
    server.serve_forever()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
