import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Layers, Sparkles, Target, TrendingUp } from 'lucide-react';
import { deriveAnalytics } from '../lib/analytics';
import { SpatialFluxButton } from './SpatialFluxButton';
import type { DashboardData, PlatformData } from '../types';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, Number.isFinite(v) ? v : 0));
}

interface DeckPlate {
  key: string;
  issue: string;
  title: string;
  summary: string;
  accent: string;
  surface: string;
  ink: string;
  subInk: string;
  plat?: PlatformData;
  linked: number;
  active: number;
  mia: number;
  avgRating: number | null;
  avgDelta: number | null;
  totalSolves: number;
  solvesSupported: boolean;
}

/**
 * COMP-392 StackedArchiveDeckScroll — Dedicated PLATFORM-LEVEL LEADERS deck
 * (5 plates: Codeforces, LeetCode, CodeChef, AtCoder, HackerRank).
 * Holds ALL migrated per-platform KPIs from removed COMP-102/103/104/106/107.
 * Wall of Shame removed & migrated to COMP-283 + COMP-095.
 */
export function StackedArchiveDeck({
  data,
  onSelectPerson,
}: {
  data: DashboardData | null;
  onSelectPerson?: (name: string) => void;
}) {
  const outerRef = useRef<HTMLElement>(null);
  const [progress, setProgress] = useState(0);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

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

  const analytics = deriveAnalytics(data);
  const themes: Record<string, { accent: string; surface: string; ink: string; subInk: string; desc: string }> = {
    codeforces: { accent: '#E04826', surface: '#FFFFFF', ink: '#141413', subInk: 'rgba(20,20,19,0.68)', desc: 'Div 1–4 weekly standings: unique solves, 1st-contest debuts, and rating climbs.' },
    leetcode:   { accent: '#B45309', surface: '#EFE9DD', ink: '#141413', subInk: 'rgba(20,20,19,0.68)', desc: 'Weekly & Biweekly problem counts, debut ratings, and climbs.' },
    codechef:   { accent: '#FF6B4A', surface: '#141413', ink: '#F6F3EC', subInk: 'rgba(246,243,236,0.72)', desc: 'Starters & Cook-Off weekly rating movements and rookie debuts.' },
    atcoder:    { accent: '#2563EB', surface: '#FFFDF7', ink: '#111827', subInk: 'rgba(17,24,39,0.68)', desc: 'ABC, ARC & AGC rated history converted to IST with weekly climbs.' },
    hackerrank: { accent: '#8FD694', surface: '#0B1712', ink: '#ECFDF5', subInk: 'rgba(236,253,245,0.72)', desc: 'Algorithms & Math Elo contest gains and rookie appearances.' },
  };

  const plates: DeckPlate[] = analytics.platformSummaries.map((s, idx) => ({
    key: s.key,
    issue: `Platform 0${idx + 1} · ${s.label}`,
    title: s.label,
    summary: themes[s.key].desc,
    accent: themes[s.key].accent,
    surface: themes[s.key].surface,
    ink: themes[s.key].ink,
    subInk: themes[s.key].subInk,
    plat: data?.platforms?.[s.key],
    linked: s.linked,
    active: s.active,
    mia: s.mia,
    avgRating: s.avgRating,
    avgDelta: s.avgDelta,
    totalSolves: s.totalSolves,
    solvesSupported: s.solvesSupported,
  }));

  const count = plates.length;
  const maxStep = Math.max(1, count - 1);
  const scrollFloat = progress * maxStep;
  const activeIdx = Math.min(count - 1, Math.round(scrollFloat));
  const activePlate = plates[activeIdx] ?? plates[0];

  const scrollToCard = useCallback(
    (idx: number) => {
      const el = outerRef.current;
      if (!el) return;
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      const top = el.offsetTop + (clamp(idx, 0, count - 1) / maxStep) * travel;
      window.scrollTo({ top, behavior: reducedMotion ? 'auto' : 'smooth' });
    },
    [count, maxStep, reducedMotion]
  );

  return (
    <section
      id="sec-platform-deck"
      ref={outerRef}
      aria-label="Platform Leaders and Statistics"
      className="relative w-full min-h-[260vh] bg-[#F6F3EC] text-[#141413] selection:bg-[#E04826] selection:text-white"
    >
      <div className="sticky top-0 h-screen min-h-[650px] w-full overflow-hidden flex flex-col justify-between px-4 sm:px-10 py-6">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-[#141413]/15 pb-3.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-md bg-[#141413] text-[#F6F3EC]">
              <Layers className="h-3.5 w-3.5" />
            </span>
            <span className="font-mono text-[11px] font-bold tracking-[0.18em] uppercase">
              Platform Leaders and Statistics
            </span>
          </div>
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs tracking-[0.18em] uppercase text-[#E04826] font-bold">
              {String(activeIdx + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
            </span>
            <span className="w-24 h-1.5 rounded-full bg-[#141413]/10 overflow-hidden" aria-hidden="true">
              <span className="block h-full bg-[#E04826]" style={{ width: `${Math.round(progress * 100)}%` }} />
            </span>
          </div>
        </header>

        <div className="my-auto grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-10 items-center py-2">
          <div className="lg:col-span-5 space-y-4">
            <p className="font-mono text-[11px] tracking-[0.24em] uppercase text-[#E04826] font-bold">
              {activePlate.issue}
            </p>
            <h2 className="text-3xl sm:text-5xl font-black tracking-tight leading-[1.02]">
              {activePlate.title}
            </h2>
            <p className="text-sm sm:text-base text-[#141413]/75 leading-relaxed max-w-md">
              {activePlate.summary}
            </p>
            <div className="grid grid-cols-3 gap-2 max-w-sm pt-1">
              <div className="rounded-xl bg-white border border-[#141413]/15 p-2.5">
                <div className="font-mono text-[9px] uppercase text-[#141413]/60">Active / Inactive</div>
                <div className="text-base font-black">{activePlate.active} / {activePlate.mia}</div>
              </div>
              <div className="rounded-xl bg-white border border-[#141413]/15 p-2.5">
                <div className="font-mono text-[9px] uppercase text-[#141413]/60">Average Rating</div>
                <div className="text-base font-black">{activePlate.avgRating ?? '—'}</div>
              </div>
              <div className="rounded-xl bg-white border border-[#141413]/15 p-2.5">
                <div className="font-mono text-[9px] uppercase text-[#141413]/60">Average Change</div>
                <div className="text-base font-black text-[#E04826]">
                  {activePlate.avgDelta == null ? '—' : `${activePlate.avgDelta >= 0 ? '+' : ''}${activePlate.avgDelta}`}
                </div>
              </div>
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {plates.map((c, idx) => (
                <SpatialFluxButton
                  key={c.key}
                  tone={idx === activeIdx ? 'dark' : 'ghost'}
                  active={idx === activeIdx}
                  ariaCurrent={idx === activeIdx ? 'step' : undefined}
                  onClick={() => scrollToCard(idx)}
                  className="px-3 py-1.5 text-[11px]"
                >
                  0{idx + 1} {c.title}
                </SpatialFluxButton>
              ))}
            </div>
          </div>

          <div className="lg:col-span-7 relative h-[420px] sm:h-[460px] flex items-center justify-center" style={{ perspective: '1400px' }}>
            {plates.map((plate, i) => {
              const delta = i - scrollFloat;
              const isPast = delta < 0;
              const peel = clamp(-delta, 0, 1.35);
              const depth = clamp(delta, 0, 4);

              const translateY = isPast ? -peel * 310 : depth * 18;
              const translateX = isPast ? peel * 115 : 0;
              const translateZ = isPast ? peel * 100 : -depth * 52;
              const scale = isPast ? 1 - peel * 0.06 : clamp(1 - depth * 0.055, 0.78, 1);
              const rotateX = isPast ? peel * 18 : -depth * 2;
              const rotateZ = isPast ? -peel * 9 : (i % 2 === 0 ? 1 : -1) * depth * 1.1;
              const opacity = isPast
                ? peel < 0.65 ? 1 : clamp(1 - (peel - 0.65) * 2.8, 0, 1)
                : clamp(1 - depth * 0.14, 0.25, 1);

              return (
                <article
                  key={plate.key}
                  onClick={() => scrollToCard(i)}
                  className="absolute w-full max-w-[560px] min-h-[360px] sm:min-h-[400px] rounded-2xl border p-6 sm:p-7 flex flex-col justify-between shadow-[0_24px_60px_-20px_rgba(20,20,19,0.35)] cursor-pointer select-none will-change-transform"
                  style={{
                    backgroundColor: plate.surface,
                    borderColor: `${plate.accent}44`,
                    color: plate.ink,
                    zIndex: isPast ? 40 + i : 30 - i,
                    opacity,
                    transform: reducedMotion
                      ? `translate3d(0, ${depth * 14}px, 0) scale(${scale})`
                      : `translate3d(${translateX}px, ${translateY}px, ${translateZ}px) rotateX(${rotateX}deg) rotateZ(${rotateZ}deg) scale(${scale})`,
                    pointerEvents: opacity < 0.2 ? 'none' : 'auto',
                  }}
                >
                  <div className="flex items-center justify-between gap-2 pb-3 border-b" style={{ borderColor: `${plate.accent}30` }}>
                    <span className="font-mono text-[11px] font-bold tracking-[0.2em] uppercase" style={{ color: plate.accent }}>
                      {plate.issue}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: plate.subInk }}>
                      {plate.linked} linked · {plate.solvesSupported ? `${plate.totalSolves} solved` : `${plate.plat?.contest_count ?? 0} entries`}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
                    <div
                      className="rounded-xl p-3 border"
                      style={{ borderColor: `${plate.accent}25` }}
                    >
                      <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase mb-2" style={{ color: plate.accent }}>
                        <Target className="w-3.5 h-3.5" /> Most Correct
                      </div>
                      {plate.plat?.most_correct?.slice(0, 4).map((r) => (
                        <button
                          key={r.handle}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPerson?.(r.name);
                          }}
                          className="w-full text-left text-xs py-1 border-b border-current/10 last:border-none cursor-pointer"
                        >
                          <div className="font-bold truncate">{r.name}</div>
                          <div className="font-mono text-[11px]" style={{ color: plate.accent }}>{r.total_solved} solved</div>
                        </button>
                      )) || null}
                      {!plate.plat?.most_correct?.length && (
                        <div className="text-[11px]" style={{ color: plate.subInk }}>
                          {plate.solvesSupported ? 'No solves yet' : 'Not shared by platform'}
                        </div>
                      )}
                    </div>

                    <div
                      className="rounded-xl p-3 border"
                      style={{ borderColor: `${plate.accent}25` }}
                    >
                      <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase mb-2" style={{ color: plate.accent }}>
                        <Sparkles className="w-3.5 h-3.5" /> First Debut
                      </div>
                      {plate.plat?.first_contest?.slice(0, 4).map((r) => (
                        <button
                          key={r.handle}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPerson?.(r.name);
                          }}
                          className="w-full text-left text-xs py-1 border-b border-current/10 last:border-none cursor-pointer"
                        >
                          <div className="font-bold truncate">{r.name}</div>
                          <div className="font-mono text-[11px]" style={{ color: plate.accent }}>Debut {r.new_rating}</div>
                        </button>
                      )) || null}
                      {!plate.plat?.first_contest?.length && (
                        <div className="text-[11px]" style={{ color: plate.subInk }}>No debuts</div>
                      )}
                    </div>

                    <div
                      className="rounded-xl p-3 border"
                      style={{ borderColor: `${plate.accent}25` }}
                    >
                      <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase mb-2" style={{ color: plate.accent }}>
                        <TrendingUp className="w-3.5 h-3.5" /> Max Gain
                      </div>
                      {plate.plat?.max_gain?.slice(0, 4).map((r) => (
                        <button
                          key={r.handle}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onSelectPerson?.(r.name);
                          }}
                          className="w-full text-left text-xs py-1 border-b border-current/10 last:border-none cursor-pointer"
                        >
                          <div className="font-bold truncate">{r.name}</div>
                          <div className="font-mono text-[11px]" style={{ color: plate.accent }}>
                            {r.net_delta >= 0 ? '+' : ''}{r.net_delta} (→{r.latest_rating})
                          </div>
                        </button>
                      )) || null}
                      {!plate.plat?.max_gain?.length && (
                        <div className="text-[11px]" style={{ color: plate.subInk }}>No contests</div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-[11px] font-mono pt-2 border-t" style={{ borderColor: `${plate.accent}25`, color: plate.subInk }}>
                    <span>SCROLL OR CLICK PLATE</span>
                    <span style={{ color: plate.accent }}>0{i + 1} / 0{count}</span>
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
