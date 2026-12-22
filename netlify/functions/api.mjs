import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { getDb, nextPersonId } from './_lib/db.mjs';
import {
  getDashboard,
  getPersonProfile,
  HANDLE_RE,
  MAX_BIO_LEN,
  MAX_BODY_BYTES,
  MAX_COLLEGE_LEN,
  MAX_HANDLE_LEN,
  MAX_LINKEDIN_LEN,
  MAX_NAME_LEN,
  MAX_WEEKS_AGO,
  PLATFORM_LABELS,
  PLATFORMS,
  SYNC_COOLDOWN_SEC,
  syncAll,
  verifyHandle,
} from './_lib/core.mjs';

const PIN_RE = /^\d{8}$/;
const MAX_PIN_FAILS = 5;
const PIN_LOCK_MS = 15 * 60 * 1000;

function hashPin(pin) {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(pin, salt, 32).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

function verifyPin(pin, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const derived = scryptSync(pin, parts[1], 32);
  const expected = Buffer.from(parts[2], 'hex');
  return expected.length === derived.length && timingSafeEqual(derived, expected);
}

const SECURITY_HEADERS = {
  'Content-Type': 'application/json; charset=utf-8',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
};

function json(obj, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { ...SECURITY_HEADERS, ...extraHeaders },
  });
}

async function readJsonBody(req) {
  const rawLen = req.headers.get('content-length');
  if (rawLen !== null) {
    const len = Number(rawLen);
    if (!Number.isInteger(len) || len < 0) return { error: 'Invalid Content-Length header.', status: 400 };
    if (len > MAX_BODY_BYTES) return { error: `Request body too large (max ${MAX_BODY_BYTES} bytes).`, status: 413 };
  }
  const text = await req.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) {
    return { error: `Request body too large (max ${MAX_BODY_BYTES} bytes).`, status: 413 };
  }
  if (!text) return { data: {} };
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'JSON body must be an object.', status: 400 };
    }
    return { data: parsed };
  } catch {
    return { error: 'Invalid JSON body.', status: 400 };
  }
}

async function verifyAccountPin(peopleCol, userId, pin) {
  const existing = await peopleCol.findOne({ name_lc: userId.toLowerCase() });
  if (!existing) return { error: json({ error: `ID '${userId}' not found.` }, 404) };
  if (!existing.pin_hash) {
    return { error: json({ error: `ID '${existing.name}' has no Edit PIN set yet. Contact the admin to set your PIN.` }, 409) };
  }
  const nowMs = Date.now();
  if (existing.pin_locked_until && existing.pin_locked_until > nowMs) {
    const retryAfter = Math.max(1, Math.ceil((existing.pin_locked_until - nowMs) / 1000));
    return {
      error: json(
        { error: `Too many incorrect PIN attempts for ID '${existing.name}'. Try again in ${Math.ceil(retryAfter / 60)} min.` },
        429,
        { 'Retry-After': String(retryAfter) }
      ),
    };
  }
  if (!verifyPin(pin, existing.pin_hash)) {
    const fails = (Number(existing.pin_fails) || 0) + 1;
    const update = fails >= MAX_PIN_FAILS
      ? { $set: { pin_fails: 0, pin_locked_until: nowMs + PIN_LOCK_MS } }
      : { $set: { pin_fails: fails } };
    await peopleCol.updateOne({ id: existing.id }, update);
    return { error: json({ error: `Incorrect 8-digit PIN for ID '${existing.name}'.` }, 403) };
  }
  if (existing.pin_fails || existing.pin_locked_until) {
    await peopleCol.updateOne({ id: existing.id }, { $set: { pin_fails: 0, pin_locked_until: 0 } });
  }
  return { existing };
}

