import type { DashboardData, Person } from '../types';

export type PlatKey = 'codeforces' | 'leetcode' | 'codechef' | 'atcoder' | 'hackerrank';

export const PLAT_KEYS: PlatKey[] = ['codeforces', 'leetcode', 'codechef', 'atcoder', 'hackerrank'];
export const PLAT_LABELS: Record<PlatKey, string> = {
  codeforces: 'Codeforces',
  leetcode: 'LeetCode',
  codechef: 'CodeChef',
  atcoder: 'AtCoder',
  hackerrank: 'HackerRank',
};

export function formatSigned(n: number): string {
  const clean = Object.is(n, -0) ? 0 : n;
  return `${clean >= 0 ? '+' : ''}${clean}`;
}

export function formatPlatform(k: string): string {
  return PLAT_LABELS[k as PlatKey] || k;
}

export interface GlobalCoderStat {
  id: number;
  name: string;
  handles: string[];
  contestsPlayed: number;
  platformsActive: number;
  totalSolves: number;
  netDelta: number;
  peakRating: number;
  peakPlatform: string;
  debutCount: number;
  weeksMia: number;
}

export interface ContestGroupStat {
  contestName: string;
  platform: string;
  participants: number;
  avgDelta: number;
  winnerName: string;
  winnerDelta: number;
  topSolvesName: string | null;
  topSolvesCount: number | null;
}

export interface PlatSummary {
  key: PlatKey;
  label: string;
  linked: number;
  active: number;
  mia: number;
  avgRating: number | null;
  avgDelta: number | null;
  totalSolves: number;
  solvesSupported: boolean;
  contestCount: number;
  topGainName: string;
  topGainDelta: number;
  topSolveName: string;
  topSolveCount: number;
  debutCount: number;
}

