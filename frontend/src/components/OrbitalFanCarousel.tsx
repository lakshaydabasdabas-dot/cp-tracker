import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Users } from 'lucide-react';
import { deriveAnalytics, formatPlatform, formatSigned } from '../lib/analytics';
import { useReducedMotion } from '../motion/useReducedMotion';
import type { DashboardData } from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : 0));
}

/**
 * Individual coder spotlight roster — one 3D orbital card per registered coder
 * with cross-platform stats (handles, contests, solves, rating change, peak rating).
 */
export function OrbitalFanCarousel({
  data,
  onSelectPerson,
}: {
  data: DashboardData | null;
  onSelectPerson?: (name: string) => void;
}) {
  const outerRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const reducedMotion = useReducedMotion();

  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      const el = outerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      setProgress(clamp(-rect.top / travel, 0, 1));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
    };
  }, []);

  const { allCoders } = useMemo(() => deriveAnalytics(data), [data]);
  const featuredCoders = useMemo(
    () => [...allCoders].sort((x, y) => y.contestsPlayed - x.contestsPlayed || y.netDelta - x.netDelta).slice(0, 12),
    [allCoders]
  );
  const hasMoreUsers = allCoders.length > featuredCoders.length;
  const palettes = [
    { gradient: 'linear-gradient(155deg, #16233B 0%, #0F172A 100%)', accent: '#38BDF8' },
    { gradient: 'linear-gradient(155deg, #27221B 0%, #14120F 100%)', accent: '#F5D08A' },
    { gradient: 'linear-gradient(155deg, #0E2B25 0%, #091815 100%)', accent: '#34D399' },
    { gradient: 'linear-gradient(155deg, #2B1A16 0%, #140D0B 100%)', accent: '#FB923C' },
    { gradient: 'linear-gradient(155deg, #1E1B3A 0%, #0F0E1D 100%)', accent: '#A78BFA' },
  ];

  const items = featuredCoders.map((c, idx) => {
    const isInactive = c.contestsPlayed === 0;
    const pal = isInactive
      ? { gradient: 'linear-gradient(155deg, #2C101A 0%, #12060B 100%)', accent: '#FB7185' }
      : palettes[idx % palettes.length];
    const peakText =
      c.peakRating > 0 && c.peakPlatform
        ? `Highest rating: ${c.peakRating} (${formatPlatform(c.peakPlatform)})`
        : c.peakRating > 0
          ? `Highest rating: ${c.peakRating}`
          : 'Unrated this week';
    return {
      id: `coder-${c.id}`,
      hasUser: true,
      tag: isInactive
        ? `Inactive · ${c.weeksMia} ${c.weeksMia === 1 ? 'week' : 'weeks'}`
        : `${c.platformsActive} of 5 platforms · ${c.contestsPlayed} ${c.contestsPlayed === 1 ? 'contest' : 'contests'}`,
      title: c.name,
      subtitle: c.handles.slice(0, 3).join(' · ') || 'No linked accounts',
      metric: isInactive ? '0 Contests' : `${formatSigned(c.netDelta)} points`,
      extra: isInactive
        ? `Last competed ${c.weeksMia} ${c.weeksMia === 1 ? 'week' : 'weeks'} ago.`
        : `Contest problems solved: ${c.totalSolves} · ${peakText}${c.debutCount ? ` · ${c.debutCount} first-ever ${c.debutCount === 1 ? 'contest' : 'contests'}` : ''}`,
      ...pal,
    };
  });

  if (!items.length) {
    items.push({
      id: 'empty-1',
      hasUser: false,
      tag: 'Roster Empty',
      title: 'No Coders Yet',
      subtitle: 'Register in top right',
      metric: '0 accounts',
      extra: 'Click Register Accounts to join the public leaderboard.',
      ...palettes[0],
    });
  }

  const count = items.length;
  const maxStep = Math.max(1, count - 1);
  const scrollFloat = progress * maxStep;
  const activeIdx = Math.min(count - 1, Math.round(scrollFloat));
  const activeCard = items[activeIdx] ?? items[0];

  const jumpToCard = useCallback(
    (idx: number) => {
      const el = outerRef.current;
      if (!el) return;
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      const top = el.offsetTop + (clamp(idx, 0, count - 1) / maxStep) * travel;
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [count, maxStep, reducedMotion]
  );

  const activateCard = (idx: number, card: (typeof items)[number]) => {
    if (idx === activeIdx) {
      if (card.hasUser) onSelectPerson?.(card.title);
    } else {
      jumpToCard(idx);
    }
  };

  return (
    <section
      id="sec-roster-arc"
      ref={outerRef}
      aria-label="Registered Coder Profiles"
      className="relative w-full min-h-[260vh] bg-[#0B1220] text-[#F8FAFC] selection:bg-[#38BDF8] selection:text-[#0B1220]"
    >
      <div className="sticky top-0 h-screen min-h-[620px] w-full overflow-hidden flex flex-col justify-between px-4 sm:px-10 py-6">
        <div
          className="pointer-events-none absolute inset-0 opacity-45"
          style={{ background: `radial-gradient(circle at 50% 52%, ${activeCard.accent}26 0%, transparent 60%)` }}
          aria-hidden="true"
        />

        <header className="relative z-10 flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-2.5">
            <Users className="h-4 w-4 text-[#38BDF8]" />
            <span className="font-mono text-[11px] font-bold tracking-[0.22em] uppercase text-slate-300">
              Registered Coder Profiles
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {hasMoreUsers && (
              <button
                type="button"
                onClick={() => document.getElementById('sec-all-users')?.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' })}
                className="px-3 py-1 rounded-full border border-[#38BDF8]/50 bg-[#38BDF8]/10 font-mono text-[11px] text-[#7dd3fc] cursor-pointer"
              >
                Top {featuredCoders.length} of {allCoders.length} · Search all ↓
              </button>
            )}
            {activeCard.hasUser ? (
              <button
                type="button"
                onClick={() => onSelectPerson?.(activeCard.title)}
                className="font-mono text-xs uppercase tracking-[0.16em] cursor-pointer bg-transparent border-none p-0"
                style={{ color: activeCard.accent }}
              >
                {activeCard.title}
              </button>
            ) : (
              <span className="font-mono text-xs uppercase tracking-[0.16em]" style={{ color: activeCard.accent }}>
                {activeCard.title}
              </span>
            )}
            <span className="w-24 h-1 rounded-full bg-white/10 overflow-hidden" aria-hidden="true">
              <span className="block h-full" style={{ width: `${Math.round(progress * 100)}%`, backgroundColor: activeCard.accent }} />
            </span>
          </div>
        </header>

        <div className="relative z-10 my-auto h-[410px] sm:h-[440px] flex items-center justify-center" style={{ perspective: '1600px' }}>
          {items.map((card, i) => {
            const offset = i - scrollFloat;
            const absOffset = Math.abs(offset);
            const focus = clamp(1 - absOffset, 0, 1);

            const translateX = offset * 285;
            const translateY = Math.pow(absOffset, 1.55) * 34 - focus * 10;
            const translateZ = -absOffset * 115;
            const rotateY = clamp(-offset * 19, -46, 46);
            const rotateZ = clamp(offset * 4.5, -14, 14);
            const scale = clamp(1 - absOffset * 0.14, 0.68, 1);
            const opacity = clamp(1.12 - absOffset * 0.34, 0.08, 1);

            return (
              <article
                key={card.id}
                role="button"
                tabIndex={opacity < 0.15 ? -1 : 0}
                aria-label={i === activeIdx && card.hasUser ? `Open profile for ${card.title}` : `Center card for ${card.title}`}
                onClick={() => activateCard(i, card)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    activateCard(i, card);
                  }
                }}
                className="absolute w-[265px] sm:w-[310px] h-[355px] sm:h-[395px] rounded-2xl border p-6 flex flex-col justify-between shadow-[0_28px_70px_-18px_rgba(0,0,0,0.65)] cursor-pointer select-none will-change-transform"
                style={{
                  background: card.gradient,
                  borderColor: focus > 0.65 ? `${card.accent}88` : 'rgba(255,255,255,0.12)',
                  zIndex: Math.round(40 - absOffset * 10),
                  opacity,
                  transform: reducedMotion
                    ? `translate3d(${offset * 240}px, 0, 0) scale(${scale})`
                    : `translate3d(${translateX}px, ${translateY}px, ${translateZ}px) rotateY(${rotateY}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
                  pointerEvents: opacity < 0.15 ? 'none' : 'auto',
                }}
              >
                <div>
                  <span
                    className="inline-block font-mono text-[10px] font-bold tracking-[0.16em] uppercase px-2.5 py-1 rounded-full border"
                    style={{ color: card.accent, borderColor: `${card.accent}45`, backgroundColor: `${card.accent}14` }}
                  >
                    {card.tag}
                  </span>
                </div>

                <div>
                  <div className="font-mono text-2xl font-black mb-2" style={{ color: card.accent }}>
                    {card.metric}
                  </div>
                  <h3 className="text-2xl font-bold tracking-tight text-white">{card.title}</h3>
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-slate-400 mt-2 break-words">
                    {card.subtitle}
                  </p>
                  <p className="text-xs text-slate-300 mt-3 leading-relaxed" style={{ opacity: focus > 0.35 ? 1 : 0.45 }}>
                    {card.extra}
                  </p>
                </div>

                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 pt-3 border-t border-white/10">
                  <span>{i === activeIdx ? 'CLICK TO OPEN PROFILE' : 'CLICK TO CENTER'}</span>
                  <span style={{ color: card.accent }}>{String(i + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}</span>
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
