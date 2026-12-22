import { getDb, PLATFORMS } from './db.mjs';

export { PLATFORMS };

export const PLATFORM_LABELS = {
  codeforces: 'Codeforces',
  leetcode: 'LeetCode',
  codechef: 'CodeChef',
  atcoder: 'AtCoder',
  hackerrank: 'HackerRank',
};

export const HANDLE_RE = /^[A-Za-z0-9._-]+$/;
export const MAX_BODY_BYTES = 16384;
export const MAX_HTTP_BYTES = 5 * 1024 * 1024;
export const MAX_NAME_LEN = 80;
export const MAX_COLLEGE_LEN = 100;
export const MAX_LINKEDIN_LEN = 120;
export const MAX_BIO_LEN = 400;
export const MAX_HANDLE_LEN = 60;
export const MAX_WEEKS_AGO = 520;
export const SYNC_COOLDOWN_SEC = 60;

const USER_AGENT = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36';
const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

export function quoteHandle(handle) {
  const h = String(handle || '').trim();
  if (!h || h.length > MAX_HANDLE_LEN || !HANDLE_RE.test(h)) {
    throw new Error('Invalid handle format');
  }
  return encodeURIComponent(h);
}

async function httpGet(url, { method = 'GET', body, headers, retries = 1 } = {}) {
  for (let attempt = 0; attempt <= retries; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method,
        body,
        headers: { 'User-Agent': USER_AGENT, ...(headers || {}) },
        signal: AbortSignal.timeout(12000),
      });
    } catch (err) {
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      throw err;
    }
    if (!res.ok) {
      if ((res.status === 429 || res.status >= 500) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 300));
        continue;
      }
      const err = new Error(`HTTP ${res.status}`);
      err.status = res.status;
      try {
        const txt = await res.text();
        err.body = txt.slice(0, 4096);
      } catch {
        err.body = '';
      }
      throw err;
    }
    const buf = await res.arrayBuffer();
    if (buf.byteLength > MAX_HTTP_BYTES) {
      throw new Error('Upstream response exceeded 5 MB limit');
    }
    return new TextDecoder('utf-8').decode(buf);
  }
}

export function parseCodechefAllRating(body) {
  const m = /var\s+all_rating\s*=\s*/.exec(body);
  if (!m) return [];
  const start = body.indexOf('[', m.index + m[0].length);
  if (start === -1) return [];
  let depth = 0;
  let inStr = false;
  let esc = false;
  for (let i = start; i < body.length; i++) {
    const ch = body[i];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') inStr = true;
    else if (ch === '[') depth++;
    else if (ch === ']') {
      depth--;
      if (depth === 0) {
        const parsed = JSON.parse(body.slice(start, i + 1));
        return Array.isArray(parsed) ? parsed : [];
      }
    }
  }
  return [];
}

