import { MongoClient } from 'mongodb';

export const PLATFORMS = ['codeforces', 'leetcode', 'codechef', 'atcoder', 'hackerrank'];

function getClientPromise() {
  const uri = (process.env.MONGODB_URI || '').trim();
  if (!uri) {
    throw new Error('MONGODB_URI environment variable is not configured.');
  }
  if (!globalThis.__cpTrackerMongoPromise) {
    const client = new MongoClient(uri, {
      maxPoolSize: 3,
      serverSelectionTimeoutMS: 8000,
    });
    globalThis.__cpTrackerMongoPromise = client.connect().catch((err) => {
      globalThis.__cpTrackerMongoPromise = null;
      throw err;
    });
  }
  return globalThis.__cpTrackerMongoPromise;
}

export async function ensureIndexes(db) {
  const people = db.collection('people');
  const history = db.collection('contest_history');
  const solvedStats = db.collection('solved_stats');

  await Promise.all([
    people.createIndex({ id: 1 }, { unique: true, name: 'idx_people_id' }),
    people.createIndex({ name_lc: 1 }, { unique: true, name: 'idx_people_name_lc' }),
    ...PLATFORMS.map((p) =>
      people.createIndex(
        { [`${p}_lc`]: 1 },
        {
          unique: true,
          name: `idx_people_${p}_lc`,
          partialFilterExpression: { [`${p}_lc`]: { $gt: '' } },
        }
      )
    ),
    history.createIndex(
      { person_id: 1, platform: 1, contest_name: 1, contest_ts: 1 },
      { unique: true, name: 'idx_history_unique' }
    ),
    history.createIndex({ contest_ts: -1 }, { name: 'idx_history_ts' }),
    history.createIndex({ person_id: 1, contest_ts: -1 }, { name: 'idx_history_person_ts' }),
    solvedStats.createIndex(
      { person_id: 1, platform: 1 },
      { unique: true, name: 'idx_solved_person_platform' }
    ),
    solvedStats.createIndex({ week_start_ts: -1 }, { name: 'idx_solved_week_ts' }),
  ]);
}

export async function getDb() {
  const client = await getClientPromise();
  const dbName = (process.env.MONGODB_DB || 'cp_tracker').trim() || 'cp_tracker';
  const db = client.db(dbName);
  if (!globalThis.__cpTrackerIndexesReady) {
    globalThis.__cpTrackerIndexesReady = ensureIndexes(db).catch((err) => {
      globalThis.__cpTrackerIndexesReady = null;
      throw err;
    });
  }
  await globalThis.__cpTrackerIndexesReady;
  return db;
}

export async function nextPersonId(db) {
  const doc = await db.collection('counters').findOneAndUpdate(
    { _id: 'people_id' },
    { $inc: { seq: 1 } },
    { upsert: true, returnDocument: 'after' }
  );
  return doc.seq;
}
