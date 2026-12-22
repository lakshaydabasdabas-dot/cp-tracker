import { useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Home, Search, User } from 'lucide-react';
import { InteractionModeContext } from '../lib/interaction/modeContext';
import { deriveAnalytics, formatPlatform, formatSigned } from '../lib/analytics';
import { LazyViewportMount } from './LazyViewportMount';
import { PlatformSection } from './PlatformSection';
import { OrbitalFanCarousel } from './OrbitalFanCarousel';
import { SpatialFluxButton } from './SpatialFluxButton';
import type { DashboardData } from '../types';

import { COMP_012_InteractiveStorytelling } from '../lab/COMP-012-InteractiveStorytelling';
import { COMP_030_Spatial3DNav } from '../lab/COMP-030-Spatial3DNav';
import { COMP_037_MonoDisplace } from '../lab/COMP-037-MonoDisplace';
import { COMP_076_AsymmetricCompositions } from '../lab/COMP-076-AsymmetricCompositions';
import { COMP_095_GenerativeProcedural, type COMP095Stratum } from '../lab/COMP-095-GenerativeProcedural';
import { COMP121_SwissInternationalDataViz, type SwissBand121 } from '../lab/COMP-121-SwissInternationalDataViz';
import COMP222ExperimentalNavHero from '../lab/COMP-222-ExperimentalNavigationHero';
import COMP234Spatial3DNavigation from '../lab/COMP-234-Spatial3DNavigation-God';
import COMP251TextStory from '../lab/COMP-251-InteractiveStorytelling-God';
import GenerativeProceduralGallery283 from '../lab/COMP-283-GenerativeProcedural';
import GodLevelProbe307 from '../lab/COMP-307-GodLevelProbe';
import COMP362OrbitalNav, { type OrbitalItem362 } from '../lab/COMP-362-Experimental-Navigation';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const firstWord = (s: string) => s.trim().split(/\s+/)[0] || s;

