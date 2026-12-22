import { useCallback, useEffect, useRef, useState } from 'react';
import { useInteractionMode } from '../lib/interaction/modeContext';

export interface QuestionLeader076 {
  id: number;
  name: string;
  weekly_solved: number;
  lifetime_solved: number;
  platforms?: string[];
}

interface Props {
  className?: string;
  ariaLabel?: string;
  items?: QuestionLeader076[];
  onSelectUser?: (name: string) => void;
  reducedMotion?: boolean;
}

const PALETTE = {
  bg: '#EAE8E3',
  ink: '#3A342F',
  terracotta: '#C85A32',
  clay: '#A65A3E',
  ash: '#D6D3CE',
} as const;

interface CardNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  orbitR: number;
  angle: number;
  va: number;
  w: number;
  h: number;
  c: string;
  label: string;
}

const EMPTY_ITEMS: QuestionLeader076[] = [
  { id: 0, name: 'Waiting for data', weekly_solved: 0, lifetime_solved: 0, platforms: [] },
];

export function COMP_076_AsymmetricCompositions({
  className = '',
  ariaLabel = 'Top 10 weekly question solvers',
  items,
  onSelectUser,
  reducedMotion: forcedReduced = false,
}: Props = {}) {
  const list = items?.length ? items.slice(0, 10) : EMPTY_ITEMS;
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const outerRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const sizeRef = useRef({ w: 0, h: 0, dpr: 1 });
  const mouseRef = useRef({ x: -1e9, y: -1e9, active: false });
  const cardsRef = useRef<CardNode[]>([]);
  const activeIdxRef = useRef(0);
  const listLenRef = useRef(list.length);
  const isScrollModeRef = useRef(isScrollMode);
  isScrollModeRef.current = isScrollMode;
  listLenRef.current = list.length;

  const [activeIdx, setActiveIdx] = useState(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isReduced, setIsReduced] = useState(forcedReduced);
  const reducedRef = useRef(forcedReduced);
  const scrollTargetRef = useRef(0);
  const scrollSmoothRef = useRef(0);
  const scrollVelRef = useRef(0);
  const drawOnceRef = useRef<(() => void) | null>(null);

  const safeIdx = Math.min(activeIdx, list.length - 1);
  useEffect(() => {
    activeIdxRef.current = safeIdx;
  }, [safeIdx]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const update = () => {
      const next = forcedReduced || mql.matches;
      setIsReduced(next);
      reducedRef.current = next;
    };
    update();
    mql.addEventListener('change', update);
    return () => mql.removeEventListener('change', update);
  }, [forcedReduced]);

  const selectPlate = useCallback((idx: number) => {
    const len = Math.max(1, listLenRef.current);
    const next = ((idx % len) + len) % len;
    activeIdxRef.current = next;
    setActiveIdx(next);
  }, []);

  useEffect(() => {
    if (!isScrollMode) {
      scrollTargetRef.current = 0;
      scrollSmoothRef.current = 0;
      scrollVelRef.current = 0;
      setScrollProgress(0);
      return undefined;
    }
    const outerEl = outerRef.current;
    if (!outerEl || typeof window === 'undefined') return undefined;

    let lastState = -1;
    let lastMappedIdx = -1;
    const syncFromScroll = () => {
      const rect = outerEl.getBoundingClientRect();
      const travel = Math.max(1, outerEl.offsetHeight - window.innerHeight);
      const raw = Math.max(0, Math.min(1, -rect.top / travel));
      const delta = raw - scrollTargetRef.current;
      scrollTargetRef.current = raw;
      scrollVelRef.current = Math.max(-1, Math.min(1, scrollVelRef.current + delta * 14));
      if (Math.abs(raw - lastState) > 0.002 || raw === 0 || raw === 1) {
        lastState = raw;
        setScrollProgress(raw);
      }
      const len = Math.max(1, listLenRef.current);
      const nextIdx = Math.min(len - 1, Math.max(0, Math.floor(raw * len)));
      if (nextIdx !== lastMappedIdx) {
        lastMappedIdx = nextIdx;
        activeIdxRef.current = nextIdx;
        setActiveIdx(nextIdx);
      }
    };

    syncFromScroll();
    window.addEventListener('scroll', syncFromScroll, { passive: true });
    window.addEventListener('resize', syncFromScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', syncFromScroll);
      window.removeEventListener('resize', syncFromScroll);
    };
  }, [isScrollMode]);

  useEffect(() => {
    const wrap = stageRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let disposed = false;
    const phi = (1 + Math.sqrt(5)) / 2;

    const initCards = (w: number, h: number) => {
      const minDim = Math.min(w, h);
      const baseOrbit = Math.max(100, minDim * 0.27);
      cardsRef.current = Array.from({ length: 10 }, (_, i) => {
        const ang = i * phi * 137.5 * (Math.PI / 180);
        const orbitR = baseOrbit * (0.58 + (i % 4) * 0.22);
        const scale = 0.72 + (i % 3) * 0.16;
        return {
          x: w * 0.5 + Math.cos(ang) * orbitR,
          y: h * 0.5 + Math.sin(ang) * orbitR,
          vx: 0,
          vy: 0,
          orbitR,
          angle: ang + Math.PI / 6,
          va: 0.0022 * (i % 2 === 0 ? 1 : -1),
          w: Math.round(72 * scale),
          h: Math.round(112 * scale),
          c: i % 2 === 0 ? PALETTE.terracotta : PALETTE.clay,
          label: String(i + 1).padStart(2, '0'),
        };
      });
    };

    const resize = () => {
      if (disposed) return;
      const w = Math.max(1, wrap.clientWidth);
      const h = Math.max(1, wrap.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      sizeRef.current = { w, h, dpr };
      canvas.width = Math.ceil(w * dpr);
      canvas.height = Math.ceil(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      if (cardsRef.current.length === 0) initCards(w, h);
      else {
        const baseOrbit = Math.max(100, Math.min(w, h) * 0.27);
        cardsRef.current.forEach((c, i) => {
          c.orbitR = baseOrbit * (0.58 + (i % 4) * 0.22);
        });
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = wrap.getBoundingClientRect();
      mouseRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top, active: true };
    };
    const onPointerLeave = () => {
      mouseRef.current.active = false;
    };

    wrap.addEventListener('pointermove', onPointerMove);
    wrap.addEventListener('pointerenter', onPointerMove);
    wrap.addEventListener('pointerleave', onPointerLeave);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);
    window.addEventListener('resize', resize);
    resize();

    let last = performance.now();
    const drawFrame = (now: number) => {
      if (disposed) return;
      const dt = Math.min((now - last) / 16, 1.5);
      last = now;
      const { w, h, dpr } = sizeRef.current;
      if (w <= 1 || h <= 1) return;

      const reduced = reducedRef.current;
      const scrollActive = isScrollModeRef.current;
      if (scrollActive) {
        if (reduced) {
          scrollSmoothRef.current = scrollTargetRef.current;
          scrollVelRef.current = 0;
        } else {
          scrollSmoothRef.current += (scrollTargetRef.current - scrollSmoothRef.current) * 0.14;
          scrollVelRef.current *= 0.9;
        }
      }
      const sp = scrollActive ? scrollSmoothRef.current : 0;
      const sv = scrollActive ? scrollVelRef.current : 0;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.strokeStyle = 'rgba(58, 52, 47, 0.1)';
      ctx.lineWidth = 1;
      const gx = w / phi + Math.sin(sp * Math.PI * 2) * 18;
      const gy = h / phi + (sp - 0.5) * 28;
      ctx.beginPath();
      ctx.moveTo(gx, 0); ctx.lineTo(gx, h);
      ctx.moveTo(w - gx, 0); ctx.lineTo(w - gx, h);
      ctx.moveTo(0, gy); ctx.lineTo(w, gy);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(200, 90, 50, 0.26)';
      ctx.lineWidth = 1.5 + Math.min(1.5, Math.abs(sv) * 3);
      ctx.beginPath();
      const spiralStart = sp * Math.PI * 1.4;
      ctx.arc(
        w * 0.5,
        h * 0.5,
        Math.min(w, h) * (0.34 + Math.sin(sp * Math.PI) * 0.05),
        spiralStart,
        spiralStart + Math.PI * (1.35 + sp * 0.55)
      );
      ctx.stroke();
      ctx.restore();

      const mx = mouseRef.current.x;
      const my = mouseRef.current.y;
      const sel = activeIdxRef.current;

      cardsRef.current.forEach((c, idx) => {
        const isSel = idx === sel % cardsRef.current.length;
        const focusBoost = isSel ? 1.15 : 1;
        const targetR = c.orbitR * (focusBoost + (scrollActive ? sp * 0.12 + Math.abs(sv) * 0.14 : 0));
        const renderAngle = c.angle + sp * Math.PI * 1.75;
        const targetX = w * 0.5 + Math.cos(renderAngle) * targetR;
        const targetY = h * 0.5 + Math.sin(renderAngle) * targetR * 0.78;

        if (!reduced) {
          c.vx += (targetX - c.x) * 0.018 + sv * 1.6 * (idx % 2 === 0 ? 1 : -1);
          c.vy += (targetY - c.y) * 0.018;
          c.angle += c.va * dt;
          if (mouseRef.current.active) {
            const ddx = mx - c.x;
            const ddy = my - c.y;
            const dist = Math.hypot(ddx, ddy) || 1;
            const force = Math.max(0, 220 - dist) / 220;
            c.vx -= (ddx / dist) * force * 1.6 * dt;
            c.vy -= (ddy / dist) * force * 1.6 * dt;
          }
          c.vx *= 0.88; c.vy *= 0.88;
          c.x += c.vx * dt; c.y += c.vy * dt;
        } else {
          c.x = targetX; c.y = targetY;
        }

        const halfW = c.w * 0.5;
        const halfH = c.h * 0.5;
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate((c.angle + sp * Math.PI * 0.6) * 0.35 + (idx % 2 === 0 ? -0.14 : 0.14));
        ctx.fillStyle = isSel ? 'rgba(200, 90, 50, 0.32)' : 'rgba(58, 52, 47, 0.16)';
        ctx.fillRect(-halfW + 6, -halfH + 6, c.w, c.h);
        ctx.fillStyle = isSel ? PALETTE.terracotta : PALETTE.ash;
        ctx.fillRect(-halfW, -halfH, c.w, c.h);
        ctx.fillStyle = isSel ? PALETTE.bg : c.c;
        ctx.globalAlpha = isSel ? 0.92 : 0.78;
        ctx.fillRect(-halfW + 7, -halfH + 7, c.w - 14, c.h * 0.52);
        ctx.globalAlpha = 1;
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = isSel ? 2 : 1.25;
        ctx.strokeRect(-halfW, -halfH, c.w, c.h);
        ctx.fillStyle = isSel ? PALETTE.bg : PALETTE.ink;
        ctx.font = 'bold 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillText(c.label, -halfW + 8, halfH - 10);
        ctx.restore();
      });
    };

    drawOnceRef.current = () => drawFrame(performance.now());
    const loop = (now: number) => {
      if (disposed) return;
      drawFrame(now);
      if (!reducedRef.current) rafRef.current = requestAnimationFrame(loop);
    };
    if (reducedRef.current) drawFrame(performance.now());
    else rafRef.current = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      drawOnceRef.current = null;
      cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      window.removeEventListener('resize', resize);
      wrap.removeEventListener('pointermove', onPointerMove);
      wrap.removeEventListener('pointerenter', onPointerMove);
      wrap.removeEventListener('pointerleave', onPointerLeave);
    };
  }, [isReduced]);

  useEffect(() => {
    if (isReduced) drawOnceRef.current?.();
  }, [safeIdx, scrollProgress, isReduced, isScrollMode]);

  const current = list[safeIdx];
  const scrollPct = Math.round(scrollProgress * 100);
  const canOpen = Boolean(onSelectUser && items?.length);

  return (
    <section
      ref={outerRef}
      className={[
        'relative w-full bg-[#EAE8E3] text-[#3A342F] overflow-x-clip',
        isScrollMode ? 'lg:min-h-[300vh]' : 'min-h-[680px]',
        className,
      ].filter(Boolean).join(' ')}
      aria-label={ariaLabel}
      role="region"
      tabIndex={-1}
      data-preview-ready="true"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
          e.preventDefault();
          selectPlate(safeIdx + 1);
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
          e.preventDefault();
          selectPlate(safeIdx - 1);
        }
      }}
    >
      <div
        ref={stageRef}
        className={
          isScrollMode
            ? 'relative min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[640px] w-full overflow-x-clip lg:overflow-hidden flex flex-col justify-between gap-4 p-4 sm:p-6 md:p-10'
            : 'relative w-full min-h-[680px] flex flex-col justify-between gap-4 p-4 sm:p-6 md:p-10'
        }
      >
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block z-0 pointer-events-none" aria-hidden="true" />

        {/* Top metadata bar */}
        <div className="relative z-10 pointer-events-none flex flex-wrap items-center justify-between gap-2.5">
          <span className="inline-block px-3.5 py-1 rounded-full bg-[#EAE8E3]/92 text-[#A63A1B] text-[11px] font-mono font-bold tracking-[0.2em] uppercase border border-[#C85A32]/35">
            All Problems (Practice + Contest) · Top 10 Weekly
          </span>

          {isScrollMode && (
            <div className="hidden lg:flex items-center gap-3 px-3.5 py-1.5 rounded-full bg-[#EAE8E3]/92 border border-[#3A342F]/20 backdrop-blur-xs">
              <span className="text-[11px] font-mono font-bold uppercase tracking-[0.2em] text-[#A63A1B]">
                Scroll · {String(scrollPct).padStart(2, '0')}%
              </span>
              <div className="w-20 h-[2px] bg-[#3A342F]/15 overflow-hidden rounded-full">
                <div className="h-full bg-[#C85A32] transition-[width] duration-75" style={{ width: `${scrollPct}%` }} />
              </div>
              <span className="text-[11px] font-mono uppercase tracking-[0.16em] text-[#3A342F]/80">
                {String(safeIdx + 1).padStart(2, '0')}/{String(list.length).padStart(2, '0')}
              </span>
            </div>
          )}

          <span className="px-3 py-1 rounded-full bg-[#EAE8E3]/92 border border-[#3A342F]/20 text-[11px] font-mono uppercase tracking-[0.16em] text-[#3A342F]">
            Rank #{safeIdx + 1} · All 5 Platforms
          </span>
        </div>

        {/* Center focal display: Student Name + Total Weekly Questions */}
        <div
          className="relative z-10 my-auto flex flex-col items-center justify-center pointer-events-none px-1 sm:px-4 py-4"
          style={
            isScrollMode && !isReduced
              ? { transform: `translate3d(0, ${(scrollProgress - 0.5) * -14}px, 0)` }
              : undefined
          }
        >
          <button
            type="button"
            disabled={!canOpen}
            onClick={() => canOpen && onSelectUser?.(current.name)}
            className={`pointer-events-auto rounded-3xl bg-[#EAE8E3]/88 backdrop-blur-xs border border-[#3A342F]/18 px-6 py-6 sm:px-10 sm:py-8 shadow-[0_18px_45px_rgba(58,52,47,0.1)] text-center max-w-2xl w-full ${canOpen ? 'cursor-pointer' : 'cursor-default'}`}
          >
            <span className="block font-mono text-[11px] font-bold uppercase tracking-[0.22em] text-[#A63A1B] mb-2">
              Rank #{safeIdx + 1} of {list.length} · All Problems (Practice + Contest)
            </span>
            <h2
              className="text-center text-[#3A342F] font-serif tracking-tighter leading-none break-words"
              style={{ fontSize: 'clamp(1.9rem, 5vw, 4rem)', lineHeight: 0.96, letterSpacing: '-0.03em' }}
            >
              {current.name}
            </h2>
            <div
              className="mt-3 font-black tracking-tight tabular-nums leading-none"
              style={{ fontSize: 'clamp(1.8rem, 4.4vw, 3.3rem)', color: '#B84A24' }}
            >
              {current.weekly_solved} {current.weekly_solved === 1 ? 'Question' : 'Questions'}
            </div>
            <p className="mt-3 max-w-lg mx-auto text-center text-[#3A342F]/80 font-sans tracking-wide text-xs sm:text-sm">
              Total questions solved this week including practice and contests (all-time: {current.lifetime_solved.toLocaleString()}).
              {canOpen ? ' Click to open profile.' : ''}
            </p>
          </button>
        </div>

        {/* Bottom Top 10 reel (desktop: scroll-scrubbed horizontal ribbon; phone/iPad: zero side-scroll grid) */}
        <div className="relative z-20 w-full lg:overflow-hidden py-2 pointer-events-auto" role="tablist" aria-label="Top 10 weekly question solvers">
          <div className="grid grid-cols-2 sm:grid-cols-5 lg:hidden gap-2 px-0.5 pb-1">
            {list.map((person, idx) => {
              const active = idx === safeIdx;
              return (
                <button
                  key={`${person.id}-${idx}`}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => {
                    selectPlate(idx);
                    if (canOpen) onSelectUser?.(person.name);
                  }}
                  className={`min-w-0 text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#C85A32] text-[#FFFDF9] border-[#3A342F] shadow-[3px_3px_0_0_#3A342F]'
                      : 'bg-[#EAE8E3]/94 text-[#3A342F] border-[#3A342F]/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px] tracking-wider opacity-85">
                    <span>#{String(idx + 1).padStart(2, '0')}</span>
                    <span className="font-bold tabular-nums">{person.weekly_solved}</span>
                  </div>
                  <div className="mt-0.5 font-serif text-xs sm:text-sm font-bold leading-tight truncate">{person.name}</div>
                  <div className={`mt-0.5 text-[10px] font-mono truncate ${active ? 'text-[#FFFDF9]/90' : 'text-[#3A342F]/75'}`}>
                    {person.weekly_solved} this week (all)
                  </div>
                </button>
              );
            })}
          </div>

          <div className="hidden lg:block w-full">
            <div style={{ transform: `translate3d(${scrollProgress * 100}%, 0, 0)` }} className="w-full">
              <div
                style={{ transform: `translate3d(${-scrollProgress * 100}%, 0, 0)` }}
                className="inline-flex min-w-full w-max items-stretch gap-4 px-1"
              >
                {list.map((person, idx) => {
                  const active = idx === safeIdx;
                  const dist = Math.abs(scrollProgress * Math.max(0, list.length - 1) - idx);
                  const tilt = isReduced ? 0 : (idx - scrollProgress * Math.max(0, list.length - 1)) * 1.1;
                  return (
                    <button
                      key={`${person.id}-${idx}`}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        selectPlate(idx);
                        if (canOpen) onSelectUser?.(person.name);
                      }}
                      className={`w-[215px] shrink-0 text-left px-4 py-3 rounded-xl border transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C85A32] ${
                        active
                          ? 'bg-[#C85A32] text-[#FFFDF9] border-[#3A342F] shadow-[5px_5px_0_0_#3A342F]'
                          : 'bg-[#EAE8E3]/94 text-[#3A342F] border-[#3A342F]/25 hover:border-[#C85A32]'
                      }`}
                      style={
                        isReduced
                          ? undefined
                          : { transform: `translate3d(0, ${active ? -6 : Math.min(8, dist * 2.5)}px, 0) rotate(${tilt}deg)` }
                      }
                    >
                      <div className="flex items-center justify-between gap-2 font-mono text-[10px] tracking-widest opacity-85">
                        <span>RANK {String(idx + 1).padStart(2, '0')}</span>
                        <span className="font-bold tabular-nums">{person.weekly_solved}</span>
                      </div>
                      <div className="mt-1 font-serif text-base font-bold leading-tight truncate">{person.name}</div>
                      <div className={`mt-1 text-[11px] font-mono ${active ? 'text-[#FFFDF9]/90' : 'text-[#3A342F]/75'}`}>
                        {person.weekly_solved} this week · {person.lifetime_solved.toLocaleString()} all-time
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default COMP_076_AsymmetricCompositions;