export function deriveAnalytics(data: DashboardData | null) {
  const people: Person[] = data?.people ?? [];
  const contests = data?.week_contests ?? [];
  const miaMap = new Map((data?.wall_of_shame ?? []).map((r) => [r.id, r.weeks_mia]));

  // 1. Per-coder global aggregates across ALL 5 platforms (keyed by id)
  const coderMap = new Map<number, GlobalCoderStat>();
  const nameToId = new Map<string, number>();
  const handleToId = new Map<string, number>();
  for (const p of people) {
    const handles = PLAT_KEYS.filter((k) => (p[k] || '').trim()).map((k) => `${PLAT_LABELS[k]}: ${p[k]}`);
    coderMap.set(p.id, {
      id: p.id,
      name: p.name,
      handles,
      contestsPlayed: 0,
      platformsActive: 0,
      totalSolves: 0,
      netDelta: 0,
      peakRating: 0,
      peakPlatform: '',
      debutCount: 0,
      weeksMia: miaMap.get(p.id) ?? 0,
    });
    const normName = (p.name || '').trim().toLowerCase();
    if (normName) nameToId.set(normName, p.id);
    for (const k of PLAT_KEYS) {
      const h = (p[k] || '').trim().toLowerCase();
      if (h) handleToId.set(`${k}::${h}`, p.id);
    }
  }

  const platsPerCoder = new Map<number, Set<string>>();
  for (const c of contests) {
    const handleLower = (c.handle || '').trim().toLowerCase();
    const id =
      (c.person_id != null && coderMap.has(c.person_id) ? c.person_id : undefined) ??
      nameToId.get((c.name || '').trim().toLowerCase()) ??
      handleToId.get(`${c.platform}::${handleLower}`);
    const st = id != null ? coderMap.get(id) : undefined;
    if (!st) continue;
    st.contestsPlayed += 1;
    st.netDelta += Number(c.rating_delta ?? 0);
    if (c.contest_index === 1) st.debutCount += 1;
    if (c.problems_solved != null) st.totalSolves += c.problems_solved;
    if (c.new_rating != null && c.new_rating > st.peakRating) {
      st.peakRating = Math.round(c.new_rating);
      st.peakPlatform = c.platform;
    }
    if (!platsPerCoder.has(st.id)) platsPerCoder.set(st.id, new Set());
    platsPerCoder.get(st.id)!.add(c.platform);
  }
  coderMap.forEach((st) => {
    const rounded = Number(st.netDelta.toFixed(1));
    st.netDelta = Object.is(rounded, -0) ? 0 : rounded;
  });
  platsPerCoder.forEach((set, id) => {
    const st = coderMap.get(id);
    if (st) st.platformsActive = set.size;
  });

  const allCoders = Array.from(coderMap.values());
  const activeCoders = allCoders.filter((c) => c.contestsPlayed > 0);
  const globalLeaders = [...activeCoders].sort(
    (a, b) => b.netDelta - a.netDelta || b.totalSolves - a.totalSolves || a.name.localeCompare(b.name)
  );
  const mostSolvedGlobal = [...activeCoders]
    .filter((c) => c.totalSolves > 0)
    .sort((a, b) => b.totalSolves - a.totalSolves || b.netDelta - a.netDelta || a.name.localeCompare(b.name));
  const consistencyLeaders = [...activeCoders].sort(
    (a, b) => b.platformsActive - a.platformsActive || b.contestsPlayed - a.contestsPlayed || a.name.localeCompare(b.name)
  );
  const peakRatings = [...activeCoders].sort(
    (a, b) => b.peakRating - a.peakRating || b.netDelta - a.netDelta || a.name.localeCompare(b.name)
  );

  // 2. All rookie 1st-contest debuts (entries with rating_delta ranked first, null delta last)
  const allDebuts = contests
    .filter((c) => c.contest_index === 1)
    .sort((a, b) => {
      const aHasDelta = a.rating_delta != null;
      const bHasDelta = b.rating_delta != null;
      if (aHasDelta !== bHasDelta) return aHasDelta ? -1 : 1;
      if (aHasDelta && bHasDelta) {
        const diff = Number(b.rating_delta) - Number(a.rating_delta);
        if (diff !== 0) return diff;
      }
      const rDiff = Number(b.new_rating ?? 0) - Number(a.new_rating ?? 0);
      return rDiff !== 0 ? rDiff : (a.name || '').localeCompare(b.name || '');
    });

  // 3. Contest-by-contest summary cards
  const cMap = new Map<string, ContestGroupStat & { sumDelta: number }>();
  for (const c of contests) {
    const k = `${c.platform}::${c.contest_name}`;
    let g = cMap.get(k);
    if (!g) {
      g = {
        contestName: c.contest_name,
        platform: c.platform,
        participants: 0,
        avgDelta: 0,
        sumDelta: 0,
        winnerName: c.name,
        winnerDelta: c.rating_delta ?? -Infinity,
        topSolvesName: null,
        topSolvesCount: null,
      };
      cMap.set(k, g);
    }
    g.participants += 1;
    g.sumDelta += c.rating_delta ?? 0;
    if (c.rating_delta != null && c.rating_delta > g.winnerDelta) {
      g.winnerDelta = c.rating_delta;
      g.winnerName = c.name;
    }
    if (c.problems_solved != null && (g.topSolvesCount == null || c.problems_solved > g.topSolvesCount)) {
      g.topSolvesCount = c.problems_solved;
      g.topSolvesName = c.name;
    }
  }
  const contestGroups: ContestGroupStat[] = Array.from(cMap.values()).map((g) => ({
    ...g,
    winnerDelta: g.winnerDelta === -Infinity ? 0 : g.winnerDelta,
    avgDelta: Number((g.sumDelta / Math.max(1, g.participants)).toFixed(1)),
  }));

  // 4. Separate per-platform summary metrics
  const platformSummaries: PlatSummary[] = PLAT_KEYS.map((key) => {
    const linked = people.filter((p) => (p[key] || '').trim().length > 0);
    const pContests = contests.filter((c) => c.platform === key);
    const activeSet = new Set(pContests.map((c) => (c.handle || '').toLowerCase()).filter(Boolean));
    const active = linked.filter((p) => activeSet.has((p[key] || '').trim().toLowerCase())).length;
    const rated = pContests.filter((c) => c.new_rating != null);
    const avgRating = rated.length ? Math.round(rated.reduce((a, b) => a + Number(b.new_rating || 0), 0) / rated.length) : null;
    const deltas = pContests.filter((c) => c.rating_delta != null);
    const avgDelta = deltas.length ? Number((deltas.reduce((a, b) => a + Number(b.rating_delta || 0), 0) / deltas.length).toFixed(1)) : null;
    const totalSolves = pContests.reduce((a, b) => a + Number(b.problems_solved || 0), 0);
    const pdata = data?.platforms?.[key];
    return {
      key,
      label: PLAT_LABELS[key],
      linked: linked.length,
      active,
      mia: Math.max(0, linked.length - active),
      avgRating,
      avgDelta,
      totalSolves,
      solvesSupported: key === 'codeforces' || key === 'leetcode',
      contestCount: pContests.length,
      topGainName: pdata?.max_gain?.[0]?.name ?? '—',
      topGainDelta: pdata?.max_gain?.[0]?.net_delta ?? 0,
      topSolveName: pdata?.most_correct?.[0]?.name ?? '—',
      topSolveCount: pdata?.most_correct?.[0]?.total_solved ?? 0,
      debutCount: pdata?.first_contest?.length ?? 0,
    };
  });

  const inactiveCoders = data?.wall_of_shame ?? [];

  return {
    allCoders,
    activeCoders,
    globalLeaders,
    mostSolvedGlobal,
    consistencyLeaders,
    peakRatings,
    allDebuts,
    contestGroups,
    platformSummaries,
    inactiveCoders,
  };
}
