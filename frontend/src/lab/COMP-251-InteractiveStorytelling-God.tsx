import React, { useCallback, useEffect, useRef, useState } from 'react';

/* -------------------------------------------------------------
   COMP-251 — InteractiveStorytellingTypography
   Clip-path narrative choreography + kinetic word emphasis +
   magnetic pointer particle ribbon + interactive scrub/replay.
   Zero props required; mounts standalone for live showcase.
   ------------------------------------------------------------- */

type StoryProps = {
  story?: string[];
  labels?: string[];
  onReady?: () => void;
  onWordClick?: (idx: number) => void;
  className?: string;
};

// <----INSERT YOUR TYPOGRAPHY / COPY----->
export default function COMP052InteractiveStorytellingGod({
  story = ['ONCE', 'UPON', 'A', 'LUMINOUS', 'GRID', 'THE', 'TYPE', 'MOVED', 'ALONE'],
  labels,
  onReady,
  onWordClick,
  className = '',
}: StoryProps) {
  const containerRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const targetRef = useRef({ x: -9999, y: -9999, moved: false });

  // Start at word 1 when opening (users can click any word or replay sequence)
  const [focusCount, setFocusCount] = useState<number>(1);
  const [phase] = useState<'idle' | 'loading' | 'error' | 'empty'>('idle');
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    onReady?.();
  }, [onReady]);

  // Ambient + pointer-reactive Canvas 2D narrative ribbon trail
  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container || phase !== 'idle') return undefined;
    // <----INSERT YOUR SHADER / VISUAL EFFECT----->
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let disposed = false;
    let raf = 0;
    let width = Math.max(container.clientWidth, 1);
    let height = Math.max(container.clientHeight, 1);

    const resize = () => {
      width = Math.max(container.clientWidth, 1);
      height = Math.max(container.clientHeight, 1);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * dpr;
      canvas.height = height * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(container);
    window.addEventListener('resize', resize);

    const seeds = Array.from({ length: 34 }, (_, idx) => ({
      x: (idx / 34) * width,
      y: height * 0.5 + Math.sin(idx * 0.45) * 90,
      vx: (Math.random() - 0.5) * 0.5,
      vy: (Math.random() - 0.5) * 0.5,
      r: 1.5 + (idx % 3),
    }));

    const trails: Array<{ x: number; y: number; vx: number; vy: number; life: number }> = [];
    let time = 0;

    const animate = () => {
      if (disposed) return;
      time += 0.018;
      ctx.clearRect(0, 0, width, height);

      // Flowing narrative baseline wave
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.22)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let x = 0; x <= width; x += 18) {
        const y =
          height * 0.52 +
          Math.sin(x * 0.008 + time) * 44 +
          Math.cos(x * 0.015 - time * 0.6) * 20;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // Ambient drifting story particles
      for (let i = 0; i < seeds.length; i++) {
        const s = seeds[i];
        if (!reducedMotion) {
          s.x += s.vx + Math.cos(time + i) * 0.25;
          s.y += s.vy + Math.sin(time * 0.8 + i) * 0.25;
          if (s.x < 0) s.x = width;
          if (s.x > width) s.x = 0;
          if (s.y < 0) s.y = height;
          if (s.y > height) s.y = 0;
        }
        ctx.fillStyle = i % 2 === 0 ? 'rgba(245, 158, 11, 0.45)' : 'rgba(251, 113, 133, 0.45)';
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Pointer ribbon bursts (only emit when cursor moves)
      const mx = targetRef.current.x;
      const my = targetRef.current.y;
      if (targetRef.current.moved && mx > -100 && !reducedMotion) {
        targetRef.current.moved = false;
        trails.push({
          x: mx,
          y: my,
          vx: (Math.random() - 0.5) * 1.8,
          vy: (Math.random() - 0.5) * 1.8,
          life: 0,
        });
      }

      for (let i = trails.length - 1; i >= 0; i--) {
        const t = trails[i];
        t.x += t.vx;
        t.y += t.vy;
        t.life += 1;
        if (t.life > 38) {
          trails.splice(i, 1);
          continue;
        }
        const alpha = 1 - t.life / 38;
        ctx.strokeStyle = `rgba(251, 113, 133, ${alpha * 0.7})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(t.x, t.y);
        ctx.lineTo(t.x + t.vx * 5, t.y + t.vy * 5);
        ctx.stroke();
      }

      if (!reducedMotion && !disposed) {
        raf = requestAnimationFrame(animate);
      }
    };

    animate();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', resize);
    };
  }, [phase, reducedMotion]);

  const replaySequence = useCallback(() => {
    if (reducedMotion) {
      setFocusCount(story.length);
      return;
    }
    setFocusCount(1);
  }, [reducedMotion, story.length]);

  useEffect(() => {
    setFocusCount((c) => Math.min(c, Math.max(1, story.length)));
  }, [story.length]);

  useEffect(() => {
    if (reducedMotion || focusCount >= story.length) return undefined;
    const timer = window.setTimeout(() => {
      setFocusCount((c) => Math.min(c + 1, story.length));
    }, 500);
    return () => window.clearTimeout(timer);
  }, [focusCount, story.length, reducedMotion]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return;
    targetRef.current.x = e.clientX - rect.left;
    targetRef.current.y = e.clientY - rect.top;
    targetRef.current.moved = true;
  }, []);

  const handlePointerLeave = useCallback(() => {
    targetRef.current.x = -9999;
    targetRef.current.y = -9999;
    targetRef.current.moved = false;
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      if (e.key === 'ArrowRight') setFocusCount((c) => Math.min(c + 1, story.length));
      if (e.key === 'ArrowLeft') setFocusCount((c) => Math.max(c - 1, 1));
    },
    [story.length]
  );

  return (
    <section
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onKeyDown={handleKeyDown}
      className={`relative w-full min-h-screen bg-[#110c18] text-[#f6efe4] overflow-hidden flex flex-col justify-between focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] ${className}`}
      role="region"
      aria-label="Weekly leaderboard highlights"
      tabIndex={0}
    >
      {/* Full-stage Canvas 2D kinetic narrative field */}
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full z-0 block" aria-hidden="true" />

      {/* Top narrative header */}
      <header className="relative z-10 pointer-events-none flex items-center justify-between px-6 md:px-12 pt-7 pb-4 border-b border-[#f6efe4]/10 font-mono text-[11px] tracking-[0.25em] uppercase">
        <span className="text-[#f59e0b]">WEEKLY HIGHLIGHTS</span>
        <button
          type="button"
          onClick={replaySequence}
          className="pointer-events-auto px-3 py-1 rounded-full border border-[#f59e0b]/50 text-[#f59e0b] text-[10px] tracking-widest uppercase hover:bg-[#f59e0b]/15 transition-colors cursor-pointer"
        >
          Replay Sequence
        </button>
      </header>

      {/* Main kinetic story grid */}
      <div className="relative z-10 pointer-events-none flex-1 flex flex-col items-center justify-center px-4 sm:px-6 md:px-14 py-10 sm:py-12">
        <div className="w-full max-w-5xl flex flex-wrap items-start gap-x-5 sm:gap-x-8 gap-y-5 sm:gap-y-8">
          {story.map((word, i) => {
            const isRevealed = i < focusCount;
            const isEmphasis = i === 3 || i === 8;
            const isClickableWinner = Boolean(onWordClick) && i <= 2;
            const caption = labels?.[i];
            return (
              <button
                key={`${word}-${i}`}
                type="button"
                onClick={() => {
                  setFocusCount(i + 1);
                  if (isClickableWinner) onWordClick?.(i);
                }}
                className={`pointer-events-auto inline-flex flex-col items-start text-left transition-all duration-[667ms] bg-transparent border-none p-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f59e0b] ${isClickableWinner ? 'cursor-pointer' : 'cursor-default'}`}
                style={{
                  clipPath: isRevealed ? 'inset(0 0% 0 0)' : 'inset(0 0 100% 0)',
                  opacity: isRevealed ? 1 : 0.22,
                  transform: isRevealed ? 'translateY(0)' : 'translateY(14px)',
                  letterSpacing: isRevealed ? '-0.02em' : '0.1em',
                }}
              >
                <span
                  className={`text-3xl sm:text-5xl md:text-6xl font-black uppercase leading-none break-words ${
                    isEmphasis
                      ? 'text-[#f59e0b] drop-shadow-[0_0_24px_rgba(245,158,11,0.35)]'
                      : i === 6
                        ? 'text-[#fb7185]'
                        : 'text-[#f6efe4]'
                  }`}
                >
                  {word}
                </span>
                {caption && (
                  <span className="mt-2 font-mono text-[10px] sm:text-[11px] font-medium tracking-[0.18em] uppercase text-[#d6c9b8]/80 leading-snug">
                    {caption}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Minimal progress indicator */}
        <div className="pointer-events-auto mt-12 w-full max-w-5xl flex items-center justify-between gap-4 pt-6">
          <span className="font-mono text-xs text-[#f59e0b] tracking-[0.2em] uppercase">
            HIGHLIGHT {Math.min(focusCount, story.length)} OF {story.length}
          </span>
          <span className="font-mono text-[10px] text-[#d6c9b8]/60 tracking-[0.2em] uppercase">
            CLICK ANY STAT TO REVEAL · TOP 3 OPEN PROFILES
          </span>
        </div>
      </div>
    </section>
  );
}

COMP052InteractiveStorytellingGod.displayName = 'COMP052InteractiveStorytellingGod';