function cleanOptionalFields(body) {
  const college = body.college ?? '';
  const linkedin = body.linkedin ?? '';
  const bio = body.bio ?? '';
  if (typeof college !== 'string' || college.trim().length > MAX_COLLEGE_LEN) {
    return { error: `College Name must be a string up to ${MAX_COLLEGE_LEN} characters.` };
  }
  if (typeof linkedin !== 'string' || linkedin.trim().length > MAX_LINKEDIN_LEN) {
    return { error: `LinkedIn ID must be a string up to ${MAX_LINKEDIN_LEN} characters.` };
  }
  if (typeof bio !== 'string' || bio.trim().length > MAX_BIO_LEN) {
    return { error: `Bio must be a string up to ${MAX_BIO_LEN} characters.` };
  }
  return { college: college.trim(), linkedin: linkedin.trim(), bio: bio.trim() };
}

export default async function handler(req) {
  const url = new URL(req.url);
  const path = url.pathname;

  try {
    if (req.method === 'GET' || req.method === 'HEAD') {
      if (path === '/api/dashboard') {
        const rawW = (url.searchParams.get('weeks_ago') ?? '0').trim() || '0';
        if (!/^-?\d+$/.test(rawW)) {
          return json({ error: `weeks_ago must be an integer between 0 and ${MAX_WEEKS_AGO}.` }, 400);
        }
        const weeksAgo = Number(rawW);
        if (weeksAgo < 0 || weeksAgo > MAX_WEEKS_AGO) {
          return json({ error: `weeks_ago must be between 0 and ${MAX_WEEKS_AGO}.` }, 400);
        }
        const data = await getDashboard(weeksAgo);
        const bypassCache = url.searchParams.has('_t');
        const cacheHdr = bypassCache
          ? { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'no-store' }
          : {
              'Cache-Control': 'public, max-age=5, s-maxage=30, stale-while-revalidate=120',
              'Netlify-CDN-Cache-Control': 'public, s-maxage=30, durable, stale-while-revalidate=120',
            };
        return req.method === 'HEAD'
          ? new Response(null, { status: 200, headers: { ...SECURITY_HEADERS, ...cacheHdr } })
          : json(data, 200, cacheHdr);
      }

      if (path === '/api/person') {
        const rawName = (url.searchParams.get('name') ?? '').trim();
        const rawId = (url.searchParams.get('id') ?? '').trim();
        if (rawName && rawId) return json({ error: "Provide either 'name' or 'id', not both." }, 400);
        let personId = null;
        if (rawId) {
          if (!/^\d+$/.test(rawId)) return json({ error: 'Invalid person id.' }, 400);
          personId = Number(rawId);
        }
        if (!rawName && personId === null) {
          return json({ error: "Query parameter 'name' or 'id' is required." }, 400);
        }
        const prof = await getPersonProfile({ name: rawName || null, personId });
        if (!prof) {
          return json({ error: `User '${rawName || personId}' not found.` }, 404, {
            'Cache-Control': 'public, max-age=5, s-maxage=10',
            'Netlify-CDN-Cache-Control': 'public, s-maxage=10, durable',
          });
        }
        const cacheHdr = url.searchParams.has('_t')
          ? { 'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'no-store' }
          : {
              'Cache-Control': 'public, max-age=5, s-maxage=20, stale-while-revalidate=60',
              'Netlify-CDN-Cache-Control': 'public, s-maxage=20, durable, stale-while-revalidate=60',
            };
        return req.method === 'HEAD'
          ? new Response(null, { status: 200, headers: { ...SECURITY_HEADERS, ...cacheHdr } })
          : json(prof, 200, cacheHdr);
      }

      return json({ error: 'Not found.' }, 404);
    }

    if (req.method === 'POST') {
      if (path === '/api/profile/load') {
        const parsed = await readJsonBody(req);
        if (parsed.error) return json({ error: parsed.error }, parsed.status);
        const body = parsed.data;
        const rawUid = body.user_id ?? body.name ?? '';
        const rawPin = body.pin ?? '';
        if (typeof rawUid !== 'string' || !rawUid.trim()) return json({ error: 'ID is required.' }, 400);
        if (typeof rawPin !== 'string' || !PIN_RE.test(rawPin.trim())) {
          return json({ error: 'An 8-digit numeric PIN (0-9 only) is required.' }, 400);
        }
        const db = await getDb();
        const check = await verifyAccountPin(db.collection('people'), rawUid.trim(), rawPin.trim());
        if (check.error) return check.error;
        const ex = check.existing;
        return json({
          person: {
            id: ex.id,
            user_id: ex.name,
            name: ex.name,
            username: (ex.username && String(ex.username).trim()) || ex.name,
            college: ex.college || '',
            linkedin: ex.linkedin || '',
            bio: ex.bio || '',
            codeforces: ex.codeforces || '',
            leetcode: ex.leetcode || '',
            codechef: ex.codechef || '',
            atcoder: ex.atcoder || '',
            hackerrank: ex.hackerrank || '',
          },
        }, 200);
      }

      if (path === '/api/profile/update') {
        const parsed = await readJsonBody(req);
        if (parsed.error) return json({ error: parsed.error }, parsed.status);
        const body = parsed.data;
        const rawUid = body.user_id ?? body.name ?? '';
        const rawPin = body.pin ?? '';
        const rawUsername = body.username ?? '';
        if (typeof rawUid !== 'string' || !rawUid.trim()) return json({ error: 'ID is required.' }, 400);
        if (typeof rawPin !== 'string' || !PIN_RE.test(rawPin.trim())) {
          return json({ error: 'An 8-digit numeric PIN (0-9 only) is required.' }, 400);
        }
        if (typeof rawUsername !== 'string' || !rawUsername.trim()) return json({ error: 'Username is required.' }, 400);
        const username = rawUsername.trim();
        if (username.length > MAX_NAME_LEN) return json({ error: `Username must be at most ${MAX_NAME_LEN} characters.` }, 400);
        const opts = cleanOptionalFields(body);
        if (opts.error) return json({ error: opts.error }, 400);

        const handles = {};
        for (const plat of PLATFORMS) {
          const rawH = body[plat] ?? '';
          if (typeof rawH !== 'string') return json({ error: `${PLATFORM_LABELS[plat]} handle must be a string.` }, 400);
          const h = rawH.trim();
          if (h && (h.length > MAX_HANDLE_LEN || !HANDLE_RE.test(h))) {
            return json({ error: `Invalid ${PLATFORM_LABELS[plat]} handle '${h}'.` }, 400);
          }
          handles[plat] = h;
        }
        if (!PLATFORMS.some((p) => handles[p])) return json({ error: 'Keep at least one platform handle linked.' }, 400);

        const db = await getDb();
        const peopleCol = db.collection('people');
        const check = await verifyAccountPin(peopleCol, rawUid.trim(), rawPin.trim());
        if (check.error) return check.error;
        const ex = check.existing;

        const changed = {};
        for (const plat of PLATFORMS) {
          const h = handles[plat];
          const cur = String(ex[plat] || '').trim();
          if (h.toLowerCase() === cur.toLowerCase()) continue;
          if (h) {
            const dup = await peopleCol.findOne({ [`${plat}_lc`]: h.toLowerCase(), id: { $ne: ex.id } }, { projection: { name: 1 } });
            if (dup) return json({ error: `${PLATFORM_LABELS[plat]} handle '${h}' is already registered under ID '${dup.name}'.` }, 409);
          }
          changed[plat] = h;
        }
        const toVerify = Object.keys(changed).filter((p) => changed[p]);
        if (toVerify.length > 0) {
          const invalid = [];
          const upstreamErr = [];
          for (const plat of toVerify) {
            const status = await verifyHandle(plat, changed[plat]);
            if (status === 'not_found') invalid.push(`${PLATFORM_LABELS[plat]}:${changed[plat]}`);
            else if (status === 'upstream_error') upstreamErr.push(`${PLATFORM_LABELS[plat]}:${changed[plat]}`);
          }
          if (upstreamErr.length) return json({ error: `Unable to verify handle right now: ${upstreamErr.join(', ')}` }, 503);
          if (invalid.length) return json({ error: `ID not found on platform: ${invalid.join(', ')}` }, 400);
        }

        const setFields = { username, college: opts.college, linkedin: opts.linkedin, bio: opts.bio };
        for (const plat of Object.keys(changed)) {
          setFields[plat] = changed[plat];
          setFields[`${plat}_lc`] = changed[plat].toLowerCase();
        }
        try {
          await peopleCol.updateOne({ id: ex.id }, { $set: setFields });
        } catch (err) {
          if (err && err.code === 11000) return json({ error: 'One of the platform handles is already registered.' }, 409);
          throw err;
        }
        const res = Object.keys(changed).length > 0 ? await syncAll(ex.id) : { synced: 0, errors: [] };
        return json({ id: ex.id, user_id: ex.name, action: 'updated', synced: res.synced, errors: [] }, 200);
      }

      if (path === '/api/register') {
        const parsed = await readJsonBody(req);
        if (parsed.error) return json({ error: parsed.error }, parsed.status);
        const body = parsed.data;

        const rawName = body.user_id ?? body.name ?? '';
        if (typeof rawName !== 'string') return json({ error: 'ID must be a string.' }, 400);
        const name = rawName.trim();
        if (!name) return json({ error: 'Unique ID and at least one platform handle are required.' }, 400);
        if (name.length > MAX_NAME_LEN) {
          return json({ error: `ID must be at most ${MAX_NAME_LEN} characters.` }, 400);
        }

        const rawUsername = body.username ?? '';
        if (typeof rawUsername !== 'string') return json({ error: 'Username must be a string.' }, 400);
        const username = rawUsername.trim() || name;
        if (username.length > MAX_NAME_LEN) {
          return json({ error: `Username must be at most ${MAX_NAME_LEN} characters.` }, 400);
        }

        const rawPin = body.pin ?? '';
        if (typeof rawPin !== 'string' || !PIN_RE.test(rawPin.trim())) {
          return json({ error: 'An 8-digit numeric PIN (0-9 only) is required.' }, 400);
        }
        const pin = rawPin.trim();

        if (Object.prototype.hasOwnProperty.call(body, 'pin_confirm')) {
          const rawConfirm = body.pin_confirm ?? '';
          if (typeof rawConfirm !== 'string' || rawConfirm.trim() !== pin) {
            return json({ error: 'PIN and Retype PIN do not match.' }, 400);
          }
        }

        const opts = cleanOptionalFields(body);
        if (opts.error) return json({ error: opts.error }, 400);
        const { college, linkedin, bio } = opts;

        const handles = {};
        for (const plat of PLATFORMS) {
          const rawH = body[plat] ?? '';
          if (typeof rawH !== 'string') {
            return json({ error: `${PLATFORM_LABELS[plat]} handle must be a string.` }, 400);
          }
          const h = rawH.trim();
          if (h && (h.length > MAX_HANDLE_LEN || !HANDLE_RE.test(h))) {
            return json(
              { error: `Invalid ${PLATFORM_LABELS[plat]} handle '${h}'. Use letters, digits, '.', '_', or '-' (max ${MAX_HANDLE_LEN}).` },
              400
            );
          }
          handles[plat] = h;
        }

        const db = await getDb();
        const peopleCol = db.collection('people');
        const nameLc = name.toLowerCase();
        const existing = await peopleCol.findOne({ name_lc: nameLc });

        if (!existing && !PLATFORMS.some((p) => handles[p])) {
          return json({ error: 'Display Name and at least one platform ID are required.' }, 400);
        }

        if (existing) {
          if (!PLATFORMS.some((p) => handles[p]) && !college) {
            return json({ error: 'Enter a new platform handle or College Name to update.' }, 400);
          }
          // Existing account: require valid 8-digit PIN and allow add-only platform links (+ optional college update).
          if (!existing.pin_hash) {
            return json(
              { error: `Username '${existing.name}' has no Edit PIN set yet. Contact the admin to set your PIN before linking more platforms.` },
              409
            );
          }
          const nowMs = Date.now();
          if (existing.pin_locked_until && existing.pin_locked_until > nowMs) {
            const retryAfter = Math.max(1, Math.ceil((existing.pin_locked_until - nowMs) / 1000));
            return json(
              { error: `Too many incorrect PIN attempts for '${existing.name}'. Try again in ${Math.ceil(retryAfter / 60)} min.` },
              429,
              { 'Retry-After': String(retryAfter) }
            );
          }
          if (!verifyPin(pin, existing.pin_hash)) {
            const fails = (Number(existing.pin_fails) || 0) + 1;
            const update = fails >= MAX_PIN_FAILS
              ? { $set: { pin_fails: 0, pin_locked_until: nowMs + PIN_LOCK_MS } }
              : { $set: { pin_fails: fails } };
            await peopleCol.updateOne({ id: existing.id }, update);
            return json({ error: `Incorrect 8-digit PIN for '${existing.name}'.` }, 403);
          }
          if (existing.pin_fails || existing.pin_locked_until) {
            await peopleCol.updateOne({ id: existing.id }, { $set: { pin_fails: 0, pin_locked_until: 0 } });
          }

          const toAdd = {};
          for (const plat of PLATFORMS) {
            const h = handles[plat];
            if (!h) continue;
            const cur = String(existing[plat] || '').trim();
            if (cur) {
              if (cur.toLowerCase() === h.toLowerCase()) continue;
              return json(
                { error: `${PLATFORM_LABELS[plat]} is already linked to '${cur}' on '${existing.name}'.` },
                409
              );
            }
            const dup = await peopleCol.findOne(
              { [`${plat}_lc`]: h.toLowerCase(), id: { $ne: existing.id } },
              { projection: { name: 1 } }
            );
            if (dup) {
              return json({ error: `${PLATFORM_LABELS[plat]} handle '${h}' is already registered under ${dup.name}.` }, 409);
            }
            toAdd[plat] = h;
          }

          const addKeys = Object.keys(toAdd);
          const collegeChanged = Boolean(college && college !== String(existing.college || ''));
          if (addKeys.length === 0 && !collegeChanged) {
            return json({ id: existing.id, action: 'unchanged', added: [], synced: 0, errors: [] }, 200);
          }

          if (addKeys.length > 0) {
            const invalid = [];
            const upstreamErr = [];
            for (const plat of addKeys) {
              const status = await verifyHandle(plat, toAdd[plat]);
              if (status === 'not_found') invalid.push(`${PLATFORM_LABELS[plat]}:${toAdd[plat]}`);
              else if (status === 'upstream_error') upstreamErr.push(`${PLATFORM_LABELS[plat]}:${toAdd[plat]}`);
            }
            if (upstreamErr.length > 0) {
              return json(
                { error: `Unable to verify handle right now (platform unavailable or rate-limited): ${upstreamErr.join(', ')}` },
                503
              );
            }
            if (invalid.length > 0) {
              return json({ error: `ID not found on platform: ${invalid.join(', ')}` }, 400);
            }
          }

          const setFields = {};
          for (const plat of addKeys) {
            setFields[plat] = toAdd[plat];
            setFields[`${plat}_lc`] = toAdd[plat].toLowerCase();
          }
          if (collegeChanged) setFields.college = college;
          try {
            await peopleCol.updateOne({ id: existing.id }, { $set: setFields });
          } catch (err) {
            if (err && err.code === 11000) {
              return json({ error: 'One of the platform handles is already registered.' }, 409);
            }
            throw err;
          }

          const addedLabels = addKeys.map((p) => PLATFORM_LABELS[p]);
          if (collegeChanged) addedLabels.push('College');
          const res = addKeys.length > 0 ? await syncAll(existing.id) : { synced: 0, errors: [] };
          return json(
            {
              id: existing.id,
              action: 'updated',
              added: addedLabels,
              synced: res.synced,
              errors: res.errors.map((e) => e.split(': ', 1)[0] + ': sync failed'),
            },
            200
          );
        }

        for (const plat of PLATFORMS) {
          const h = handles[plat];
          if (!h) continue;
          const dup = await peopleCol.findOne({ [`${plat}_lc`]: h.toLowerCase() }, { projection: { name: 1 } });
          if (dup) {
            return json({ error: `${PLATFORM_LABELS[plat]} handle '${h}' is already registered under ${dup.name}.` }, 409);
          }
        }

        const invalid = [];
        const upstreamErr = [];
        for (const plat of PLATFORMS) {
          const h = handles[plat];
          if (!h) continue;
          const status = await verifyHandle(plat, h);
          if (status === 'not_found') invalid.push(`${PLATFORM_LABELS[plat]}:${h}`);
          else if (status === 'upstream_error') upstreamErr.push(`${PLATFORM_LABELS[plat]}:${h}`);
        }
        if (upstreamErr.length > 0) {
          return json(
            { error: `Unable to verify handle right now (platform unavailable or rate-limited): ${upstreamErr.join(', ')}` },
            503
          );
        }
        if (invalid.length > 0) {
          return json({ error: `ID not found on platform: ${invalid.join(', ')}` }, 400);
        }

        const pid = await nextPersonId(db);
        const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 19);
        const doc = {
          id: pid,
          member_id: null,
          name,
          name_lc: nameLc,
          username,
          college,
          linkedin,
          bio,
          pin_hash: hashPin(pin),
          pin_fails: 0,
          pin_locked_until: 0,
          profile_json: {},
          created_at: nowStr,
        };
        for (const plat of PLATFORMS) {
          doc[plat] = handles[plat];
          doc[`${plat}_lc`] = handles[plat].toLowerCase();
        }
        try {
          await peopleCol.insertOne(doc);
        } catch (err) {
          if (err && err.code === 11000) {
            return json({ error: 'Display Name or one of the platform handles is already registered.' }, 409);
          }
          throw err;
        }

        const res = await syncAll(pid);
        return json(
          {
            id: pid,
            action: 'created',
            synced: res.synced,
            errors: res.errors.map((e) => e.split(': ', 1)[0] + ': sync failed'),
          },
          201
        );
      }

      if (path === '/api/sync') {
        const db = await getDb();
        const nowMs = Date.now();
        const cutoffMs = nowMs - SYNC_COOLDOWN_SEC * 1000;
        const gate = await db.collection('counters').findOneAndUpdate(
          {
            _id: 'sync_state',
            $or: [{ last_manual_sync_ms: { $exists: false } }, { last_manual_sync_ms: { $lte: cutoffMs } }],
          },
          { $set: { last_manual_sync_ms: nowMs } },
          { upsert: true, returnDocument: 'after' }
        ).catch(async (err) => {
          if (err && err.code === 11000) return null;
          throw err;
        });
        if (!gate) {
          const cur = await db.collection('counters').findOne({ _id: 'sync_state' });
          const retryAfter = Math.max(1, Math.ceil(((cur?.last_manual_sync_ms || nowMs) + SYNC_COOLDOWN_SEC * 1000 - nowMs) / 1000));
          return json({ error: `Sync was triggered recently. Retry in ${retryAfter}s.` }, 429, { 'Retry-After': String(retryAfter) });
        }
        return json(await syncAll(null, { maxUsers: 16, budgetMs: 22000 }), 200);
      }

      return json({ error: 'Not found.' }, 404);
    }

    return json({ error: 'Method not allowed.' }, 405);
  } catch (err) {
    console.error('[api]', req.method, path, err);
    return json({ error: 'Internal server error.' }, 500);
  }
}

export const config = {
  path: '/api/*',
};
