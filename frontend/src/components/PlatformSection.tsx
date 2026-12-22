import { CheckCircle2, Sparkles, Target, TrendingUp } from 'lucide-react';
import { InteractionModeContext } from '../lib/interaction/modeContext';
import { LazyViewportMount } from './LazyViewportMount';
import { formatSigned, type PlatSummary } from '../lib/analytics';
import COMP376GlobalLeaders, { type LeaderScene376 } from '../lab/COMP-376-GodLevelArchitectural';
import { COMP150Spatial3DInterface } from '../lab/COMP-150-Spatial3DInterface';
import { COMP079_ExperimentalNavigationReel } from '../lab/COMP-079-ExperimentalNavigationReel';
import { COMP202_NeoBrutalism } from '../lab/COMP-202-NeoBrutalism';
import { COMP_097_MonochromaticTunnel, type TunnelCheckpoint } from '../lab/COMP-097-MonochromaticTunnel';
import type { PlatformData } from '../types';

const firstWord = (s: string) => s.trim().split(/\s+/)[0] || s;

function StatsStrip({
  summary,
  accent,
  bg,
  ink,
  border,
}: {
  summary: PlatSummary;
  accent: string;
  bg: string;
  ink: string;
  border: string;
}) {
  const chips = [
    { label: 'Linked', value: String(summary.linked) },
    { label: 'Active / Inactive', value: `${summary.active} / ${summary.mia}` },
    { label: 'Average Rating', value: summary.avgRating == null ? '—' : String(summary.avgRating) },
    {
      label: 'Average Change',
      value: summary.avgDelta == null ? '—' : `${summary.avgDelta >= 0 ? '+' : ''}${summary.avgDelta}`,
      highlight: true,
    },
  ];
  return (
    <div className="grid grid-cols-2 sm:flex sm:flex-wrap gap-2 w-full sm:w-auto">
      {chips.map((c) => (
        <div
          key={c.label}
          className="px-3 py-1.5 backdrop-blur-md border rounded-lg"
          style={{ backgroundColor: bg, borderColor: border, color: ink }}
        >
          <div className="font-mono text-[9px] uppercase tracking-wider opacity-80">{c.label}</div>
          <div className="text-sm font-black tabular-nums leading-tight" style={c.highlight ? { color: accent } : undefined}>
            {c.value}
          </div>
        </div>
      ))}
    </div>
  );
}