function escapeRe(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export async function verifyHandle(platform, handle) {
  const rawH = String(handle || '').trim();
  let h;
  try {
    h = quoteHandle(rawH);
  } catch {
    return 'not_found';
  }
  try {
    if (platform === 'codeforces') {
      const d = JSON.parse(await httpGet(`https://codeforces.com/api/user.info?handles=${h}`));
      if (d?.status === 'OK' && Array.isArray(d.result) && d.result.length > 0) return 'ok';
      const comment = String(d?.comment || '').toLowerCase();
      if (d?.status === 'FAILED' && comment.includes('not found')) return 'not_found';
      return 'upstream_error';
    }
    if (platform === 'leetcode') {
      const d = JSON.parse(
        await httpGet('https://leetcode.com/graphql', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            query: 'query($u: String!) { matchedUser(username: $u) { username } }',
            variables: { u: rawH },
          }),
        })
      );
      if (d?.data?.matchedUser) return 'ok';
      const errs = Array.isArray(d?.errors) ? d.errors : [];
      if (errs.length > 0 && !errs.some((e) => String(e?.message || '').toLowerCase().includes('does not exist'))) {
        return 'upstream_error';
      }
      return 'not_found';
    }
    if (platform === 'atcoder') {
      const body = await httpGet(`https://atcoder.jp/users/${h}`);
      const re = new RegExp(`/users/${escapeRe(rawH)}/history(?:"|'|\\?|/|\\s|$)`, 'i');
      return re.test(body) ? 'ok' : 'not_found';
    }
    if (platform === 'codechef') {
      const body = await httpGet(`https://www.codechef.com/users/${h}`);
      const hasLink = new RegExp(`/users/${escapeRe(rawH)}(?:["'/?#\\s]|$)`, 'i').test(body);
      const hasMarker =
        body.includes('var all_rating') ||
        body.includes('rating-number') ||
        body.includes('user-details-container');
      return hasLink && hasMarker ? 'ok' : 'not_found';
    }
    if (platform === 'hackerrank') {
      const d = JSON.parse(await httpGet(`https://www.hackerrank.com/rest/hackers/${h}/rating_histories_elo`));
      return d && typeof d === 'object' && Array.isArray(d.models) ? 'ok' : 'upstream_error';
    }
  } catch (err) {
    if (err && err.status === 404) return 'not_found';
    // Codeforces returns HTTP 400 with {"status":"FAILED","comment":"...not found"} for missing handles.
    if (platform === 'codeforces' && err && err.status === 400 && err.body) {
      try {
        const d = JSON.parse(err.body);
        const comment = String(d?.comment || '').toLowerCase();
        if (d?.status === 'FAILED' && comment.includes('not found')) return 'not_found';
      } catch {
        // fall through to upstream_error
      }
    }
    return 'upstream_error';
  }
  return 'not_found';
}

function round1(val) {
  return Math.round(val * 10) / 10;
}

async function fetchCodeforcesBundle(handle) {
  const h = quoteHandle(handle);
  const rows = JSON.parse(await httpGet(`https://codeforces.com/api/user.rating?handle=${h}`))?.result || [];
  const out = [];
  if (rows.length > 0) {
    const solvedByCid = new Map();
    try {
      const subs =
        JSON.parse(await httpGet(`https://codeforces.com/api/user.status?handle=${h}&from=1&count=300`))?.result || [];
      for (const s of subs) {
        const pt = s?.author?.participantType;
        if (s?.verdict === 'OK' && (pt === 'CONTESTANT' || pt === 'OUT_OF_COMPETITION')) {
          const cid = s.contestId;
          const idx = s?.problem?.index;
          if (cid && idx) {
            if (!solvedByCid.has(cid)) solvedByCid.set(cid, new Set());
            solvedByCid.get(cid).add(idx);
          }
        }
      }
    } catch (err) {
      console.error(`[cf user.status] ${handle}:`, err.message);
    }
    rows.forEach((r, i) => {
      const oldR = Number(r.oldRating);
      const newR = Number(r.newRating);
      const cid = r.contestId;
      out.push({
        contest_name: r.contestName,
        contest_ts: Math.trunc(Number(r.ratingUpdateTimeSeconds)),
        contest_index: i + 1,
        old_rating: oldR,
        new_rating: newR,
        rating_delta: newR - oldR,
        problems_solved: solvedByCid.has(cid) ? solvedByCid.get(cid).size : null,
        rank: Math.trunc(Number(r.rank || 0)),
      });
    });
  }
  let profile = null;
  try {
    const info = JSON.parse(await httpGet(`https://codeforces.com/api/user.info?handles=${h}`));
    const infoRows = info?.result || [];
    profile = infoRows[0] || {};
  } catch (err) {
    console.error(`[cf user.info] ${handle}:`, err.message);
  }
  return [out, profile];
}

async function fetchLeetcodeBundle(handle) {
  const rawH = String(handle || '').trim();
  quoteHandle(rawH);
  const data = JSON.parse(
    await httpGet('https://leetcode.com/graphql', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        query:
          'query($u: String!) { ' +
          'userContestRankingHistory(username: $u) { attended rating problemsSolved contest { title startTime } } ' +
          'userContestRanking(username: $u) { attendedContestsCount rating globalRanking totalParticipants topPercentage badge { name } } ' +
          '}',
        variables: { u: rawH },
      }),
    })
  );
  const root = data?.data || {};
  const hist = (root.userContestRankingHistory || []).filter((x) => x && x.attended);
  const out = [];
  let prevR = 1500.0;
  hist.forEach((r, i) => {
    const newR = round1(Number(r.rating));
    out.push({
      contest_name: r.contest.title,
      contest_ts: Math.trunc(Number(r.contest.startTime)),
      contest_index: i + 1,
      old_rating: prevR,
      new_rating: newR,
      rating_delta: round1(newR - prevR),
      problems_solved: Math.trunc(Number(r.problemsSolved || 0)),
      rank: null,
    });
    prevR = newR;
  });
  let ranking = root.userContestRanking || {};
  if (ranking && typeof ranking === 'object' && ranking.badge && typeof ranking.badge === 'object') {
    ranking = { ...ranking, badge: ranking.badge.name };
  }
  return [out, ranking && typeof ranking === 'object' ? ranking : {}];
}

