import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useReducedMotion } from '../motion/useReducedMotion';

/**
 * COMP-095 — Generative & Procedural Visuals
 * Visual world: Botanical Deep Green #0b1712 / Sage #8fd694 / Dew #e8efea
 * Technique: Scroll & wheel reactive Canvas 2D spring-anchored Verlet botanical fabric mesh
 * with organic flow strata, pointer parting force, and zero per-frame gradient allocations.
 */

export interface COMP095Stratum {
  id: string;
  title: string;
  preset: MeshPreset;
  detail: string;
}

interface COMP095Props {
  className?: string;
  height?: number;
  speed?: number;
  strata?: COMP095Stratum[];
  onSelectStratum?: (idx: number) => void;
}

type MeshPreset = 'canopy' | 'spore' | 'tide';

// <----INSERT YOUR CUSTOM CONTENT / INPUT----->
const STRATA: Array<{ id: string; title: string; preset: MeshPreset; detail: string }> = [
  {
    id: '01',
    title: 'Codeforces Field',
    preset: 'canopy',
    detail: '176 live Verlet nodes parting beneath your cursor — visualizing Div 1–4 rating tension.',
  },
  {
    id: '02',
    title: 'LeetCode Drift',
    preset: 'spore',
    detail: 'Weekly & Biweekly speed contests mapped onto reactive cellular drift.',
  },
  {
    id: '03',
    title: 'CodeChef Tide',
    preset: 'tide',
    detail: 'Starters waves sweeping across every connected handle in the Sunday → Sunday cohort.',
  },
  {
    id: '04',
    title: 'AtCoder & HackerRank',
    preset: 'canopy',
    detail: 'Move the pointer to part the fabric — deep forest green meeting live consistency.',
  },
];

function findScrollContainer(el: HTMLElement): HTMLElement | null {
  const modalStage = el.closest('[data-showcase-scroll-stage="true"]');
  if (modalStage instanceof HTMLElement) return modalStage;
  let parent = el.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const cs = window.getComputedStyle(parent);
    if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && parent.scrollHeight > parent.clientHeight + 2) {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

function clamp01(v: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(v) ? v : 0));
}

interface MeshNode {
  x: number;
  y: number;
  ax: number;
  ay: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
}

interface MeshEdge {
  a: number;
  b: number;
  rest: number;
  stiff: number;
}