/** 17 distinct chapters following the Hero (18 homepage sections total). */
export function AwwwardsShowcase({
  data,
  onOpenRegister,
  onSelectPerson,
}: {
  data: DashboardData | null;
  onOpenRegister: () => void;
  onSelectPerson: (name: string) => void;
}) {
  const [miaQuery, setMiaQuery] = useState('');
  const [miaExpanded, setMiaExpanded] = useState(false);
  const [allUsersQuery, setAllUsersQuery] = useState('');
  const [allUsersExpanded, setAllUsersExpanded] = useState(false);

  const a = useMemo(() => deriveAnalytics(data), [data]);
  const topGlobal = a.globalLeaders[0];
  const topSolver = a.mostSolvedGlobal[0];

  const activeRate = a.allCoders.length ? Math.round((a.activeCoders.length / a.allCoders.length) * 100) : 0;

  const publicBands121: SwissBand121[] = useMemo(() => {
    const entries = Object.entries(data?.platforms ?? {});
    if (!entries.length) {
      return [
        { id: 'pub-1', code: '01', label: 'CODEFORCES', series: { throughput: 0, latency: 0, harmonic: 0 }, unit: 'contest solves', delta: '0 contests' },
        { id: 'pub-2', code: '02', label: 'LEETCODE', series: { throughput: 0, latency: 0, harmonic: 0 }, unit: 'contest solves', delta: '0 contests' },
        { id: 'pub-3', code: '03', label: 'CODECHEF', series: { throughput: 0, latency: 0, harmonic: 0 }, unit: 'contest solves', delta: '0 contests' },
        { id: 'pub-4', code: '04', label: 'ATCODER', series: { throughput: 0, latency: 0, harmonic: 0 }, unit: 'contest solves', delta: '0 contests' },
        { id: 'pub-5', code: '05', label: 'HACKERRANK', series: { throughput: 0, latency: 0, harmonic: 0 }, unit: 'contest solves', delta: '0 contests' },
      ];
    }
    return entries.map(([key, p], idx) => {
      const topSolves = p.most_correct[0]?.total_solved ?? 0;
      const topDelta = p.max_gain[0]?.net_delta ?? 0;
      return {
        id: `pub-${key}`,
        code: String(idx + 1).padStart(2, '0'),
        label: p.label.toUpperCase(),
        series: {
          throughput: topSolves,
          latency: p.contest_count,
          harmonic: Math.abs(Math.round(topDelta)),
        },
        unit: 'contest solves',
        delta: `${formatSigned(Math.round(topDelta))} points`,
      };
    });
  }, [data]);

  // 01: Global Weekly Highlights
  const topGlobalFirst = topGlobal ? firstWord(topGlobal.name) : '';
  const topSolverFirst = topSolver ? firstWord(topSolver.name) : '';
  const debutUserCount = useMemo(
    () => new Set(a.allDebuts.map((d) => d.name)).size,
    [a.allDebuts]
  );
  const storyWords = useMemo(
    () => [
      topGlobal ? topGlobalFirst.toUpperCase() : 'WEEKLY',
      topGlobal ? formatSigned(topGlobal.netDelta) : 'LIVE',
      topSolver ? `${topSolver.totalSolves} CONTEST SOLVES` : 'CONTEST SOLVES',
      `${a.allDebuts.length} DEBUTS`,
      `${a.contestGroups.length} CONTESTS`,
      `${a.activeCoders.length} ACTIVE`,
      `${a.inactiveCoders.length} INACTIVE`,
      `${activeRate}% ACTIVE`,
      'LIVE',
    ],
    [topGlobal, topGlobalFirst, topSolver, a.allDebuts.length, a.contestGroups.length, a.activeCoders.length, a.inactiveCoders.length, activeRate]
  );
  const storyLabels = useMemo(
    () => [
      topGlobal ? 'Top rating gain this week' : 'Weekly overview',
      topGlobal ? `${topGlobalFirst}'s total rating gain` : 'Rating gain',
      topSolver ? `Most contest problems solved by one user (${topSolverFirst})` : 'Most contest solves',
      debutUserCount ? `First-ever contests (${debutUserCount} ${debutUserCount === 1 ? 'user' : 'users'})` : 'First-ever contests this week',
      'Separate contests held this week',
      'Users who competed this week',
      'Users with no contest this week',
      `${a.activeCoders.length} of ${a.allCoders.length} users competed`,
      'Auto-updates every 5 minutes',
    ],
    [topGlobal, topGlobalFirst, topSolver, topSolverFirst, debutUserCount, a.activeCoders.length, a.allCoders.length]
  );

  // 02: Top 5 Weekly Rating Gainers
  const monoLines = useMemo(
    () =>
      topGlobal
        ? [`${firstWord(topGlobal.name).toUpperCase()} ${formatSigned(topGlobal.netDelta)}`, 'WEEK #1']
        : ['GLOBAL', 'LEADER'],
    [topGlobal]
  );
  const climberRunners = useMemo(
    () =>
      a.globalLeaders.slice(0, 5).map((c) => ({
        name: c.name,
        label: `${c.name} (${formatSigned(c.netDelta)})`,
        onClick: () => onSelectPerson(c.name),
      })),
    [a.globalLeaders, onSelectPerson]
  );

  // 03: Top 4 Global Problem Solvers
  const solverItems222 = useMemo(() => {
    const colors = ['#fbbf24', '#38bdf8', '#fb7185', '#34d399'];
    return a.mostSolvedGlobal.slice(0, 4).map((c, idx) => ({
      id: `solve-${c.id}`,
      label: firstWord(c.name).toUpperCase(),
      hint: `${plural(c.totalSolves, 'contest problem')} solved across ${plural(c.contestsPlayed, 'contest')} this week`,
      color: colors[idx % colors.length],
    }));
  }, [a.mostSolvedGlobal]);

  // 04: Top 5 Highest Rated Active Players
  const highestRated234 = useMemo(
    () =>
      a.peakRatings.slice(0, 5).map((c, i) => ({
        id: `peak-rank-${c.id}`,
        label: c.name,
        desc: `${c.peakPlatform ? `${formatPlatform(c.peakPlatform)} · ` : ''}${c.platformsActive} of 5 platforms · ${plural(c.totalSolves, 'contest problem')} solved`,
        depth: i % 3,
        coords: `Rating ${c.peakRating}`,
      })),
    [a.peakRatings]
  );

  // 06: First Contest Debuts
  const debutChapters = useMemo(() => {
    const list = a.allDebuts.slice(0, 6);
    if (!list.length) {
      return [{ id: 'none', num: '01', title: 'No Debuts Yet', motif: 'Watching all 5 platforms', body: 'When any registered user completes their very first rated contest this week, they appear here sorted by highest rating gain.', badge: '—' }];
    }
    return list.map((d, i) => {
      const hasDelta = d.rating_delta != null;
      const toRating = d.new_rating != null ? Math.round(d.new_rating) : '—';
      const gainStr = hasDelta ? `${formatSigned(Number(d.rating_delta))} points` : `Initial rating ${toRating}`;
      const ratingNote =
        d.old_rating != null ? `${Math.round(d.old_rating)} → ${toRating}` : `Debut rating ${toRating}`;
      return {
        id: `${d.handle}-${d.platform}-${i}`,
        num: String(i + 1).padStart(2, '0'),
        title: d.name,
        motif: hasDelta ? `${formatPlatform(d.platform)} · ${gainStr} gained` : `${formatPlatform(d.platform)} · ${gainStr}`,
        body: `${
          hasDelta ? `Gained ${gainStr} on their` : `Completed their`
        } first-ever rated ${formatPlatform(d.platform)} contest (${ratingNote}): ${d.contest_name} (@${d.handle})${d.problems_solved != null ? ` with ${plural(d.problems_solved, 'contest problem')} solved` : ''}.`,
        badge: hasDelta ? formatSigned(Number(d.rating_delta)) : String(toRating),
      };
    });
  }, [a.allDebuts]);

  // 12: Platform Participation Ratio
  const navLinks30 = useMemo(
    () =>
      a.platformSummaries.map((p) => ({
        label: p.label,
        desc: `${p.active} of ${p.linked} active · ${p.mia} inactive · Average ${p.avgRating ?? '—'}`,
        href: `#sec-platform-${p.key}`,
      })),
    [a.platformSummaries]
  );
  const jumpToPlatform = (href?: string) => {
    const id = (href || '#sec-platform-codeforces').replace('#', '');
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  // 05: Top 5 Most Active Users
  const consistencyStrata95: COMP095Stratum[] = useMemo(() => {
    const presets: Array<'canopy' | 'spore' | 'tide'> = ['canopy', 'spore', 'tide', 'canopy', 'spore'];
    return a.consistencyLeaders.slice(0, 5).map((c, idx) => ({
      id: String(idx + 1).padStart(2, '0'),
      title: `${c.name} (${c.platformsActive} of 5)`,
      preset: presets[idx % presets.length],
      detail: `${plural(c.contestsPlayed, 'rated contest')} · ${plural(c.totalSolves, 'contest problem')} solved · Net change ${formatSigned(c.netDelta)} points.`,
    }));
  }, [a.consistencyLeaders]);

  // COMP-283 — Inactive Users Cards (number of weeks absent badge, no mini UI image)
  const miaCards283 = useMemo(() => {
    if (!a.inactiveCoders.length) {
      return [{ id: 'clean', label: 'EVERYONE ACTIVE', noise: 0.4, complexity: 2, src: '', badge: '0', badgeSub: 'WEEKS' }];
    }
    return a.inactiveCoders.slice(0, 6).map((r) => ({
      id: `inactive-${r.id}`,
      label: r.name,
      noise: Math.min(0.95, 0.4 + r.weeks_mia * 0.1),
      complexity: Math.min(8, 2 + r.weeks_mia),
      src: '',
      badge: String(r.weeks_mia),
      badgeSub: r.weeks_mia === 1 ? 'WEEK' : 'WEEKS',
    }));
  }, [a.inactiveCoders]);

  // COMP-362 — Rating Tier Distribution (real user counts + clickable user list per tier)
  const tierItems362: OrbitalItem362[] = useMemo(() => {
    const icons = [Home, Search, User, ArrowRight, ArrowLeft];
    const masterUsers = a.activeCoders.filter((c) => c.peakRating >= 2000).sort((x, y) => y.peakRating - x.peakRating);
    const expertUsers = a.activeCoders.filter((c) => c.peakRating >= 1600 && c.peakRating < 2000).sort((x, y) => y.peakRating - x.peakRating);
    const specUsers = a.activeCoders.filter((c) => c.peakRating >= 1200 && c.peakRating < 1600).sort((x, y) => y.peakRating - x.peakRating);
    const pupilUsers = a.activeCoders.filter((c) => c.peakRating < 1200).sort((x, y) => y.peakRating - x.peakRating);
    const tiers = [
      { id: 'tier-master', label: 'Master', list: masterUsers, desc: 'Active users rated 2000 or higher' },
      { id: 'tier-expert', label: 'Expert', list: expertUsers, desc: 'Active users rated 1600 to 1999' },
      { id: 'tier-specialist', label: 'Specialist', list: specUsers, desc: 'Active users rated 1200 to 1599' },
      { id: 'tier-pupil', label: 'Pupil', list: pupilUsers, desc: 'Active users rated below 1200' },
      { id: 'tier-inactive', label: 'Inactive', list: [], desc: 'Registered users with no contest this week' },
    ];
    return tiers.map((t, idx) => {
      const users =
        t.id === 'tier-inactive'
          ? a.inactiveCoders.map((r) => ({ name: r.name, meta: `${plural(r.weeks_mia, 'week')} absent` }))
          : t.list.map((c) => ({ name: c.name, meta: c.peakPlatform ? `${c.peakRating} · ${formatPlatform(c.peakPlatform)}` : String(c.peakRating) }));
      return {
        id: t.id,
        code: `0${idx + 1}`,
        label: t.label,
        hint: `${plural(users.length, 'user')} · ${t.desc}`,
        route: '#sec-roster-arc',
        badge: String(users.length),
        users,
        icon: icons[idx % icons.length],
      };
    }) as OrbitalItem362[];
  }, [a.activeCoders, a.inactiveCoders]);

  const filteredMia = miaQuery.trim()
    ? a.inactiveCoders.filter(
        (r) =>
          r.name.toLowerCase().includes(miaQuery.toLowerCase()) ||
          r.handles.toLowerCase().includes(miaQuery.toLowerCase())
      )
    : a.inactiveCoders;
  const visibleMia = miaExpanded ? filteredMia : filteredMia.slice(0, 8);
  const filteredAllUsers = allUsersQuery.trim()
    ? a.allCoders.filter(
        (c) =>
          c.name.toLowerCase().includes(allUsersQuery.toLowerCase()) ||
          c.handles.some((h) => h.toLowerCase().includes(allUsersQuery.toLowerCase()))
      )
    : a.allCoders;
  const visibleAllUsers = allUsersExpanded ? filteredAllUsers : filteredAllUsers.slice(0, 12);

  return (
    <div className="w-full">
      {/* 01: Global Weekly Leader Story */}
      <div id="sec-story">
      <LazyViewportMount minHeight={520} reserveClassName="min-h-[880px] lg:min-h-screen" bg="#06070A" label="LOADING WEEKLY LEADER">
        <COMP251TextStory
          story={storyWords}
          labels={storyLabels}
          onWordClick={(idx) => {
            if (idx <= 1 && topGlobal) onSelectPerson(topGlobal.name);
            else if (idx === 2 && topSolver) onSelectPerson(topSolver.name);
          }}
        />
      </LazyViewportMount>
      </div>

      {/* 02: Top 5 Weekly Rating Gainers */}
      <div id="sec-climbers">
      <LazyViewportMount minHeight={520} reserveHeight="100vh" bg="#06070A" label="LOADING TOP 5 CLIMBERS">
        <InteractionModeContext.Provider value="cursor">
          <COMP_037_MonoDisplace
            lines={monoLines}
            winnerName={topGlobal?.name}
            onOpenWinner={topGlobal ? () => onSelectPerson(topGlobal.name) : undefined}
            runners={climberRunners}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 03: Most Problems Solved Across All Platforms */}
      <div id="sec-solvers">
      <LazyViewportMount minHeight={600} reserveHeight="260vh" bg="#06070E" label="LOADING TOP SOLVERS">
        <InteractionModeContext.Provider value="scroll">
          <COMP222ExperimentalNavHero
            items={solverItems222}
            onSelectItem={(idx) => {
              const chosen = a.mostSolvedGlobal[idx];
              if (chosen) onSelectPerson(chosen.name);
            }}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 03B: Top 10 Weekly Questions Solved Across All 5 Platforms */}
      <div id="sec-questions">
      <LazyViewportMount minHeight={640} reserveClassName="min-h-[860px] lg:min-h-[300vh]" bg="#EAE8E3" label="LOADING TOP 10 QUESTIONS">
        <InteractionModeContext.Provider value="scroll">
          <COMP_076_AsymmetricCompositions
            items={data?.top_questions_weekly}
            onSelectUser={onSelectPerson}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 04: Top 5 Highest Rated Active Players */}
      <div id="sec-highest">
      <LazyViewportMount minHeight={620} reserveClassName="min-h-[880px] lg:min-h-[260vh]" bg="#060812" label="LOADING HIGHEST RATED">
        <InteractionModeContext.Provider value="scroll">
          <COMP234Spatial3DNavigation
            items={highestRated234}
            onItemSelect={(item) => {
              const chosen = a.peakRatings.find((c) => `peak-rank-${c.id}` === item.id);
              if (chosen) onSelectPerson(chosen.name);
            }}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 05: Top 5 Most Active Users */}
      <div id="sec-active">
      <LazyViewportMount minHeight={640} reserveHeight="260vh" bg="#0B1712" label="LOADING TOP 5 MOST ACTIVE">
        <InteractionModeContext.Provider value="cursor">
          <COMP_095_GenerativeProcedural
            strata={consistencyStrata95}
            onSelectStratum={(idx) => {
              const chosen = a.consistencyLeaders[idx];
              if (chosen) onSelectPerson(chosen.name);
            }}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 06: First Contest Debuts (sorted by highest rating gain) */}
      <div id="sec-debuts">
      <LazyViewportMount minHeight={640} reserveHeight="280vh" bg="#0B1712" label="LOADING DEBUTS">
        <InteractionModeContext.Provider value="scroll">
          <COMP_012_InteractiveStorytelling
            heading="FIRST CONTEST DEBUTS"
            subheading={`Sorted by highest rating gain across ${plural(a.allDebuts.length, 'first-ever rated contest')} this week (showing top ${Math.min(6, a.allDebuts.length)}).`}
            ctaLabel="Next debut"
            chapters={debutChapters}
            onSelectChapter={(idx) => {
              const chosen = a.allDebuts[idx];
              if (chosen) onSelectPerson(chosen.name);
            }}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 07–11: 5 Separate Full-Screen Platform Components */}
      {a.platformSummaries.map((summary, idx) => (
        <PlatformSection
          key={summary.key}
          index={idx}
          total={a.platformSummaries.length}
          summary={summary}
          platformData={data?.platforms?.[summary.key]}
          onSelectPerson={onSelectPerson}
        />
      ))}

      {/* 12: COMP-030 — Platform Participation Ratio */}
      <div id="sec-participation">
      <LazyViewportMount minHeight={640} reserveHeight="260vh" bg="#FFFDF7" label="LOADING PARTICIPATION DECK">
        <InteractionModeContext.Provider value="scroll">
          <COMP_030_Spatial3DNav navLinks={navLinks30} onLinkClick={jumpToPlatform} />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 13: Registered Users Roster (capped at top 12 + jump to searchable directory) */}
      <OrbitalFanCarousel data={data} onSelectPerson={onSelectPerson} />

      {/* 14: Public Leaderboard Overview + Searchable All Registered Users */}
      <LazyViewportMount minHeight={620} reserveClassName="min-h-[1380px] sm:min-h-[1310px] lg:min-h-screen" bg="#F5F3EE" label="LOADING USERS OVERVIEW">
        <COMP121_SwissInternationalDataViz
          id="sec-all-users"
          aria-label="Public Users Overview"
          headerTag={`PUBLIC // ${data?.week_label || 'LIVE USERS'}`}
          eyebrow="PUBLIC LEADERBOARD SUMMARY"
          titleTop="Public"
          titleMid="Leaderboard"
          titleAccent="Overview"
          description="Live cross-platform public metrics for all registered coders. Click any user pill above, any coder card, or search a unique ID or Username in the top bar to open that user's full profile."
          footerTag={`ALL REGISTERED USERS (${a.allCoders.length})`}
          bands={publicBands121}
          modeLabels={{ throughput: 'contest solves', latency: 'contests', harmonic: 'rating change' }}
          topSlot={
            <div className="w-full flex flex-wrap items-center justify-between gap-3">
              <div className="relative w-full sm:w-72">
                <Search className="w-3.5 h-3.5 text-[#ff3b00] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  value={allUsersQuery}
                  onChange={(e) => setAllUsersQuery(e.target.value)}
                  placeholder={`Search ${a.allCoders.length} registered users...`}
                  aria-label="Search registered user"
                  className="w-full pl-8 pr-3 py-1.5 bg-white/90 border border-[#111111]/35 text-xs font-mono text-[#111111] focus:outline-none focus:border-[#ff3b00]"
                />
              </div>
              <div className="flex-1 flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11px] font-bold uppercase tracking-widest text-[#ff3b00] mr-1">
                  ALL USERS ({filteredAllUsers.length}):
                </span>
                {visibleAllUsers.length ? (
                  visibleAllUsers.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onSelectPerson(c.name)}
                      className="px-2.5 py-1 text-xs font-mono font-bold border border-[#111111]/35 bg-white/85 cursor-pointer"
                    >
                      {c.name}
                    </button>
                  ))
                ) : (
                  <span className="font-mono text-xs text-[#111111]/70">No matching registered users.</span>
                )}
                {filteredAllUsers.length > 12 && (
                  <button
                    type="button"
                    onClick={() => setAllUsersExpanded((v) => !v)}
                    className="px-2.5 py-1 text-[11px] font-mono font-bold border border-[#ff3b00] text-[#ff3b00] bg-white/85 cursor-pointer"
                  >
                    {allUsersExpanded ? 'Show Top 12' : `Show ${filteredAllUsers.length - 12} more`}
                  </button>
                )}
              </div>
            </div>
          }
        />
      </LazyViewportMount>

      {/* 15: Inactive Users */}
      <div id="sec-inactive">
      <LazyViewportMount minHeight={640} reserveClassName="min-h-[880px] lg:min-h-[250vh]" bg="#120608" label="LOADING INACTIVE CODERS">
        <InteractionModeContext.Provider value="scroll">
          <GenerativeProceduralGallery283
            items={miaCards283}
            onItemSelect={(item) => {
              const chosen = a.inactiveCoders.find((r) => `inactive-${r.id}` === item.id);
              if (chosen) onSelectPerson(chosen.name);
            }}
            topSlot={
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="relative w-full sm:w-72">
                  <Search className="w-3.5 h-3.5 text-[#FB7185] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    value={miaQuery}
                    onChange={(e) => setMiaQuery(e.target.value)}
                    placeholder={`Search ${a.inactiveCoders.length} inactive users...`}
                    aria-label="Search inactive user"
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-[#120608]/85 backdrop-blur-sm border border-[#FB7185]/50 text-xs text-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 items-center">
                  {visibleMia.length ? (
                    visibleMia.map((r) => (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => onSelectPerson(r.name)}
                        className="px-2.5 py-1 rounded-md text-xs font-mono bg-[#120608]/85 backdrop-blur-sm border border-rose-400/55 text-rose-100 cursor-pointer"
                      >
                        {r.name} · {plural(r.weeks_mia, 'week')} inactive
                      </button>
                    ))
                  ) : (
                    <span className="font-mono text-xs text-rose-200/80">No matching inactive users.</span>
                  )}
                  {filteredMia.length > 8 && (
                    <SpatialFluxButton tone="ghost" onClick={() => setMiaExpanded((v) => !v)} className="px-2.5 py-1 text-[10px]">
                      {miaExpanded ? 'Show Top 8' : `Show ${filteredMia.length - 8} more`}
                    </SpatialFluxButton>
                  )}
                </div>
              </div>
            }
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 16: Rating Tier Distribution */}
      <div id="sec-tiers">
      <LazyViewportMount minHeight={600} reserveClassName="min-h-[860px] lg:min-h-[250vh]" bg="#050507" label="LOADING RATING TIERS">
        <InteractionModeContext.Provider value="scroll">
          <COMP362OrbitalNav
            eyebrow="RATING TIERS"
            items={tierItems362}
            onSelectUser={onSelectPerson}
          />
        </InteractionModeContext.Provider>
      </LazyViewportMount>
      </div>

      {/* 17: Register Accounts Action */}
      <div id="sec-register-cta">
      <LazyViewportMount minHeight={540} reserveHeight="100vh" bg="#05070B" label="LOADING REGISTER PROBE">
        <GodLevelProbe307 label="REGISTER ACCOUNTS" onClick={onOpenRegister} />
      </LazyViewportMount>
      </div>
    </div>
  );
}