async function fetchAtcoderBundle(handle) {
  const h = quoteHandle(handle);
  const rows = JSON.parse(await httpGet(`https://atcoder.jp/users/${h}/history/json`)).filter((r) => r && r.IsRated);
  const parsed = rows
    .map((r) => [Math.floor(Date.parse(r.EndTime) / 1000), r])
    .filter(([ts]) => Number.isFinite(ts))
    .sort((a, b) => a[0] - b[0] || String(a[1].ContestName || '').localeCompare(String(b[1].ContestName || '')));
  const out = parsed.map(([ts, r], i) => {
    const oldR = Number(r.OldRating);
    const newR = Number(r.NewRating);
    return {
      contest_name: r.ContestName,
      contest_ts: ts,
      contest_index: i + 1,
      old_rating: oldR,
      new_rating: newR,
      rating_delta: newR - oldR,
      problems_solved: null,
      rank: Math.trunc(Number(r.Place || 0)),
    };
  });
  if (parsed.length === 0) return [out, {}];
  const last = parsed[parsed.length - 1][1];
  return [
    out,
    {
      latest_performance: last.Performance,
      latest_inner_performance: last.InnerPerformance,
      peak_performance: parsed.reduce((mx, [, r]) => Math.max(mx, Math.trunc(Number(r.Performance || 0))), 0),
      rated_contests: parsed.length,
    },
  ];
}

async function fetchCodechefBundle(handle) {
  const h = quoteHandle(handle);
  const body = await httpGet(`https://www.codechef.com/users/${h}`);
  const rows = parseCodechefAllRating(body);
  if (rows.length === 0) return [[], {}];
  const parsed = rows
    .map((r) => {
      const iso = String(r.end_date || '').replace(' ', 'T') + '+05:30';
      return [Math.floor(Date.parse(iso) / 1000), r];
    })
    .filter(([ts]) => Number.isFinite(ts))
    .sort((a, b) => a[0] - b[0] || String(a[1].name || '').localeCompare(String(b[1].name || '')));
  const out = [];
  let prevR = null;
  parsed.forEach(([ts, r], i) => {
    const newR = Number(r.rating);
    const oldR = prevR !== null ? prevR : 0.0;
    out.push({
      contest_name: r.name,
      contest_ts: ts,
      contest_index: i + 1,
      old_rating: oldR,
      new_rating: newR,
      rating_delta: newR - oldR,
      problems_solved: null,
      rank: Math.trunc(Number(r.rank || 0)),
    });
    prevR = newR;
  });
  if (parsed.length === 0) return [[], {}];
  const last = parsed[parsed.length - 1][1];
  return [
    out,
    {
      latest_color: last.color,
      latest_rank: last.rank,
      penalised_entries: parsed.filter(([, r]) => Boolean(r.penalised_in)).length,
      rated_contests: parsed.length,
    },
  ];
}