// <----INSERT YOUR CUSTOM CONTENT / INPUT----->
export function COMP_095_GenerativeProcedural({
  className = '',
  height,
  speed = 1.0,
  strata: customStrata,
  onSelectStratum,
}: COMP095Props): React.ReactElement {
  const activeStrata = customStrata?.length ? customStrata : STRATA;
  const activeStrataRef = useRef(activeStrata);
  activeStrataRef.current = activeStrata;
  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const timeRef = useRef(0);
  const speedRef = useRef(speed);
  const pausedRef = useRef(false);
  const reducedRef = useRef(false);
  const presetRef = useRef<MeshPreset>('canopy');
  const pointerRef = useRef({ x: -9999, y: -9999, down: false, active: false });
  const scrollStateRef = useRef({ target: 0, current: 0, velocity: 0, wheelVirtual: 0, lastStratum: 0 });
  const kickFrameRef = useRef<() => void>(() => {});

  const reducedMotion = useReducedMotion();
  const [preset, setPreset] = useState<MeshPreset>('canopy');
  const [stratumIdx, setStratumIdx] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    speedRef.current = speed;
  }, [speed]);

  useEffect(() => {
    pausedRef.current = paused;
    if (!paused) kickFrameRef.current();
  }, [paused]);

  useEffect(() => {
    reducedRef.current = reducedMotion;
    kickFrameRef.current();
  }, [reducedMotion]);

  useEffect(() => {
    presetRef.current = preset;
  }, [preset]);

  useEffect(() => {
    const section = sectionRef.current;
    const stage = stageRef.current;
    const canvas = canvasRef.current;
    if (!section || !stage || !canvas) return undefined;

    // <----INSERT YOUR SHADER / VISUAL EFFECT----->
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;

    let disposed = false;
    let width = 1;
    let heightPx = 1;
    let lastPct = -1;

    const COLS = 16;
    const ROWS = 11;
    const nodes: MeshNode[] = [];
    const edges: MeshEdge[] = [];

    const initMesh = () => {
      nodes.length = 0;
      edges.length = 0;
      const padX = width * 0.08;
      const padY = heightPx * 0.14;
      const spanX = width - padX * 2;
      const spanY = heightPx - padY * 2;
      const spacingX = spanX / (COLS - 1);
      const spacingY = spanY / (ROWS - 1);

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const ax = padX + c * spacingX + Math.sin(r * 1.3 + c * 0.5) * 8;
          const ay = padY + r * spacingY + Math.cos(c * 0.9 + r * 0.6) * 8;
          nodes.push({
            x: ax,
            y: ay,
            ax,
            ay,
            vx: 0,
            vy: 0,
            radius: 1.8 + Math.abs(Math.sin(c * 1.9 + r * 1.4)) * 1.8,
            phase: c * 0.45 + r * 0.65,
          });
        }
      }

      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) {
          const i = r * COLS + c;
          if (c < COLS - 1) {
            edges.push({ a: i, b: i + 1, rest: spacingX, stiff: 0.28 });
          }
          if (r < ROWS - 1) {
            edges.push({ a: i, b: i + COLS, rest: spacingY, stiff: 0.28 });
          }
          if (c < COLS - 1 && r < ROWS - 1) {
            edges.push({
              a: i,
              b: i + COLS + 1,
              rest: Math.hypot(spacingX, spacingY),
              stiff: 0.12,
            });
          }
        }
      }
    };

    initMesh();

    const getScrollContext = () => {
      const scroller = findScrollContainer(section);
      const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
      const clientH = scroller ? scroller.clientHeight : window.innerHeight;
      const scrollH = scroller
        ? scroller.scrollHeight
        : Math.max(document.body?.scrollHeight || 0, document.documentElement.scrollHeight);
      const scrollTop = scroller
        ? scroller.scrollTop
        : window.scrollY || document.documentElement.scrollTop || 0;
      const maxScroll = Math.max(0, scrollH - clientH);
      return { scroller, scrollerTop, clientH, scrollH, scrollTop, maxScroll };
    };

    const syncStickyPin = (scroller: HTMLElement | null, scrollerTop: number) => {
      let stickyTrapped = false;
      let anc = section.parentElement;
      const stopAt = scroller || document.documentElement;
      while (anc && anc !== stopAt) {
        const cs = window.getComputedStyle(anc);
        if (cs.overflowY !== 'visible' && cs.overflowY !== 'clip') {
          stickyTrapped = true;
          break;
        }
        anc = anc.parentElement;
      }
      if (stickyTrapped) {
        const maxPin = Math.max(0, section.offsetHeight - stage.offsetHeight);
        const pinY = Math.min(maxPin, Math.max(0, scrollerTop - section.getBoundingClientRect().top));
        stage.style.transform = `translate3d(0, ${pinY}px, 0)`;
      } else if (stage.style.transform) {
        stage.style.transform = '';
      }
    };

    const updateScroll = () => {
      if (disposed) return;
      const { scroller, scrollerTop, clientH, scrollH, scrollTop, maxScroll } = getScrollContext();
      syncStickyPin(scroller, scrollerTop);

      let progress = scrollStateRef.current.wheelVirtual;
      if (maxScroll > 4) {
        const rootH = section.offsetHeight;
        if (rootH > 0 && rootH < scrollH * 0.72) {
          const travel = Math.max(1, rootH - clientH);
          progress = clamp01((scrollerTop - section.getBoundingClientRect().top) / travel);
        } else {
          progress = clamp01(scrollTop / maxScroll);
        }
        scrollStateRef.current.wheelVirtual = progress;
      }

      const delta = progress - scrollStateRef.current.target;
      if (Math.abs(delta) > 0.0001) {
        scrollStateRef.current.velocity = Math.max(-0.3, Math.min(0.3, scrollStateRef.current.velocity + delta * 1.6));
      }
      scrollStateRef.current.target = progress;

      if (progressBarRef.current) {
        progressBarRef.current.style.transform = `scaleX(${progress})`;
      }
      const pct = Math.round(progress * 100);
      if (pct !== lastPct) {
        lastPct = pct;
        setScrollPct(pct);
      }

      const list = activeStrataRef.current;
      const nextStratum = Math.min(list.length - 1, Math.floor(progress * list.length));
      if (nextStratum !== scrollStateRef.current.lastStratum) {
        scrollStateRef.current.lastStratum = nextStratum;
        setStratumIdx(nextStratum);
        setPreset(list[nextStratum].preset);
      }
      kickFrameRef.current();
    };

    const onWheel = (e: WheelEvent) => {
      const { scroller, maxScroll } = getScrollContext();
      const clampedDelta = Math.max(-180, Math.min(180, e.deltaY));
      scrollStateRef.current.velocity = Math.max(
        -0.3,
        Math.min(0.3, scrollStateRef.current.velocity + clampedDelta * 0.0009),
      );
      if (maxScroll > 4) {
        if (!e.isTrusted) {
          if (scroller) scroller.scrollTop += e.deltaY;
          else window.scrollBy(0, e.deltaY);
          updateScroll();
        }
      } else {
        scrollStateRef.current.wheelVirtual = clamp01(scrollStateRef.current.wheelVirtual + e.deltaY / 900);
        updateScroll();
      }
    };

    const resize = () => {
      if (disposed) return;
      const rect = stage.getBoundingClientRect();
      width = Math.max(320, rect.width);
      heightPx = Math.max(480, rect.height);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(heightPx * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${heightPx}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      initMesh();
      updateScroll();
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      pointerRef.current.x = e.clientX - rect.left;
      pointerRef.current.y = e.clientY - rect.top;
      pointerRef.current.active = true;
    };
    const onPointerDown = (e: PointerEvent) => {
      if ((e.target as HTMLElement | null)?.closest('button, a, input')) return;
      const rect = stage.getBoundingClientRect();
      pointerRef.current.x = e.clientX - rect.left;
      pointerRef.current.y = e.clientY - rect.top;
      pointerRef.current.down = true;
      pointerRef.current.active = true;
    };
    const onPointerUp = () => {
      pointerRef.current.down = false;
    };
    const onPointerLeave = () => {
      pointerRef.current.down = false;
      pointerRef.current.active = false;
    };

    const initialScroller = findScrollContainer(section);
    initialScroller?.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('scroll', updateScroll, { passive: true });
    section.addEventListener('wheel', onWheel, { passive: true });

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null;
    ro?.observe(stage);
    ro?.observe(section);
    window.addEventListener('resize', resize);
    section.addEventListener('pointermove', onPointerMove);
    section.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('pointerup', onPointerUp);
    section.addEventListener('pointerleave', onPointerLeave);
    resize();

    const stepMesh = (scrollOnly = false) => {
      const t = timeRef.current;
      const px = pointerRef.current;
      const mode = presetRef.current;
      const st = scrollStateRef.current;
      st.current += (st.target - st.current) * (scrollOnly ? 1 : 0.14);
      st.velocity *= 0.87;

      const sp = st.current;
      const vel = st.velocity;
      const depthScale = 0.92 + Math.sin(sp * Math.PI) * 0.14;
      const cx = width * 0.5;
      const cy = heightPx * 0.5;

      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        let waveX = scrollOnly ? 0 : Math.sin(t * 1.1 + n.phase) * 14;
        let waveY = scrollOnly ? 0 : Math.cos(t * 0.9 + n.phase * 1.2) * 12;

        if (!scrollOnly && mode === 'spore') {
          waveX = Math.sin(t * 2.1 + n.phase * 1.8) * 24;
          waveY = Math.sin(t * 1.7 + n.phase) * 20;
        } else if (!scrollOnly && mode === 'tide') {
          waveX = Math.cos(t * 1.4 + n.ay * 0.012) * 28;
          waveY = Math.sin(t * 1.2 + n.ax * 0.01) * 16;
        }

        const scaledX = cx + (n.ax - cx) * depthScale;
        const scaledY = cy + (n.ay - cy) * depthScale;
        const scrollWaveX = Math.cos(sp * Math.PI * 2.2 + n.ay * 0.015) * 24;
        const scrollWaveY = Math.sin(sp * Math.PI * 2.4 + n.phase * 0.75) * 28;

        const targetX = scaledX + waveX + scrollWaveX;
        const targetY = scaledY + waveY + scrollWaveY;

        if (scrollOnly) {
          n.x = targetX;
          n.y = targetY;
          n.vx = 0;
          n.vy = 0;
          continue;
        }

        n.vx += (targetX - n.x) * 0.055 + vel * Math.sin(n.phase) * 12;
        n.vy += (targetY - n.y) * 0.055 - vel * (16 + (i % 5) * 2.5);

        if (px.active) {
          const dx = n.x - px.x;
          const dy = n.y - px.y;
          const dist = Math.hypot(dx, dy) || 1;
          if (dist < 200) {
            const push = ((200 - dist) / 200) * (px.down ? 4.2 : 1.8);
            n.vx += (dx / dist) * push;
            n.vy += (dy / dist) * push;
          }
        }

        n.vx *= 0.85;
        n.vy *= 0.85;
        n.x += n.vx;
        n.y += n.vy;
      }

      if (!scrollOnly) {
        // Neighbor spring relaxation
        for (let iter = 0; iter < 2; iter++) {
          for (let i = 0; i < edges.length; i++) {
            const e = edges[i];
            const pa = nodes[e.a];
            const pb = nodes[e.b];
            const dx = pb.x - pa.x;
            const dy = pb.y - pa.y;
            const dist = Math.hypot(dx, dy) || 1;
            const diff = ((dist - e.rest) / dist) * e.stiff * 0.25;
            const ox = dx * diff;
            const oy = dy * diff;
            pa.x += ox;
            pa.y += oy;
            pb.x -= ox;
            pb.y -= oy;
          }
        }
      }
    };

    const drawMesh = () => {
      ctx.clearRect(0, 0, width, heightPx);
      if (nodes.length < 2) return;

      const sp = scrollStateRef.current.current;
      const bloom = 1 + Math.sin(sp * Math.PI) * 0.35;

      // Translucent botanical leaf-cell facets shaded by displacement (zero per-frame gradient allocations)
      for (let r = 0; r < ROWS - 1; r++) {
        for (let c = 0; c < COLS - 1; c++) {
          const p00 = nodes[r * COLS + c];
          const p10 = nodes[r * COLS + c + 1];
          const p01 = nodes[(r + 1) * COLS + c];
          const p11 = nodes[(r + 1) * COLS + c + 1];
          const disp = Math.hypot(p00.x - p00.ax, p00.y - p00.ay);
          const alpha = Math.min(0.28, 0.04 + disp * 0.0045 + sp * 0.04);

          ctx.beginPath();
          ctx.moveTo(p00.x, p00.y);
          ctx.lineTo(p10.x, p10.y);
          ctx.lineTo(p11.x, p11.y);
          ctx.lineTo(p01.x, p01.y);
          ctx.closePath();
          ctx.fillStyle = (r + c) % 2 === 0
            ? `rgba(143, 214, 148, ${alpha.toFixed(3)})`
            : `rgba(56, 130, 82, ${(alpha * 0.85).toFixed(3)})`;
          ctx.fill();
        }
      }

      // Botanical vein network strokes
      ctx.beginPath();
      for (let i = 0; i < edges.length; i++) {
        const e = edges[i];
        ctx.moveTo(nodes[e.a].x, nodes[e.a].y);
        ctx.lineTo(nodes[e.b].x, nodes[e.b].y);
      }
      ctx.strokeStyle = 'rgba(143, 214, 148, 0.36)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Spore halos & dew nodes
      ctx.fillStyle = 'rgba(143, 214, 148, 0.18)';
      ctx.beginPath();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        const haloR = n.radius * 2.8 * bloom;
        ctx.moveTo(n.x + haloR, n.y);
        ctx.arc(n.x, n.y, haloR, 0, Math.PI * 2);
      }
      ctx.fill();

      ctx.fillStyle = '#e8efea';
      ctx.beginPath();
      for (let i = 0; i < nodes.length; i++) {
        const n = nodes[i];
        ctx.moveTo(n.x + n.radius * 0.75, n.y);
        ctx.arc(n.x, n.y, n.radius * 0.75, 0, Math.PI * 2);
      }
      ctx.fill();

      if (pointerRef.current.active) {
        ctx.beginPath();
        ctx.arc(pointerRef.current.x, pointerRef.current.y, pointerRef.current.down ? 72 : 48, 0, Math.PI * 2);
        ctx.strokeStyle = 'rgba(143, 214, 148, 0.42)';
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }
    };

    const animate = () => {
      rafRef.current = 0;
      if (disposed) return;
      if (reducedRef.current) {
        stepMesh(true);
        drawMesh();
        return;
      }
      const st = scrollStateRef.current;
      const settling = Math.abs(st.target - st.current) > 0.0005 || Math.abs(st.velocity) > 0.0005;
      if (!pausedRef.current) {
        timeRef.current += 0.016 * speedRef.current;
        stepMesh(false);
        drawMesh();
        rafRef.current = requestAnimationFrame(animate);
      } else if (settling) {
        stepMesh(false);
        drawMesh();
        rafRef.current = requestAnimationFrame(animate);
      }
    };
    const kickFrame = () => {
      if (disposed || rafRef.current) return;
      rafRef.current = requestAnimationFrame(animate);
    };
    kickFrameRef.current = kickFrame;
    animate();

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      initialScroller?.removeEventListener('scroll', updateScroll);
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', resize);
      section.removeEventListener('wheel', onWheel);
      section.removeEventListener('pointermove', onPointerMove);
      section.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('pointerup', onPointerUp);
      section.removeEventListener('pointerleave', onPointerLeave);
    };
  }, []);

  const scrollToStratum = useCallback(
    (idx: number) => {
      const list = activeStrataRef.current;
      const targetStratum = list[idx];
      if (targetStratum) {
        setStratumIdx(idx);
        setPreset(targetStratum.preset);
      }
      const section = sectionRef.current;
      if (!section) return;
      const scroller = findScrollContainer(section);
      const fraction = idx / Math.max(1, list.length - 1);
      const clientH = scroller ? scroller.clientHeight : window.innerHeight;
      const scrollH = scroller
        ? scroller.scrollHeight
        : Math.max(document.body?.scrollHeight || 0, document.documentElement.scrollHeight);
      const maxScroll = Math.max(0, scrollH - clientH);
      const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';

      if (maxScroll > 4) {
        const rootH = section.offsetHeight;
        if (rootH > 0 && rootH < scrollH * 0.72) {
          const scrollerTop = scroller ? scroller.getBoundingClientRect().top : 0;
          const currentScroll = scroller
            ? scroller.scrollTop
            : window.scrollY || document.documentElement.scrollTop || 0;
          const rootDocTop = currentScroll + (section.getBoundingClientRect().top - scrollerTop);
          const targetTop = rootDocTop + fraction * Math.max(1, rootH - clientH);
          if (scroller) scroller.scrollTo({ top: targetTop, behavior });
          else window.scrollTo({ top: targetTop, behavior });
        } else {
          const targetTop = fraction * maxScroll;
          if (scroller) scroller.scrollTo({ top: targetTop, behavior });
          else window.scrollTo({ top: targetTop, behavior });
        }
      } else {
        scrollStateRef.current.wheelVirtual = fraction;
        scrollStateRef.current.target = fraction;
        if (progressBarRef.current) {
          progressBarRef.current.style.transform = `scaleX(${fraction})`;
        }
        setScrollPct(Math.round(fraction * 100));
      }
    },
    [reducedMotion],
  );

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key.toLowerCase() === 'p') {
      e.preventDefault();
      setPaused((p) => !p);
    }
  }, []);

  const currentStratum = activeStrata[stratumIdx] ?? activeStrata[0];

  return (
    <section
      ref={sectionRef}
      data-preview-ready="true"
      data-component="COMP-095"
      className={`relative w-full min-h-[260vh] bg-[#0b1712] text-[#e8efea] ${className}`.trim()}
      style={height ? { minHeight: Math.max(height * 2.4, 1500) } : undefined}
      aria-label="Multi-platform consistency"
      role="region"
      tabIndex={0}
      onKeyDown={handleKeyDown}
    >
      {/* Sticky full-viewport procedural botanical stage */}
      <div
        ref={stageRef}
        className="sticky top-0 z-20 pointer-events-none h-screen min-h-[600px] w-full overflow-hidden flex flex-col justify-between p-6 md:p-10"
        style={height ? { height, minHeight: height } : undefined}
      >
        {/* Live scroll progress rail */}
        <div className="absolute top-0 left-0 right-0 h-1 bg-[#8fd694]/15 z-30" aria-hidden="true">
          <div
            ref={progressBarRef}
            className="h-full w-full origin-left bg-[#8fd694] transition-transform duration-75"
            style={{ transform: `scaleX(${scrollPct / 100})` }}
          />
        </div>

        {/* Interactive Canvas 2D botanical mesh */}
        <canvas ref={canvasRef} className="absolute inset-0 w-full h-full z-0 block pointer-events-none" aria-hidden="true" />

        {/* Top Botanical Masthead */}
        <header className="relative z-10 pointer-events-none flex flex-wrap items-start justify-between gap-4">
          <div className="bg-[#0b1712]/88 backdrop-blur-xs border border-[#8fd694]/45 px-5 py-3.5 max-w-lg">
            <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] font-bold uppercase tracking-[0.2em] text-[#8fd694]">
              <span className="h-2 w-2 rounded-full bg-[#8fd694]" aria-hidden="true" />
              <span>ACTIVE ON MOST PLATFORMS · {currentStratum.title}</span>
            </div>
            <h2 className="mt-1.5 text-[clamp(1.75rem,4vw,3rem)] font-serif italic font-bold tracking-tight text-[#e8efea] leading-none">
              Top 5 Most Active
            </h2>
            <p className="mt-1.5 text-xs text-[#e2f5e6]">
              Top 5 users who competed across the most platforms this week.
            </p>
          </div>
        </header>
      </div>

      {/* Scrolled strata overlaid inside the exact 260vh section height */}
      <div className="absolute inset-0 z-10 pointer-events-none flex flex-col justify-between px-6 md:px-10 pt-[28vh] pb-16">
        {activeStrata.map((st, idx) => {
          const active = idx === stratumIdx;
          const alignClass = idx % 2 === 0 ? 'mr-auto' : 'ml-auto';
          return (
            <div key={st.id} className={`max-w-md w-full ${alignClass}`}>
              <button
                type="button"
                onClick={() => {
                  scrollToStratum(idx);
                  onSelectStratum?.(idx);
                }}
                className={`pointer-events-auto w-full text-left border p-5 backdrop-blur-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#8fd694] ${
                  active
                    ? 'bg-[#0b1712]/90 border-[#8fd694]'
                    : 'bg-[#0b1712]/72 border-[#8fd694]/25 hover:border-[#8fd694]/65'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[11px] uppercase tracking-[0.2em] text-[#8fd694]">
                  <span>Rank {String(idx + 1).padStart(2, '0')}</span>
                </div>
                <h3 className="mt-2 font-serif text-lg font-bold italic text-[#e8efea]">
                  {st.title}
                </h3>
                <p className="mt-1.5 font-mono text-xs leading-relaxed text-[#e8efea]">
                  {st.detail}
                </p>
              </button>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export default COMP_095_GenerativeProcedural;
