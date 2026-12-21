import * as React from 'react';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

/**
 * COMP-012 InteractiveStorytelling
 * Palette: Botanical Deep Green (#0B1712) / Mist (#E8EFEA) / Leaf (#8FD694)
 * Techniques: Canvas 2D verlet fluid leaf field, scroll-driven chapter narrative navigator,
 * interactive SVG botanical growth rings + turbulence filter, full keyboard ARIA.
 * Zero-prop standalone mount — full interactive visuals at frame 0.
 */
export interface COMP_012_Chapter {
  id: string;
  num: string;
  title: string;
  motif: string;
  body: string;
  badge?: string;
}

export interface COMP_012_InteractiveStorytellingProps {
  heading?: string;
  subheading?: string;
  ctaLabel?: string;
  chapters?: readonly COMP_012_Chapter[];
  reducedMotion?: boolean;
  onSelectChapter?: (idx: number) => void;
}

// <----INSERT YOUR CARD DESIGN----->
const CHAPTERS = [
  {
    id: 'codeforces',
    num: '01',
    title: 'Codeforces',
    motif: 'Div 1–4 rating delta & solves',
    body: 'Track every rated Codeforces round across the Sunday-to-Sunday window: unique OK problems, rookies, and net climb.',
  },
  {
    id: 'leetcode',
    num: '02',
    title: 'LeetCode',
    motif: 'Weekly & Biweekly speed',
    body: 'Contest problem counts and live rating trajectories pulled directly from LeetCode ranking history.',
  },
  {
    id: 'codechef',
    num: '03',
    title: 'CodeChef',
    motif: 'Starters & Cook-Off climbs',
    body: 'Real-time rated history tracking every Starters jump and first-time rated debut.',
  },
  {
    id: 'atcoder',
    num: '04',
    title: 'AtCoder',
    motif: 'ABC, ARC & AGC precision',
    body: 'Japanese algorithmic contests converted cleanly to IST with full rated performance tracking.',
  },
  {
    id: 'hackerrank',
    num: '05',
    title: 'HackerRank',
    motif: 'Algorithms & Math Elo',
    body: 'Category-by-category Elo history merged cleanly into your weekly platform-level standings.',
  },
] as const;

