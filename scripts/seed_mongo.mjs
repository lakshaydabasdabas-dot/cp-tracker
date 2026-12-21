#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { getDb, PLATFORMS } from '../netlify/functions/_lib/db.mjs';

const dbPath = resolve(process.argv[2] || 'cp_tracker.db');
if (!existsSync(dbPath)) {
  console.error(`SQLite database not found: ${dbPath}`);
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is required. Example: MONGODB_URI="mongodb+srv://..." npm run seed:mongo');
  process.exit(1);
}

const py = `
import json, sqlite3, sys
con = sqlite3.connect(sys.argv[1])
con.row_factory = sqlite3.Row
people = [dict(r) for r in con.execute("SELECT * FROM people ORDER BY id ASC")]
history = [dict(r) for r in con.execute("SELECT * FROM contest_history ORDER BY id ASC")]
print(json.dumps({"people": people, "history": history}))
`;
const dump = JSON.parse(
  execFileSync('python3', ['-c', py, dbPath], { encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
);

const db = await getDb();
const peopleCol = db.collection('people');
const historyCol = db.collection('contest_history');

let maxId = 0;
for (const p of dump.people) {
  if (p.id > maxId) maxId = p.id;
  let profileJson = {};
  try {
    const parsed = JSON.parse(p.profile_json || '{}');
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) profileJson = parsed;
  } catch {
    profileJson = {};
  }
  const doc = {
    id: p.id,
    member_id: p.member_id ?? null,
    name: p.name,
    name_lc: String(p.name || '').trim().toLowerCase(),
    profile_json: profileJson,
    created_at: p.created_at || new Date().toISOString().replace('T', ' ').slice(0, 19),
  };
  for (const plat of PLATFORMS) {
    const val = String(p[plat] || '').trim();
    doc[plat] = val;
    doc[`${plat}_lc`] = val.toLowerCase();
  }
  await peopleCol.updateOne({ id: p.id }, { $set: doc }, { upsert: true });
}

if (dump.history.length > 0) {
  const ops = dump.history.map((h) => ({
    updateOne: {
      filter: {
        person_id: h.person_id,
        platform: h.platform,
        contest_name: h.contest_name,
        contest_ts: h.contest_ts,
      },
      update: {
        $set: {
          person_id: h.person_id,
          platform: h.platform,
          handle: h.handle,
          contest_name: h.contest_name,
          contest_ts: h.contest_ts,
          contest_index: h.contest_index,
          old_rating: h.old_rating,
          new_rating: h.new_rating,
          rating_delta: h.rating_delta,
          problems_solved: h.problems_solved,
          rank: h.rank,
          updated_at: h.updated_at || new Date().toISOString().replace('T', ' ').slice(0, 19),
        },
      },
      upsert: true,
    },
  }));
  await historyCol.bulkWrite(ops, { ordered: false });
}

const cur = await db.collection('counters').findOne({ _id: 'people_id' });
if (!cur || (cur.seq || 0) < maxId) {
  await db.collection('counters').updateOne({ _id: 'people_id' }, { $set: { seq: maxId } }, { upsert: true });
}

console.log(`Seeded ${dump.people.length} people and ${dump.history.length} contest_history rows into MongoDB (max id=${maxId}).`);
process.exit(0);
