# Competitive Programming Weekly Leaderboard

Public Sunday-to-Sunday competitive programming tracker across **Codeforces**, **LeetCode**, **CodeChef**, **AtCoder**, and **HackerRank** with individual profiles, rating graphs, weekly top gainers, problems solved, first-contest debuts, and inactive tracking.

## Stack
- **Frontend:** React 19, TypeScript, Vite 6, Tailwind v4, Three.js (`frontend/`)
- **Serverless API (Netlify):** Node ESM Netlify Functions (`netlify/functions/api.mjs`, `netlify/functions/scheduled-sync.mjs`) backed by **MongoDB Atlas**
- **Local Python backend (optional):** `app.py` (SQLite)

## Environment Variables (Netlify & Local Seeding)
Copy `.env.example` or add these in **Netlify → Site configuration → Environment variables**:
- `MONGODB_URI` — MongoDB Atlas connection string (`mongodb+srv://...`)
- `MONGODB_DB` — Database name (optional, defaults to `cp_tracker`)

## Seed MongoDB from local SQLite
```bash
npm install
MONGODB_URI="mongodb+srv://..." npm run seed:mongo
```
This idempotently migrates all `people` and `contest_history` rows from local `cp_tracker.db` (gitignored) into MongoDB and updates the auto-increment counter.

## Deploy on Netlify
1. Log in to Netlify using your **`qtt7715`** account.
2. **Add new site → Import an existing project → GitHub** → select `lakshaydabasdabas-dot/cp-tracker`.
3. Netlify reads `netlify.toml` automatically (build command, `frontend/dist`, and `netlify/functions`).
4. Set `MONGODB_URI` (and optionally `MONGODB_DB`) in Site Environment Variables and trigger a deploy.
5. In MongoDB Atlas **Network Access**, allow `0.0.0.0/0` so Netlify Functions can connect.

## Local Development (SQLite mode)
```bash
npm --prefix frontend install && npm --prefix frontend run build
python3 app.py 8765
```