// <----INSERT YOUR TYPOGRAPHY / COPY----->
export function COMP_012_InteractiveStorytelling({
  heading = 'THE BOTANICAL NARRATIVE',
  subheading = 'An interactive storytelling field where chapters bloom in real time. Navigate the story with your keyboard or pointer.',
  ctaLabel = 'Begin the story',
  chapters = CHAPTERS,
  reducedMotion = false,
  onSelectChapter,
}: COMP_012_InteractiveStorytellingProps = {}) {
  const chapterList: readonly COMP_012_Chapter[] = chapters.length ? chapters : CHAPTERS;
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const containerRef = React.useRef<HTMLElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);

  const isScrollMode = useInteractionMode() === 'scroll';
  const scrollProgress = useScrollProgress(containerRef, isScrollMode);
  const scrollRef = React.useRef(0);
  scrollRef.current = scrollProgress;
  const isScrollModeRef = React.useRef(isScrollMode);
  isScrollModeRef.current = isScrollMode;

  const [activeIndex, setActiveIndex] = React.useState(0);
  const safeActiveIdx = Math.min(activeIndex, chapterList.length - 1);
  const [reveal, setReveal] = React.useState<number>(chapterList[0].body.length);
  const activeChapterRef = React.useRef(0);

  const isReducedMotion = React.useMemo(
    () =>
      reducedMotion ||
      (typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches),
    [reducedMotion]
  );

  React.useEffect(() => {
    activeChapterRef.current = safeActiveIdx;
  }, [safeActiveIdx]);

  React.useEffect(() => {
    if (activeIndex >= chapterList.length) {
      setActiveIndex(Math.max(0, chapterList.length - 1));
    }
  }, [activeIndex, chapterList.length]);

  React.useEffect(() => {
    if (!isScrollMode) return;
    const nextIdx = Math.min(chapterList.length - 1, Math.floor(scrollProgress * chapterList.length));
    setActiveIndex(nextIdx);
    setReveal(chapterList[nextIdx].body.length);
  }, [isScrollMode, scrollProgress, chapterList]);

  // ---- Canvas 2D verlet fluid leaf field ----
  React.useEffect(() => {
    const container = stageRef.current || containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    // <----INSERT YOUR SHADER / VISUAL EFFECT----->
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let disposed = false;
    let rafId = 0;
    let w = container.clientWidth || 1280;
    let h = container.clientHeight || 720;

    interface LeafParticle {
      x: number;
      y: number;
      vx: number;
      vy: number;
      ax: number;
      ay: number;
      angle: number;
      spin: number;
      size: number;
      phase: number;
      alpha: number;
    }

    const leaves: LeafParticle[] = [];
    const leafCount = 46;
    for (let i = 0; i < leafCount; i++) {
      leaves.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: (Math.random() - 0.5) * 0.25,
        vy: 0.2 + Math.random() * 0.3,
        ax: 0,
        ay: 0,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 0.025,
        size: 6 + (i % 5) * 3,
        phase: (i / leafCount) * Math.PI * 2,
        alpha: 0.32 + (i % 4) * 0.14,
      });
    }

    const resize = () => {
      if (disposed) return;
      const r = container.getBoundingClientRect();
      w = r.width || container.clientWidth || 1280;
      h = r.height || container.clientHeight || 720;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(w * dpr);
      canvas.height = Math.floor(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);
    window.addEventListener('resize', resize);

    let mx = -1000;
    let my = -1000;
    const onPointerMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      mx = e.clientX - rect.left;
      my = e.clientY - rect.top;
    };
    const onPointerLeave = () => {
      mx = -1000;
      my = -1000;
    };
    container.addEventListener('pointermove', onPointerMove, { passive: true });
    container.addEventListener('pointerleave', onPointerLeave);

    let lastScroll = 0;
    const start = performance.now();
    const draw = () => {
      if (disposed) return;
      const t = isReducedMotion ? 0 : (performance.now() - start) * 0.001;
      const sp = isScrollModeRef.current ? scrollRef.current : 0;
      const scrollDelta = Math.max(-0.06, Math.min(0.06, sp - lastScroll));
      lastScroll += (sp - lastScroll) * 0.25;
      const chapterBoost = 1 + activeChapterRef.current * 0.14 + sp * 0.85;
      ctx.clearRect(0, 0, w, h);

      for (const leaf of leaves) {
        if (!isReducedMotion) {
          const dx = leaf.x - mx;
          const dy = leaf.y - my;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 160) {
            const f = (160 - dist) / 160;
            leaf.ax += (dx / dist) * f * 0.45;
            leaf.ay += (dy / dist) * f * 0.45;
          }

          leaf.ax += Math.sin(t * 0.7 + leaf.phase + sp * 6) * 0.015 * chapterBoost + scrollDelta * 1.4;
          leaf.ay += 0.018 + Math.cos(t * 0.45 + leaf.phase + sp * 4) * 0.01 - scrollDelta * 2.4;

          leaf.vx = Math.max(-4, Math.min(4, (leaf.vx + leaf.ax) * 0.96));
          leaf.vy = Math.max(-4, Math.min(4, (leaf.vy + leaf.ay) * 0.96));
          leaf.x += leaf.vx;
          leaf.y += leaf.vy;
          leaf.ax *= 0.85;
          leaf.ay *= 0.85;

          if (leaf.y > h + 24) {
            leaf.y = -24;
            leaf.x = Math.random() * w;
            leaf.vy = 0.25;
          } else if (leaf.y < -24) {
            leaf.y = h + 24;
            leaf.x = Math.random() * w;
            leaf.vy = -0.35;
          }
          if (leaf.x > w + 24) leaf.x = -24;
          if (leaf.x < -24) leaf.x = w + 24;
          leaf.angle += leaf.spin;
        }

        // Crisp pointed botanical leaf silhouette (no per-frame gradient allocation)
        const s = leaf.size * (1 + sp * 0.18);
        const alphaBoost = Math.min(0.88, leaf.alpha + sp * 0.16);
        ctx.save();
        ctx.translate(leaf.x, leaf.y);
        ctx.rotate(leaf.angle);
        ctx.fillStyle = `rgba(143, 214, 148, ${alphaBoost})`;
        ctx.beginPath();
        ctx.moveTo(-s, 0);
        ctx.quadraticCurveTo(0, -s * 0.58, s, 0);
        ctx.quadraticCurveTo(0, s * 0.58, -s, 0);
        ctx.fill();

        ctx.strokeStyle = `rgba(232, 239, 234, ${leaf.alpha * 0.65})`;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(-s * 0.85, 0);
        ctx.lineTo(s * 0.85, 0);
        ctx.stroke();
        ctx.restore();
      }

      if (!isReducedMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };
    draw();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      container.removeEventListener('pointermove', onPointerMove);
      container.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', resize);
    };
  }, [isReducedMotion]);

  // Smooth typewriter progression when switching chapters (chapter 0 mounts complete at frame 0)
  const selectChapter = React.useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(chapterList.length - 1, idx));
      setActiveIndex(clamped);
      if (clamped !== safeActiveIdx) {
        setReveal(isReducedMotion ? chapterList[clamped].body.length : 0);
      }
    },
    [isReducedMotion, chapterList, safeActiveIdx]
  );

  React.useEffect(() => {
    const targetLen = (chapterList[safeActiveIdx] ?? chapterList[0]).body.length;
    if (isReducedMotion) {
      setReveal(targetLen);
      return undefined;
    }

    const interval = window.setInterval(() => {
      setReveal((prev) => {
        if (prev >= targetLen) {
          window.clearInterval(interval);
          return prev;
        }
        return Math.min(targetLen, prev + 2);
      });
    }, 24);
    return () => window.clearInterval(interval);
  }, [safeActiveIdx, isReducedMotion, chapterList]);

  const handlePrev = () => {
    selectChapter(activeIndex === 0 ? chapterList.length - 1 : activeIndex - 1);
  };
  const handleNext = () => {
    selectChapter(activeIndex === chapterList.length - 1 ? 0 : activeIndex + 1);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      handlePrev();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      handleNext();
    }
  };

  const chapter = chapterList[safeActiveIdx] ?? chapterList[0];
  const chapterTotal = String(chapterList.length).padStart(2, '0');
  const visibleBody = chapter.body.slice(0, reveal);
  const scrollPct = Math.round(scrollProgress * 100);

  return (
    <section
      ref={containerRef}
      className={`relative isolate w-full ${isScrollMode ? 'min-h-[280vh] overflow-x-clip' : 'min-h-screen overflow-hidden flex items-center'} bg-[#0B1712] text-[#E8EFEA] selection:bg-[#8FD694] selection:text-[#0B1712]`}
      aria-label="First-contest debuts"
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="region"
      aria-roledescription="storytelling field"
    >
      <div
        ref={stageRef}
        className={
          isScrollMode
            ? 'sticky top-0 h-screen min-h-[600px] w-full overflow-hidden flex items-center'
            : 'relative w-full min-h-screen flex items-center'
        }
      >
      {/* Hidden SVG foliage distortion filter */}
      <svg width="0" height="0" className="absolute pointer-events-none" aria-hidden="true">
        <defs>
          <filter id="comp012-foliage" x="-10%" y="-10%" width="120%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.008" numOctaves="2" result="noise" seed={activeIndex + 1} />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="4" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      {/* Canvas 2D verlet leaf field */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 block w-full h-full pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full mx-auto max-w-[1200px] px-6 lg:px-12 py-12 lg:py-16">
        {isScrollMode && (
          <div className="mb-5 flex items-center gap-3">
            <div className="h-[2px] flex-1 bg-[#8FD694]/20 overflow-hidden rounded-full">
              <div className="h-full bg-[#8FD694]" style={{ width: `${scrollPct}%` }} />
            </div>
            <span className="text-[11px] font-mono font-bold tracking-[0.22em] uppercase text-[#8FD694]">
              SCROLL STORY · {String(scrollPct).padStart(2, '0')}%
            </span>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#8FD694]/25 pb-6 mb-10">
          <div>
            <span className="inline-block text-[#8FD694] text-xs font-mono font-bold uppercase tracking-[0.25em] mb-2">
              CHAPTER {chapter.num} / {chapterTotal} · {chapter.motif}
            </span>
            <h1
              className="font-serif font-bold tracking-tight text-[#E8EFEA]"
              style={{
                fontSize: 'clamp(2rem, 5vw, 4rem)',
                lineHeight: 0.96,
                letterSpacing: '-0.03em',
                fontFamily: 'ui-serif, "Playfair Display", Georgia, serif',
              }}
            >
              {heading}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrev}
              className="w-11 h-11 border border-[#8FD694]/50 bg-[#0B1712]/80 text-[#E8EFEA] hover:bg-[#8FD694] hover:text-[#0B1712] transition-colors flex items-center justify-center font-mono text-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FD694]"
              aria-label="Previous chapter"
            >
              ←
            </button>
            <button
              type="button"
              onClick={handleNext}
              className="w-11 h-11 border border-[#8FD694]/50 bg-[#0B1712]/80 text-[#E8EFEA] hover:bg-[#8FD694] hover:text-[#0B1712] transition-colors flex items-center justify-center font-mono text-lg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FD694]"
              aria-label="Next chapter"
            >
              →
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          <div className="lg:col-span-7 space-y-6">
            <h2
              className="font-serif font-bold text-[#8FD694] tracking-tight italic"
              style={{
                fontSize: 'clamp(1.75rem, 3.8vw, 3rem)',
                lineHeight: 1.05,
                fontFamily: 'ui-serif, "Playfair Display", Georgia, serif',
              }}
            >
              {onSelectChapter ? (
                <button
                  type="button"
                  onClick={() => onSelectChapter(activeIndex)}
                  className="text-left cursor-pointer bg-transparent border-none p-0 text-inherit font-inherit italic"
                >
                  {chapter.title}
                </button>
              ) : chapter.title}
            </h2>

            <div className="inline-flex items-center px-3 py-1 border border-[#8FD694]/60 bg-[#8FD694]/15 font-mono text-xs font-bold uppercase tracking-wider text-[#E8EFEA]">
              {chapter.motif}
            </div>

            <p
              className="text-[#E8EFEA]/95 leading-relaxed font-normal max-w-[46ch] min-h-[4.5rem]"
              style={{ fontSize: 'clamp(1.05rem, 1.55vw, 1.32rem)' }}
            >
              {visibleBody}
              {reveal < chapter.body.length && (
                <span className="inline-block ml-0.5 text-[#8FD694] animate-pulse" aria-hidden="true">
                  ▋
                </span>
              )}
            </p>

            <p className="text-sm text-[#E8EFEA]/90 leading-relaxed max-w-[52ch]">
              {subheading}
            </p>

            <div className="pt-4 flex flex-wrap items-center gap-6">
              <button
                type="button"
                onClick={handleNext}
                className="inline-flex items-center gap-3 px-8 py-4 border border-[#8FD694] bg-[#8FD694] text-[#0B1712] font-mono text-sm font-bold uppercase tracking-widest hover:bg-[#E8EFEA] hover:border-[#E8EFEA] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8EFEA] cursor-pointer"
                aria-label={activeIndex === 0 ? ctaLabel : 'Advance to next chapter'}
              >
                <span>{activeIndex === 0 ? ctaLabel : 'Next chapter'}</span>
                <span aria-hidden="true">→</span>
              </button>
              {onSelectChapter && (
                <button
                  type="button"
                  onClick={() => onSelectChapter(activeIndex)}
                  className="inline-flex items-center gap-2 px-5 py-4 border border-[#8FD694]/60 bg-[#0B1712]/80 text-[#E8EFEA] font-mono text-xs font-bold uppercase tracking-widest hover:border-[#8FD694] hover:text-[#8FD694] transition-colors cursor-pointer"
                >
                  Open Profile
                </button>
              )}
              <p className="text-[#8FD694]/85 text-xs font-mono uppercase tracking-wider">
                Navigate with ← → or ↑ ↓
              </p>
            </div>
          </div>

          {/* Rookie Debuts List */}
          <div className="lg:col-span-5 bg-[#0E1E17]/85 backdrop-blur-sm border border-[#8FD694]/30 p-6 sm:p-8">
            <div className="flex items-center justify-between mb-5">
              <span className="text-[#8FD694] text-xs font-mono font-bold uppercase tracking-widest">
                Top Debuts by Rating Gain
              </span>
              <span className="text-xs font-mono text-[#E8EFEA]/75">
                {chapter.num} / {chapterTotal}
              </span>
            </div>

            <div className="flex items-center justify-center py-4">
              <svg
                viewBox="0 0 180 180"
                className="w-40 h-40 transition-transform duration-150"
                aria-hidden="true"
                style={{
                  filter: !isReducedMotion ? 'url(#comp012-foliage)' : undefined,
                  transform: isScrollMode && !isReducedMotion ? `rotate(${(scrollProgress * 72).toFixed(1)}deg) scale(${(0.95 + scrollProgress * 0.14).toFixed(3)})` : undefined,
                }}
              >
                {chapterList.map((ch, idx) => {
                  const radius = 22 + idx * 14;
                  const unlocked = idx <= activeIndex;
                  const current = idx === activeIndex;
                  return (
                    <circle
                      key={ch.id}
                      cx="90"
                      cy="90"
                      r={radius}
                      fill="none"
                      stroke={current ? '#E8EFEA' : unlocked ? '#8FD694' : 'rgba(143, 214, 148, 0.22)'}
                      strokeWidth={current ? 2.5 : 1.3}
                      strokeDasharray={current ? undefined : '4 3'}
                    />
                  );
                })}
                <circle cx="90" cy="90" r="6" fill="#8FD694" />
              </svg>
            </div>

            <ul className="mt-4 space-y-2" role="tablist" aria-label="Story chapters">
              {chapterList.map((ch, idx) => {
                const isSelected = idx === activeIndex;
                return (
                  <li key={ch.id}>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={isSelected}
                      onClick={() => {
                        selectChapter(idx);
                        onSelectChapter?.(idx);
                      }}
                      className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-left text-xs font-mono transition-colors border-l-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8FD694] ${
                        isSelected
                          ? 'border-[#8FD694] bg-[#8FD694]/18 text-[#E8EFEA] font-semibold'
                          : 'border-transparent text-[#E8EFEA]/85 hover:text-[#E8EFEA] hover:border-[#8FD694]/50'
                      }`}
                    >
                      <span className="truncate">{ch.num} · {ch.title}</span>
                      <span className="text-[11px] font-bold text-[#8FD694] whitespace-nowrap shrink-0 tabular-nums">
                        {ch.badge ?? (isSelected ? 'ACTIVE' : 'READ')}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      </div>
      </div>
    </section>
  );
}

export default COMP_012_InteractiveStorytelling;