async function fetchHackerrankBundle(handle) {
  const h = quoteHandle(handle);
  const data = JSON.parse(await httpGet(`https://www.hackerrank.com/rest/hackers/${h}/rating_histories_elo`));
  const models = data?.models || [];
  const cats = models.map((m) => m?.category).filter(Boolean);
  const out = [];
  for (const model of models) {
    const events = [...(model?.events || [])].sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
    let prevR = null;
    for (const e of events) {
      const newR = round1(Number(e.rating));
      const oldR = prevR !== null ? prevR : 0.0;
      const ts = Math.floor(Date.parse(String(e.date || '')) / 1000);
      if (!Number.isFinite(ts)) continue;
      out.push({
        contest_name: e.contest_name,
        contest_ts: ts,
        contest_index: 0,
        old_rating: oldR,
        new_rating: newR,
        rating_delta: round1(newR - oldR),
        problems_solved: null,
        rank: Math.trunc(Number(e.rank || 0)),
      });
      prevR = newR;
    }
  }
  out.sort((a, b) => a.contest_ts - b.contest_ts || String(a.contest_name).localeCompare(String(b.contest_name)));
  out.forEach((row, i) => {
    row.contest_index = i + 1;
  });
  return [out, cats.length ? { categories: cats.join(', ') } : {}];
}

const BUNDLERS = {
  codeforces: fetchCodeforcesBundle,
  leetcode: fetchLeetcodeBundle,
  codechef: fetchCodechefBundle,
  atcoder: fetchAtcoderBundle,
  hackerrank: fetchHackerrankBundle,
};

export async function fetchSolvedCounts(platform, handle, weekStartTs) {
  const h = quoteHandle(handle);
  if (platform === 'codeforces') {
    const subs = JSON.parse(await httpGet(`https://codeforces.com/api/user.status?handle=${h}&from=1&count=2000`))?.result || [];
    const life = new Set();
    const wk = new Set();
    for (const s of subs) {
      if (s?.verdict === 'OK') {
        const prob = s.problem || {};
        const key = `${prob.contestId ?? ''}|${prob.index ?? ''}|${prob.name ?? ''}`;
        life.add(key);
        if (Math.trunc(Number(s.creationTimeSeconds || 0)) >= weekStartTs) wk.add(key);
      }
    }
    return [life.size, wk.size];
  }
  if (platform === 'leetcode') {
    const d = JSON.parse(
      await httpGet('https://leetcode.com/graphql', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: 'query($u: String!) { matchedUser(username: $u) { submitStatsGlobal { acSubmissionNum { difficulty count } } } }',
          variables: { u: String(handle || '').trim() },
        }),
      })
    );
    const nums = d?.data?.matchedUser?.submitStatsGlobal?.acSubmissionNum || [];
    const all = nums.find((x) => x?.difficulty === 'All');
    return [Math.trunc(Number(all?.count || 0)), null];
  }
  if (platform === 'codechef') {
    const body = await httpGet(`https://www.codechef.com/users/${h}`);
    const m = /Total Problems Solved:\s*(\d+)/i.exec(body);
    return [m ? Math.trunc(Number(m[1])) : 0, null];
  }
  if (platform === 'atcoder') {
    const d = JSON.parse(await httpGet(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/ac_rank?user=${h}`));
    const lifeCnt = Math.trunc(Number(d?.count || 0));
    const wkSet = new Set();
    try {
      const subs = JSON.parse(
        await httpGet(`https://kenkoooo.com/atcoder/atcoder-api/v3/user/submissions?user=${h}&from_second=${weekStartTs}`)
      );
      if (Array.isArray(subs)) {
        for (const s of subs) {
          if (s?.result === 'AC' && s.problem_id) wkSet.add(String(s.problem_id));
        }
      }
    } catch (err) {
      console.error(`[atcoder wk subs] ${handle}:`, err.message);
    }
    return [lifeCnt, wkSet.size];
  }
  if (platform === 'hackerrank') {
    const d = JSON.parse(await httpGet(`https://www.hackerrank.com/rest/hackers/${h}/badges`));
    const models = Array.isArray(d?.models) ? d.models : [];
    const total = models.reduce((sum, m) => sum + Math.trunc(Number(m?.solved || 0)), 0);
    return [total, null];
  }
  return [0, null];
}

export function sundayWeekBounds(weeksAgo = 0) {
  const nowUtcMs = Date.now();
  const ist = new Date(nowUtcMs + IST_OFFSET_MS);
  const daysSinceSunday = ist.getUTCDay(); // Sunday = 0
  const thisSundayIstMs = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() - daysSinceSunday);
  const startIstMs = thisSundayIstMs - 7 * weeksAgo * 86400 * 1000;
  const endIstMs = startIstMs + 7 * 86400 * 1000;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const fmt = (ms) => {
    const d = new Date(ms);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    return `${dd} ${months[d.getUTCMonth()]} ${d.getUTCFullYear()} (Sun)`;
  };
  return {
    startTs: Math.floor((startIstMs - IST_OFFSET_MS) / 1000),
    endTs: Math.floor((endIstMs - IST_OFFSET_MS) / 1000),
    label: `${fmt(startIstMs)} → ${fmt(endIstMs)}`,
  };
}