function LeaderGrid({
  summary,
  platformData,
  accent,
  cardBg,
  ink,
  subInk,
  border,
  extraClass = '',
  onSelectPerson,
}: {
  summary: PlatSummary;
  platformData?: PlatformData;
  accent: string;
  cardBg: string;
  ink: string;
  subInk: string;
  border: string;
  extraClass?: string;
  onSelectPerson?: (name: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
      {/* Most Contest Solves */}
      <div
        className={`rounded-xl p-2.5 sm:p-3 border backdrop-blur-md min-w-0 ${extraClass}`}
        style={{ backgroundColor: cardBg, borderColor: border, color: ink }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accent }}>
          <Target className="w-3 h-3 shrink-0" /> <span className="truncate">Most Contest Solves</span>
        </div>
        {platformData?.most_correct?.length ? (
          <div className="divide-y divide-current/10">
            {platformData.most_correct.slice(0, 5).map((r, i) => (
              <button
                key={`${r.handle}-${i}`}
                type="button"
                onClick={() => onSelectPerson?.(r.name)}
                className="w-full py-1 flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">{i + 1}. {r.name}</div>
                  <div className="font-mono text-[10px] truncate" style={{ color: subInk }}>@{r.handle}</div>
                </div>
                <span className="font-mono text-[10px] font-bold shrink-0 tabular-nums" style={{ color: accent }}>
                  {r.total_solved} in contest
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed" style={{ color: subInk }}>
            {summary.solvesSupported ? 'No contest solves recorded this week.' : `${summary.label} does not share contest solve counts.`}
          </p>
        )}
      </div>

      {/* First Contest Debuts */}
      <div
        className={`rounded-xl p-2.5 sm:p-3 border backdrop-blur-md min-w-0 ${extraClass}`}
        style={{ backgroundColor: cardBg, borderColor: border, color: ink }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accent }}>
          <Sparkles className="w-3 h-3 shrink-0" /> <span className="truncate">First Contest Debuts</span>
        </div>
        {platformData?.first_contest?.length ? (
          <div className="divide-y divide-current/10">
            {platformData.first_contest.slice(0, 5).map((r, i) => (
              <button
                key={`${r.handle}-${r.contest_name}-${i}`}
                type="button"
                onClick={() => onSelectPerson?.(r.name)}
                className="w-full py-1 flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">{r.name}</div>
                  <div className="font-mono text-[10px] truncate" style={{ color: subInk }}>{r.contest_name}</div>
                </div>
                <span className="font-mono text-[10px] font-bold shrink-0 tabular-nums" style={{ color: accent }}>
                  {r.new_rating ?? '—'}
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed" style={{ color: subInk }}>
            No first-contest debuts on {summary.label} this week.
          </p>
        )}
      </div>

      {/* Max Rating Gain */}
      <div
        className={`rounded-xl p-2.5 sm:p-3 border backdrop-blur-md min-w-0 ${extraClass}`}
        style={{ backgroundColor: cardBg, borderColor: border, color: ink }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accent }}>
          <TrendingUp className="w-3 h-3 shrink-0" /> <span className="truncate">Max Rating Gain</span>
        </div>
        {platformData?.max_gain?.length ? (
          <div className="divide-y divide-current/10">
            {platformData.max_gain.slice(0, 5).map((r, i) => (
              <button
                key={`${r.handle}-${i}`}
                type="button"
                onClick={() => onSelectPerson?.(r.name)}
                className="w-full py-1 flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">{i + 1}. {r.name}</div>
                  <div className="font-mono text-[10px] truncate" style={{ color: subInk }}>Rating {r.latest_rating}</div>
                </div>
                <span className="font-mono text-[10px] font-bold shrink-0 tabular-nums" style={{ color: accent }}>
                  {r.net_delta >= 0 ? '+' : ''}{r.net_delta} points
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed" style={{ color: subInk }}>
            No rated contests on {summary.label} this week.
          </p>
        )}
      </div>

      {/* Most Questions Weekly (practice + contest / all-time) */}
      <div
        className={`rounded-xl p-2.5 sm:p-3 border backdrop-blur-md min-w-0 ${extraClass}`}
        style={{ backgroundColor: cardBg, borderColor: border, color: ink }}
      >
        <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider mb-1.5" style={{ color: accent }}>
          <CheckCircle2 className="w-3 h-3 shrink-0" /> <span className="truncate">All Problems Weekly</span>
        </div>
        {platformData?.most_questions_weekly?.length ? (
          <div className="divide-y divide-current/10">
            {platformData.most_questions_weekly.slice(0, 5).map((r, i) => (
              <button
                key={`q-${r.handle}-${i}`}
                type="button"
                onClick={() => onSelectPerson?.(r.name)}
                className="w-full py-1 flex items-center justify-between gap-1.5 text-left cursor-pointer"
              >
                <div className="min-w-0">
                  <div className="text-[11px] font-bold truncate">{i + 1}. {r.name}</div>
                  <div className="font-mono text-[10px] truncate" style={{ color: subInk }}>
                    {r.lifetime_solved.toLocaleString()} all-time
                  </div>
                </div>
                <span className="font-mono text-[10px] font-bold shrink-0 tabular-nums" style={{ color: accent }}>
                  {r.weekly_solved} this week
                </span>
              </button>
            ))}
          </div>
        ) : (
          <p className="text-[11px] leading-relaxed" style={{ color: subInk }}>
            No all-time or weekly question counts synced on {summary.label} yet.
          </p>
        )}
      </div>
    </div>
  );
}

export function PlatformSection({
  index,
  total,
  summary,
  platformData,
  onSelectPerson,
}: {
  index: number;
  total: number;
  summary: PlatSummary;
  platformData?: PlatformData;
  onSelectPerson?: (name: string) => void;
}) {
  const num = String(index + 1).padStart(2, '0');
  const tot = String(total).padStart(2, '0');
  const eyebrow = `Platform ${num} of ${tot} · ${summary.label}`;

  // #7 Codeforces -> COMP-376 (3D topographic terrain)
  if (summary.key === 'codeforces') {
    const scenes: LeaderScene376[] = [
      {
        id: 'cf-solves',
        label: platformData?.most_correct?.[0] ? `Contest Solves Leader: ${platformData.most_correct[0].name}` : 'Most Contest Solves',
        stat: platformData?.most_correct?.[0] ? `${platformData.most_correct[0].total_solved} contest problems solved` : 'Waiting',
        detail: 'Divisions 1 through 4 weekly contest problem counts.',
      },
      {
        id: 'cf-debuts',
        label: platformData?.first_contest?.[0] ? `Top Debut: ${platformData.first_contest[0].name}` : 'First Contest Debuts',
        stat: `${platformData?.first_contest?.length ?? 0} debuts`,
        detail: 'First-ever rated Codeforces appearances this week.',
      },
      {
        id: 'cf-gain',
        label: platformData?.max_gain?.[0] ? `Max Gain: ${platformData.max_gain[0].name}` : 'Max Rating Gain',
        stat: platformData?.max_gain?.[0] ? `${formatSigned(platformData.max_gain[0].net_delta)} points` : '0 points',
        detail: 'Top rating climbs across all Codeforces contests.',
      },
      {
        id: 'cf-overview',
        label: `Peak Elevation · ${summary.active} of ${summary.linked} Active`,
        stat: `Average rating ${summary.avgRating ?? '—'}`,
        detail: 'Full terrain peak elevation across all active Codeforces users.',
      },
    ];
    return (
      <div id={`sec-platform-${summary.key}`}>
        <LazyViewportMount minHeight={640} reserveClassName="min-h-[1200px] lg:min-h-[380vh]" bg="#06080d" label="LOADING CODEFORCES TERRAIN">
          <InteractionModeContext.Provider value="scroll">
            <COMP376GlobalLeaders
              eyebrow={eyebrow}
              heading="Codeforces"
              subtitle="Divisions 1 through 4 weekly standings: contest solves, all-time/weekly totals, debuts, and rating gain."
              scenes={scenes}
              statsSlot={
                <StatsStrip
                  summary={summary}
                  accent="#38bdf8"
                  bg="rgba(8,15,28,0.82)"
                  ink="#f8fafc"
                  border="rgba(56,189,248,0.35)"
                />
              }
              overlaySlot={
                <LeaderGrid
                  summary={summary}
                  platformData={platformData}
                  accent="#38bdf8"
                  cardBg="rgba(8,15,28,0.82)"
                  ink="#f8fafc"
                  subInk="rgba(226,232,240,0.78)"
                  border="rgba(56,189,248,0.32)"
                  onSelectPerson={onSelectPerson}
                />
              }
            />
          </InteractionModeContext.Provider>
        </LazyViewportMount>
      </div>
    );
  }

  // #8 LeetCode -> COMP-150 (3D orbiting folio cards)
  if (summary.key === 'leetcode') {
    const entries: Array<{ title: string; user?: string }> = [];
    platformData?.most_correct?.slice(0, 4).forEach((r) =>
      entries.push({ title: `CONTEST SOLVES · ${firstWord(r.name).toUpperCase()} · ${r.total_solved}`, user: r.name })
    );
    platformData?.max_gain?.slice(0, 4).forEach((r) =>
      entries.push({ title: `MAX GAIN · ${firstWord(r.name).toUpperCase()} · ${formatSigned(r.net_delta)} POINTS`, user: r.name })
    );
    platformData?.first_contest?.slice(0, 4).forEach((r) =>
      entries.push({ title: `FIRST DEBUT · ${firstWord(r.name).toUpperCase()} · ${r.new_rating}`, user: r.name })
    );
    const volumes = entries.length
      ? entries.map((e) => e.title)
      : ['LEETCODE · WAITING · 0 ENTRIES'];

    return (
      <div id={`sec-platform-${summary.key}`}>
        <LazyViewportMount minHeight={640} reserveClassName="min-h-[1100px] lg:min-h-[340vh]" bg="#EFE9DD" label="LOADING LEETCODE ORBIT">
          <InteractionModeContext.Provider value="scroll">
            <COMP150Spatial3DInterface
              eyebrow={eyebrow}
              productName="LeetCode"
              subtitle="Weekly and Biweekly contest results orbiting live — click any floating card or row below to open that user's profile."
              accentColor="#D97706"
              backgroundColor="#EFE9DD"
              cardFooter="LEETCODE WEEKLY"
              cardCount={Math.max(4, Math.min(12, volumes.length))}
              volumes={volumes}
              onSelectVolume={(idx) => {
                const chosen = entries[idx % Math.max(1, entries.length)]?.user;
                if (chosen) onSelectPerson?.(chosen);
              }}
              statsSlot={
                <StatsStrip
                  summary={summary}
                  accent="#B45309"
                  bg="rgba(255,255,255,0.88)"
                  ink="#141413"
                  border="rgba(180,83,9,0.32)"
                />
              }
              overlaySlot={
                <LeaderGrid
                  summary={summary}
                  platformData={platformData}
                  accent="#B45309"
                  cardBg="rgba(255,255,255,0.88)"
                  ink="#141413"
                  subInk="rgba(20,20,19,0.72)"
                  border="rgba(180,83,9,0.3)"
                  onSelectPerson={onSelectPerson}
                />
              }
            />
          </InteractionModeContext.Provider>
        </LazyViewportMount>
      </div>
    );
  }

  // #9 CodeChef -> COMP-079 (3D cinema reel)
  if (summary.key === 'codechef') {
    const frames: Array<{ title: string; subtitle: string; user?: string }> = [];
    platformData?.max_gain?.slice(0, 4).forEach((r) =>
      frames.push({
        title: firstWord(r.name).toUpperCase(),
        subtitle: `Max Gain: ${formatSigned(r.net_delta)} points · Rating ${r.latest_rating}`,
        user: r.name,
      })
    );
    platformData?.first_contest?.slice(0, 3).forEach((r) =>
      frames.push({
        title: firstWord(r.name).toUpperCase(),
        subtitle: `First Contest Debut · Rating ${r.new_rating}`,
        user: r.name,
      })
    );
    while (frames.length < 3) {
      frames.push({
        title: 'CODECHEF',
        subtitle: `${summary.active} of ${summary.linked} active · Average rating ${summary.avgRating ?? '—'}`,
      });
    }
    const capped = frames.slice(0, 7);

    return (
      <div id={`sec-platform-${summary.key}`}>
        <LazyViewportMount minHeight={640} reserveClassName="min-h-[920px] lg:min-h-[340vh]" bg="#F5F3EE" label="LOADING CODECHEF REEL">
          <InteractionModeContext.Provider value="scroll">
            <COMP079_ExperimentalNavigationReel
              ariaLabel="CodeChef Weekly Leaders"
              eyebrow={eyebrow}
              heading="CodeChef"
              cardFooter="CODECHEF WEEKLY REEL"
              count={capped.length}
              titles={capped.map((f) => f.title)}
              subtitles={capped.map((f) => f.subtitle)}
              onSelectFrame={(idx) => {
                const chosen = capped[idx]?.user;
                if (chosen) onSelectPerson?.(chosen);
              }}
              statsSlot={
                <StatsStrip
                  summary={summary}
                  accent="#E04826"
                  bg="rgba(255,255,255,0.9)"
                  ink="#141413"
                  border="rgba(224,72,38,0.3)"
                />
              }
              overlaySlot={
                <LeaderGrid
                  summary={summary}
                  platformData={platformData}
                  accent="#E04826"
                  cardBg="rgba(245,243,238,0.92)"
                  ink="#141413"
                  subInk="rgba(20,20,19,0.72)"
                  border="rgba(26,26,26,0.22)"
                  onSelectPerson={onSelectPerson}
                />
              }
            />
          </InteractionModeContext.Provider>
        </LazyViewportMount>
      </div>
    );
  }

  // #10 AtCoder -> COMP-202 (Neo-Brutalist kinetic monolith — ironic + faster motion)
  if (summary.key === 'atcoder') {
    const topName = platformData?.max_gain?.[0]?.name ?? 'No One Yet';
    return (
      <div id={`sec-platform-${summary.key}`}>
        <LazyViewportMount minHeight={640} reserveClassName="min-h-[1150px] lg:min-h-[340vh]" bg="#0b1712" label="LOADING ATCODER MONOLITH">
          <InteractionModeContext.Provider value="scroll">
            <COMP202_NeoBrutalism
              eyebrow={eyebrow}
              title="AtCoder"
              subtitle={`No contest problem counts shared, still spinning at maximum speed. Current leader: ${topName}.`}
              tickerItems={[
                'ZERO CONTEST PROBLEM COUNTS — PURE RATING VIBES',
                'BEGINNER CONTEST: HUMBLED ON PROBLEM C',
                'MATH OVER BRUTE FORCE',
                'REGULAR CONTEST: PENALTY TIME REGRET',
                'GRAND CONTEST: WE CAME, WE READ, WE SLEPT',
              ]}
              modeLabels={[
                { label: 'PURE RATING', tag: 'NO SOLVE COUNTS' },
                { label: 'MATH CHECK', tag: 'HUMBLED BY C' },
                { label: 'EXPLODED', tag: 'PENALTY REGRET' },
                { label: 'OVERDRIVE', tag: 'ONLY VIBES' },
              ]}
              statsSlot={
                <StatsStrip
                  summary={summary}
                  accent="#d9ff3f"
                  bg="rgba(11,23,18,0.9)"
                  ink="#ecfdf5"
                  border="rgba(217,255,63,0.55)"
                />
              }
              overlaySlot={
                <LeaderGrid
                  summary={summary}
                  platformData={platformData}
                  accent="#d9ff3f"
                  cardBg="rgba(11,23,18,0.9)"
                  ink="#ecfdf5"
                  subInk="rgba(209,250,229,0.8)"
                  border="#8fd694"
                  extraClass="border-2 shadow-[4px_4px_0_#000000]"
                  onSelectPerson={onSelectPerson}
                />
              }
            />
          </InteractionModeContext.Provider>
        </LazyViewportMount>
      </div>
    );
  }

  // #11 HackerRank -> COMP-097 (Emerald 3D scroll vortex tunnel)
  const checkpoints: TunnelCheckpoint[] = [
    {
      code: '01',
      title: 'Max Gain',
      scroll: 0,
      note: platformData?.max_gain?.[0]
        ? `Leader: ${platformData.max_gain[0].name} (${formatSigned(platformData.max_gain[0].net_delta)} points)`
        : 'Top Elo climbers this week.',
    },
    {
      code: '02',
      title: 'Debuts',
      scroll: 0.5,
      note: `${platformData?.first_contest?.length ?? 0} first-contest debut appearances`,
    },
    {
      code: '03',
      title: 'Participation',
      scroll: 1,
      note: `${summary.active} of ${summary.linked} linked users competed this week`,
    },
  ];
  return (
    <div id={`sec-platform-${summary.key}`}>
      <LazyViewportMount minHeight={640} reserveClassName="min-h-[960px] lg:min-h-[340vh]" bg="#040a08" label="LOADING HACKERRANK TUNNEL">
        <COMP_097_MonochromaticTunnel
          eyebrow={eyebrow}
          title="HackerRank"
          subtitle="Algorithms and Math Elo contest gains and first-contest appearances — scroll to dive deeper."
          accentColor="#10b981"
          baseColor="#040a08"
          checkpoints={checkpoints}
          statsSlot={
            <StatsStrip
              summary={summary}
              accent="#34d399"
              bg="rgba(4,10,8,0.86)"
              ink="#ecfdf5"
              border="rgba(16,185,129,0.45)"
            />
          }
          overlaySlot={
            <LeaderGrid
              summary={summary}
              platformData={platformData}
              accent="#34d399"
              cardBg="rgba(4,10,8,0.84)"
              ink="#ecfdf5"
              subInk="rgba(209,250,229,0.78)"
              border="rgba(16,185,129,0.38)"
              onSelectPerson={onSelectPerson}
            />
          }
        />
      </LazyViewportMount>
    </div>
  );
}