function parseCreatedTs(val) {
  if (!val) return null;
  const s = String(val).trim();
  const iso = s.includes('T') ? s : s.replace(' ', 'T') + 'Z';
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
}

function serializePerson(doc, includePrivate = false) {
  const out = {
    id: doc.id,
    name: doc.name,
    user_id: doc.name,
    username: (doc.username && String(doc.username).trim()) || doc.name,
    codeforces: doc.codeforces || '',
    leetcode: doc.leetcode || '',
    codechef: doc.codechef || '',
    atcoder: doc.atcoder || '',
    hackerrank: doc.hackerrank || '',
    created_at: doc.created_at || '',
  };
  if (includePrivate) {
    out.college = doc.college || '';
    out.linkedin = doc.linkedin || '';
    out.bio = doc.bio || '';
  }
  return out;
}

function normalizeProfile(raw) {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw;
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
  return {};
}

export async function syncAll(personId = null, { maxUsers = null, budgetMs = null } = {}) {
  const db = await getDb();
  const peopleCol = db.collection('people');
  const historyCol = db.collection('contest_history');
  const solvedCol = db.collection('solved_stats');
  const { startTs: weekStartTs } = sundayWeekBounds(0);

  const query = {
    $or: [{ member_id: null }, { member_id: { $not: /^DEMO/ } }],
  };
  if (personId !== null) query.id = personId;
  let cursor = peopleCol.find(query).sort({ last_synced_at: 1, id: 1 });
  if (maxUsers && Number.isInteger(maxUsers) && maxUsers > 0) {
    cursor = cursor.limit(maxUsers);
  }
  const people = await cursor.toArray();
  const prevDocs = people.length
    ? await solvedCol.find({ person_id: { $in: people.map((p) => p.id) } }).toArray()
    : [];
  const prevStats = new Map(prevDocs.map((d) => [`${d.person_id}|${d.platform}`, d]));

  let synced = 0;
  let usersProcessed = 0;
  const errors = [];
  const startedAt = Date.now();
  const nowIso = new Date().toISOString().replace('T', ' ').slice(0, 19);

  const syncOnePerson = async (p) => {
    const apiProfile = { ...normalizeProfile(p.profile_json) };
    const activePlats = [];
    for (const plat of PLATFORMS) {
      const handle = String(p[plat] || '').trim();
      if (!handle) {
        delete apiProfile[plat];
        continue;
      }
      activePlats.push([plat, handle]);
    }

    const [settled, solvedSettled] = await Promise.all([
      Promise.allSettled(
        activePlats.map(async ([plat, handle]) => {
          const [hist, extra] = await BUNDLERS[plat](handle);
          return { plat, handle, hist, extra };
        })
      ),
      Promise.allSettled(
        activePlats.map(async ([plat, handle]) => {
          const [lifeCnt, exactWk] = await fetchSolvedCounts(plat, handle, weekStartTs);
          return { plat, handle, lifeCnt, exactWk };
        })
      ),
    ]);

    const fetchedRows = [];
    for (let i = 0; i < settled.length; i++) {
      const res = settled[i];
      const [plat, handle] = activePlats[i];
      if (res.status === 'fulfilled') {
        const { hist, extra } = res.value;
        fetchedRows.push([plat, handle, hist]);
        if (extra !== null) {
          if (Object.keys(extra).length > 0) apiProfile[plat] = extra;
          else delete apiProfile[plat];
        }
        synced += 1;
      } else {
        errors.push(`${p.name} (${plat}:${handle}): ${res.reason?.message || res.reason}`);
      }
    }

    const solvedOps = [];
    for (let i = 0; i < solvedSettled.length; i++) {
      const res = solvedSettled[i];
      const [plat, handle] = activePlats[i];
      if (res.status !== 'fulfilled') {
        console.error(`[solved_stats] ${p.name} (${plat}:${handle}):`, res.reason?.message || res.reason);
        continue;
      }
      const { lifeCnt, exactWk } = res.value;
      const prev = prevStats.get(`${p.id}|${plat}`);
      const snap =
        prev && Number(prev.week_start_ts) === weekStartTs
          ? Math.trunc(Number(prev.week_start_snapshot ?? lifeCnt))
          : lifeCnt;
      const wkCnt = exactWk !== null ? exactWk : Math.max(0, lifeCnt - snap);
      solvedOps.push({
        updateOne: {
          filter: { person_id: p.id, platform: plat },
          update: {
            $set: {
              handle,
              lifetime_solved: lifeCnt,
              weekly_solved: wkCnt,
              week_start_ts: weekStartTs,
              week_start_snapshot: snap,
              updated_at: nowIso,
            },
          },
          upsert: true,
        },
      });
    }

    const ops = [];
    for (const [plat, handle, hist] of fetchedRows) {
      for (const row of hist) {
        const setFields = {
          contest_index: row.contest_index,
          old_rating: row.old_rating,
          new_rating: row.new_rating,
          rating_delta: row.rating_delta,
          rank: row.rank,
          updated_at: nowIso,
        };
        if (row.problems_solved !== null && row.problems_solved !== undefined) {
          setFields.problems_solved = row.problems_solved;
        }
        const setOnInsert = {
          person_id: p.id,
          platform: plat,
          handle,
          contest_name: row.contest_name,
          contest_ts: row.contest_ts,
        };
        if (row.problems_solved === null || row.problems_solved === undefined) {
          setOnInsert.problems_solved = null;
        }
        ops.push({
          updateOne: {
            filter: {
              person_id: p.id,
              platform: plat,
              contest_name: row.contest_name,
              contest_ts: row.contest_ts,
            },
            update: { $set: setFields, $setOnInsert: setOnInsert },
            upsert: true,
          },
        });
      }
    }
    if (ops.length > 0) {
      await historyCol.bulkWrite(ops, { ordered: false });
    }
    if (solvedOps.length > 0) {
      await solvedCol.bulkWrite(solvedOps, { ordered: false });
    }
    await peopleCol.updateOne(
      { id: p.id },
      { $set: { profile_json: apiProfile, last_synced_at: Math.floor(Date.now() / 1000) } }
    );
    usersProcessed += 1;
  };

  // Sync 2 users concurrently to double throughput without hammering upstream APIs.
  for (let i = 0; i < people.length; i += 2) {
    if (budgetMs && usersProcessed > 0 && Date.now() - startedAt >= budgetMs) break;
    await Promise.all(people.slice(i, i + 2).map(syncOnePerson));
  }
  return { synced, usersProcessed, errors };
}

export async function getPersonProfile({ name = null, personId = null } = {}) {
  const db = await getDb();
  const peopleCol = db.collection('people');
  let row = null;
  if (personId !== null) {
    row = await peopleCol.findOne({ id: personId });
  } else if (name && name.trim()) {
    row = await peopleCol.findOne({ name_lc: name.trim().toLowerCase() });
  } else {
    return null;
  }
  if (!row) return null;

  const person = serializePerson(row, true);
  const { startTs: curWeekStartTs } = sundayWeekBounds(0);
  const [hist, solvedDocs] = await Promise.all([
    db
      .collection('contest_history')
      .find(
        { person_id: row.id },
        { projection: { _id: 0, person_id: 0, updated_at: 0 } }
      )
      .sort({ contest_ts: -1, contest_index: -1 })
      .toArray(),
    db
      .collection('solved_stats')
      .find({ person_id: row.id }, { projection: { _id: 0 } })
      .toArray(),
  ]);
  const solvedByPlat = new Map(solvedDocs.map((d) => [d.platform, d]));

  const platformSummary = {};
  let weeklyQuestionsTotal = 0;
  let lifetimeQuestionsTotal = 0;
  for (const p of PLATFORMS) {
    const handle = person[p].trim();
    const pRows = hist.filter((c) => c.platform === p);
    const ratings = pRows.filter((c) => c.new_rating !== null && c.new_rating !== undefined).map((c) => Number(c.new_rating));
    const st = solvedByPlat.get(p);
    const lifeQ = st ? Math.trunc(Number(st.lifetime_solved || 0)) : 0;
    const wkQ = st && Number(st.week_start_ts) === curWeekStartTs ? Math.trunc(Number(st.weekly_solved || 0)) : 0;
    weeklyQuestionsTotal += wkQ;
    lifetimeQuestionsTotal += lifeQ;
    platformSummary[p] = {
      label: PLATFORM_LABELS[p],
      handle,
      linked: Boolean(handle),
      contests: pRows.length,
      latest_rating: ratings.length ? ratings[0] : null,
      peak_rating: ratings.length ? Math.max(...ratings) : null,
      net_delta: round1(pRows.reduce((s, c) => s + Number(c.rating_delta || 0), 0)),
      total_solved: pRows.reduce((s, c) => s + Math.trunc(Number(c.problems_solved || 0)), 0),
      weekly_solved: wkQ,
      lifetime_solved: lifeQ,
    };
  }
  const allRatings = hist.filter((c) => c.new_rating !== null && c.new_rating !== undefined).map((c) => Number(c.new_rating));
  return {
    person,
    platform_summary: platformSummary,
    totals: {
      contests: hist.length,
      total_solved: hist.reduce((s, c) => s + Math.trunc(Number(c.problems_solved || 0)), 0),
      weekly_questions: weeklyQuestionsTotal,
      lifetime_questions: lifetimeQuestionsTotal,
      peak_rating: allRatings.length ? Math.max(...allRatings) : 0.0,
      net_delta: round1(hist.reduce((s, c) => s + Number(c.rating_delta || 0), 0)),
    },
    contests: hist,
    api_profile: normalizeProfile(row.profile_json),
  };
}

export async function getDashboard(weeksAgo = 0) {
  const { startTs, endTs, label: weekLabel } = sundayWeekBounds(weeksAgo);
  const refTs = Math.min(Math.floor(Date.now() / 1000), endTs);
  const db = await getDb();

  const [rawPeople, rawWeekRows, lastAgg, rawSolvedDocs] = await Promise.all([
    db
      .collection('people')
      .find({}, { projection: { _id: 0, profile_json: 0, pin_hash: 0, pin_fails: 0, pin_locked_until: 0, last_synced_at: 0, college: 0, linkedin: 0, bio: 0 } })
      .sort({ id: -1 })
      .toArray(),
    db
      .collection('contest_history')
      .find(
        { contest_ts: { $gte: startTs, $lt: endTs } },
        { projection: { _id: 0, updated_at: 0 } }
      )
      .sort({ contest_ts: -1 })
      .toArray(),
    db
      .collection('contest_history')
      .aggregate([
        { $match: { contest_ts: { $lt: endTs } } },
        { $group: { _id: '$person_id', last_ts: { $max: '$contest_ts' } } },
      ])
      .toArray(),
    db
      .collection('solved_stats')
      .find({ week_start_ts: startTs }, { projection: { _id: 0, updated_at: 0 } })
      .toArray(),
  ]);

  const peopleById = new Map(rawPeople.map((p) => [p.id, p]));
  const solvedRows = rawSolvedDocs
    .filter((r) => peopleById.has(r.person_id))
    .map((r) => ({ ...r, name: peopleById.get(r.person_id).name }));
  const weekRows = rawWeekRows
    .filter((r) => peopleById.has(r.person_id))
    .map((r) => ({ ...r, name: peopleById.get(r.person_id).name }));
  const lastByPid = new Map(lastAgg.map((r) => [r._id, r.last_ts]));

  const byPlatform = {};
  for (const plat of PLATFORMS) {
    const prows = weekRows.filter((r) => r.platform === plat);
    const agg = new Map();
    const debuts = [];
    for (const r of prows) {
      const pid = r.person_id;
      let entry = agg.get(pid);
      if (!entry) {
        entry = {
          person_id: pid,
          name: r.name,
          handle: r.handle,
          contests_in_week: 0,
          net_delta: 0.0,
          total_solved: 0,
          has_solved: false,
          latest_rating: r.new_rating,
          latest_ts: r.contest_ts,
        };
        agg.set(pid, entry);
      }
      entry.contests_in_week += 1;
      if (r.rating_delta !== null && r.rating_delta !== undefined) {
        entry.net_delta = round1(entry.net_delta + Number(r.rating_delta));
      }
      if (r.problems_solved !== null && r.problems_solved !== undefined) {
        entry.total_solved += Math.trunc(Number(r.problems_solved));
        entry.has_solved = true;
      }
      if (r.contest_ts >= entry.latest_ts) {
        entry.latest_ts = r.contest_ts;
        entry.latest_rating = r.new_rating;
      }
      if (r.contest_index === 1) {
        debuts.push({
          name: r.name,
          handle: r.handle,
          contest_name: r.contest_name,
          new_rating: r.new_rating,
        });
      }
    }

    const members = [...agg.values()];
    const platQ = solvedRows
      .filter((r) => r.platform === plat && (Number(r.weekly_solved || 0) > 0 || Number(r.lifetime_solved || 0) > 0))
      .map((r) => ({
        person_id: r.person_id,
        name: r.name,
        handle: r.handle,
        weekly_solved: Math.trunc(Number(r.weekly_solved || 0)),
        lifetime_solved: Math.trunc(Number(r.lifetime_solved || 0)),
      }))
      .sort((a, b) => b.weekly_solved - a.weekly_solved || b.lifetime_solved - a.lifetime_solved || a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .slice(0, 5);
    byPlatform[plat] = {
      label: PLATFORM_LABELS[plat],
      most_correct: members
        .filter((m) => m.has_solved)
        .sort((a, b) => b.total_solved - a.total_solved || b.net_delta - a.net_delta)
        .slice(0, 5),
      most_questions_weekly: platQ,
      first_contest: debuts,
      max_gain: [...members].sort((a, b) => b.net_delta - a.net_delta).slice(0, 5),
      contest_count: prows.length,
    };
  }

  const qAgg = new Map();
  for (const r of solvedRows) {
    const wk = Math.trunc(Number(r.weekly_solved || 0));
    const lf = Math.trunc(Number(r.lifetime_solved || 0));
    if (wk <= 0 && lf <= 0) continue;
    let entry = qAgg.get(r.person_id);
    if (!entry) {
      entry = { id: r.person_id, name: r.name, weekly_solved: 0, lifetime_solved: 0, platforms: [] };
      qAgg.set(r.person_id, entry);
    }
    entry.weekly_solved += wk;
    entry.lifetime_solved += lf;
    if (!entry.platforms.includes(r.platform)) entry.platforms.push(r.platform);
  }
  const topQuestionsWeekly = [...qAgg.values()]
    .sort((a, b) => b.weekly_solved - a.weekly_solved || b.lifetime_solved - a.lifetime_solved)
    .slice(0, 10);

  const activePids = new Set(weekRows.map((r) => r.person_id));
  const shameList = [];
  for (const p of rawPeople) {
    if (activePids.has(p.id)) continue;
    const isDemo = typeof p.member_id === 'string' && p.member_id.startsWith('DEMO');
    if (weeksAgo > 0 && !isDemo) {
      const cts = parseCreatedTs(p.created_at);
      if (cts !== null && cts >= endTs) continue;
    }
    const lastTs = lastByPid.get(p.id);
    const weeksMia = lastTs ? Math.max(1, Math.floor((refTs - lastTs) / (7 * 86400))) : 1;
    const handles = PLATFORMS.filter((pl) => String(p[pl] || '').trim()).map(
      (pl) => `${PLATFORM_LABELS[pl]}: ${p[pl]}`
    );
    shameList.push({
      id: p.id,
      name: p.name,
      weeks_mia: weeksMia,
      handles: handles.join(', '),
    });
  }
  shameList.sort((a, b) => b.weeks_mia - a.weeks_mia || a.name.toLowerCase().localeCompare(b.name.toLowerCase()));

  return {
    week_label: weekLabel,
    weeks_ago: weeksAgo,
    platforms: byPlatform,
    top_questions_weekly: topQuestionsWeekly,
    wall_of_shame: shameList,
    week_contests: weekRows,
    people: rawPeople.map((p) => serializePerson(p, false)),
  };
}
