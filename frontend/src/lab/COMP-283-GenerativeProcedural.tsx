import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import * as THREE from 'three';
import { Zap, Activity } from 'lucide-react';
import { useInteractionMode } from '../lib/interaction/modeContext';

/* ------------------------------------------------------------------ */
/* COMP-283 · 05-galleries · Generative and procedural visuals          */
/* Single dedicated Three.js WebGL FBM/Voronoi/Fractal shader stage   */
/* with live specimen switching and seed regeneration.                */
/* ------------------------------------------------------------------ */

const makeProcPreview = (bg: string, label: string) => {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
    <rect width="512" height="512" fill="${bg}"/>
    <circle cx="256" cy="256" r="180" fill="none" stroke="#2DD4BF" stroke-opacity="0.3" stroke-width="2"/>
    <text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#F1F5F9" fill-opacity="0.6" font-family="monospace" font-size="22">${label}</text>
  </svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

export type ProcItem = {
  id: string;
  label: string;
  noise: number;
  complexity: number;
  src: string;
  badge?: string;
  badgeSub?: string;
};

export type ProcStatus = 'idle' | 'loading' | 'empty' | 'error';

type GenerativeProceduralGalleryProps = {
  items?: ProcItem[];
  status?: ProcStatus;
  error?: string;
  onItemSelect?: (item: ProcItem) => void;
  reducedMotion?: boolean;
  topSlot?: React.ReactNode;
};

// <----INSERT YOUR GALLERY ITEMS----->
const DEMO: ProcItem[] = [
  { id: 'p-01', label: 'CODEFORCES 01', noise: 0.45, complexity: 3, src: makeProcPreview('#081018', 'CODEFORCES') },
  { id: 'p-02', label: 'LEETCODE 02', noise: 0.72, complexity: 5, src: makeProcPreview('#0A0F1A', 'LEETCODE') },
  { id: 'p-03', label: 'CODECHEF 03', noise: 0.92, complexity: 8, src: makeProcPreview('#0D0C1B', 'CODECHEF') },
  { id: 'p-04', label: 'ATCODER 04', noise: 0.62, complexity: 4, src: makeProcPreview('#071217', 'ATCODER') },
  { id: 'p-05', label: 'HACKERRANK 05', noise: 0.80, complexity: 6, src: makeProcPreview('#0B101B', 'HACKERRANK') },
  { id: 'p-06', label: 'DEBUTANTS 06', noise: 0.55, complexity: 2, src: makeProcPreview('#091318', 'DEBUTANTS') },
];

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const PROC_VS = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uNoise;
  uniform float uComplexity;
  uniform float uScroll;
  uniform float uScrollVel;
  uniform vec2 uMouse;

  void main() {
    vUv = uv;
    vec3 pos = position;
    float d = distance(uv, uMouse);
    vec2 dir = d > 0.0001 ? (uv - uMouse) / d : vec2(0.0);
    float scrollPhase = uScroll * 6.28318;
    float wave = sin(uv.x * uComplexity * 2.5 + uTime + scrollPhase) * cos(uv.y * uComplexity * 2.0 - uTime * 0.8 - scrollPhase * 0.5);
    float velRipple = sin(uv.y * 9.0 + scrollPhase) * abs(uScrollVel) * 26.0;
    pos.xy += dir * exp(-d * 2.2) * (32.0 + uNoise * 24.0);
    pos.z += wave * uNoise * (28.0 + abs(uScrollVel) * 18.0) + velRipple + exp(-d * 2.4) * 24.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const PROC_FS = `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uNoise;
  uniform float uComplexity;
  uniform float uSeed;
  uniform float uScroll;
  uniform float uScrollVel;
  uniform vec2 uMouse;
  uniform vec2 uResolution;
  uniform vec3 uColorA;
  uniform vec3 uColorB;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7) + uSeed * 13.7);
    p += dot(p, p + 41.3);
    return fract(p.x * p.y);
  }

  float valueNoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 4; i++) {
      v += amp * valueNoise(p);
      p = p * 2.05 + vec2(1.7, 9.2);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 aspect = vec2(uResolution.x / max(uResolution.y, 1.0), 1.0);
    float depthZoom = 1.0 - sin(uScroll * 3.14159) * 0.16;
    vec2 st = (vUv - 0.5) * aspect * depthZoom + vec2(uScroll * 1.15, -uScroll * 0.72);
    float freq = 1.8 + uComplexity * 0.45 + abs(uScrollVel) * 0.4;

    // Pointer warp & flowing FBM field
    float ptrDist = length((vUv - uMouse) * aspect);
    vec2 warp = (vUv - uMouse) * exp(-ptrDist * 3.0) * 0.45;
    float f1 = fbm(st * freq + vec2(uTime * 0.14, -uTime * 0.11) + warp);
    float f2 = fbm(st * (freq * 1.4) + vec2(f1 * 1.8, -uTime * 0.08 + uScroll * 0.8));

    // Topographic contour lines
    float contour = abs(fract(f2 * (6.0 + uComplexity * 0.8)) - 0.5);
    float ridge = 1.0 - smoothstep(0.02, 0.09, contour);

    vec3 deepVoid = vec3(0.055, 0.012, 0.018);
    float tintShift = 0.5 + 0.5 * sin(uScroll * 3.14159);
    vec3 color = mix(deepVoid, mix(uColorA, uColorB, tintShift * 0.35) * 0.48, smoothstep(0.2, 0.85, f2) * uNoise);
    color = mix(color, uColorB * 0.65, smoothstep(0.45, 0.95, f1) * (0.55 + tintShift * 0.18));
    color += mix(uColorA, vec3(1.0, 0.86, 0.88), 0.32) * ridge * (0.45 + 0.4 * uNoise + abs(uScrollVel) * 0.4);
    color += uColorA * exp(-ptrDist * 3.4) * 0.28;

    // Vignette so foreground typography always reads cleanly
    float vig = smoothstep(0.35, 1.05, length((vUv - 0.5) * aspect));
    color *= mix(1.0, 0.55, vig);

    gl_FragColor = vec4(color, 1.0);
  }
`;

// <----INSERT YOUR GALLERY ITEMS----->
const GenerativeProceduralGallery: React.FC<GenerativeProceduralGalleryProps> = ({
  items: itemsProp = DEMO,
  status: statusProp = 'idle',
  error: errorProp,
  onItemSelect,
  reducedMotion: reducedMotionProp = false,
  topSlot,
}) => {
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';

  const outerRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const materialRef = useRef<THREE.ShaderMaterial | null>(null);
  const renderOnceRef = useRef<(() => void) | null>(null);
  const isScrollModeRef = useRef(isScrollMode);
  isScrollModeRef.current = isScrollMode;
  const scrollTargetRef = useRef(0);
  const scrollSmoothRef = useRef(0);
  const scrollVelRef = useRef(0);

  const [activeIndex, setActiveIndex] = useState<number>(0);
  const [scrollProgress, setScrollProgress] = useState(0);
  const [isLoading, setIsLoading] = useState(statusProp === 'loading');
  const [isError, setIsError] = useState(Boolean(errorProp));
  const [regeneration, setRegeneration] = useState(1);
  const [systemReducedMotion, setSystemReducedMotion] = useState(false);

  const mouseRef = useRef({ x: 0.65, y: 0.48 });
  const targetMouseRef = useRef({ x: 0.65, y: 0.48 });
  const rafRef = useRef<number>(0);

  useEffect(() => {
    setIsLoading(statusProp === 'loading');
  }, [statusProp]);

  useEffect(() => {
    setIsError(Boolean(errorProp));
  }, [errorProp]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setSystemReducedMotion(mq.matches);
    const onChange = () => setSystemReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const prefersReducedMotion = reducedMotionProp || systemReducedMotion;
  const items = useMemo(() => itemsProp, [itemsProp]);
  const safeIndex = items.length > 0 ? Math.min(activeIndex, items.length - 1) : 0;

  // Showcase Scroll Mode: track container/window/wheel progress and drive WebGL + reel
  useEffect(() => {
    if (!isScrollMode) {
      scrollTargetRef.current = 0;
      scrollSmoothRef.current = 0;
      scrollVelRef.current = 0;
      setScrollProgress(0);
      return undefined;
    }

    const outerEl = outerRef.current;
    if (!outerEl || typeof window === 'undefined' || items.length === 0) return undefined;

    const findScrollAncestor = (el: HTMLElement): HTMLElement | null => {
      const stage = el.closest('[data-showcase-scroll-stage="true"]');
      if (stage instanceof HTMLElement) return stage;
      let parent = el.parentElement;
      while (parent && parent !== document.body && parent !== document.documentElement) {
        const oy = window.getComputedStyle(parent).overflowY;
        if (oy === 'auto' || oy === 'scroll' || oy === 'overlay') return parent;
        parent = parent.parentElement;
      }
      return null;
    };

    const scrollAncestor = findScrollAncestor(outerEl);

    const getMetrics = () => {
      if (scrollAncestor && scrollAncestor.scrollHeight > scrollAncestor.clientHeight + 2) {
        return {
          offset: scrollAncestor.scrollTop,
          max: scrollAncestor.scrollHeight - scrollAncestor.clientHeight,
        };
      }
      const docEl = document.documentElement;
      const docMax = docEl.scrollHeight - window.innerHeight;
      if (docMax > outerEl.offsetHeight * 1.5) {
        const rect = outerEl.getBoundingClientRect();
        const travel = Math.max(1, outerEl.offsetHeight - window.innerHeight);
        return { offset: Math.max(0, Math.min(travel, -rect.top)), max: travel };
      }
      if (docMax > 2) return { offset: window.scrollY, max: docMax };
      return { offset: 0, max: 0 };
    };

    let lastState = -1;
    let lastMappedIdx = -1;
    let sawNativeScroll = false;

    const applyProgress = (raw: number) => {
      const clamped = Math.max(0, Math.min(1, raw));
      const delta = clamped - scrollTargetRef.current;
      scrollTargetRef.current = clamped;
      scrollVelRef.current = Math.max(-1, Math.min(1, scrollVelRef.current + delta * 14));
      if (Math.abs(clamped - lastState) > 0.002 || clamped === 0 || clamped === 1) {
        lastState = clamped;
        setScrollProgress(clamped);
      }
      const nextIdx = Math.min(items.length - 1, Math.max(0, Math.floor(clamped * items.length)));
      if (nextIdx !== lastMappedIdx) {
        lastMappedIdx = nextIdx;
        setActiveIndex(nextIdx);
      }
    };

    const syncFromScroll = () => {
      sawNativeScroll = true;
      const { offset, max } = getMetrics();
      if (max > 0) applyProgress(offset / max);
    };

    let wheelTimer = 0;
    let wheelRaf = 0;
    let pendingDelta = 0;
    const onWheel = (e: WheelEvent) => {
      const before = getMetrics();
      pendingDelta += e.deltaY;
      sawNativeScroll = false;
      if (before.max <= 2) {
        if (wheelRaf) return;
        wheelRaf = requestAnimationFrame(() => {
          wheelRaf = 0;
          const d = pendingDelta;
          pendingDelta = 0;
          applyProgress(scrollTargetRef.current + d * 0.00075);
        });
        return;
      }
      if (wheelTimer) window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => {
        wheelTimer = 0;
        const d = pendingDelta;
        pendingDelta = 0;
        const after = getMetrics();
        if (!sawNativeScroll && Math.abs(after.offset - before.offset) < 0.5) {
          applyProgress(scrollTargetRef.current + d * 0.00075);
        }
      }, 60);
    };

    syncFromScroll();
    scrollAncestor?.addEventListener('scroll', syncFromScroll, { passive: true });
    window.addEventListener('scroll', syncFromScroll, { passive: true });
    window.addEventListener('resize', syncFromScroll);
    outerEl.addEventListener('wheel', onWheel, { passive: true });

    return () => {
      if (wheelRaf) cancelAnimationFrame(wheelRaf);
      if (wheelTimer) window.clearTimeout(wheelTimer);
      scrollAncestor?.removeEventListener('scroll', syncFromScroll);
      window.removeEventListener('scroll', syncFromScroll);
      window.removeEventListener('resize', syncFromScroll);
      outerEl.removeEventListener('wheel', onWheel);
    };
  }, [isScrollMode, items.length]);

  // Update shader uniforms dynamically when item or seed changes
  useEffect(() => {
    const mat = materialRef.current;
    const item = items[safeIndex];
    if (!mat || !item) return;
    mat.uniforms.uNoise.value = item.noise;
    mat.uniforms.uComplexity.value = item.complexity;
    mat.uniforms.uSeed.value = regeneration;
    renderOnceRef.current?.();
  }, [safeIndex, regeneration, items, scrollProgress, isScrollMode]);

  // Dedicated Three.js procedural FBM & topographic contour stage
  useEffect(() => {
    const container = stageRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: false,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return;
    }

    const initW = container.clientWidth || 1280;
    const initH = container.clientHeight || 720;

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(
      -initW / 2,
      initW / 2,
      initH / 2,
      -initH / 2,
      -1000,
      1000
    );
    camera.position.z = 100;

    renderer.setSize(initW, initH, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x060a0f, 1);

    // <----INSERT YOUR SHADER / VISUAL EFFECT----->
    const geometry = new THREE.PlaneGeometry(initW, initH, 64, 64);
    const active = items[safeIndex];
    const material = new THREE.ShaderMaterial({
      vertexShader: PROC_VS,
      fragmentShader: PROC_FS,
      uniforms: {
        uTime: { value: 0 },
        uNoise: { value: active?.noise ?? 0.5 },
        uComplexity: { value: active?.complexity ?? 4 },
        uSeed: { value: regeneration },
        uScroll: { value: 0 },
        uScrollVel: { value: 0 },
        uMouse: { value: new THREE.Vector2(0.65, 0.48) },
        uResolution: { value: new THREE.Vector2(initW, initH) },
        uColorA: { value: new THREE.Color(0xf43f5e) },
        uColorB: { value: new THREE.Color(0x991b1b) },
      },
    });
    materialRef.current = material;

    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    const startTs = performance.now();

    const renderFrame = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      const elapsed = prefersReducedMotion ? 1.2 : (performance.now() - startTs) * 0.001;
      if (isScrollModeRef.current) {
        if (prefersReducedMotion) {
          scrollSmoothRef.current = scrollTargetRef.current;
          scrollVelRef.current = 0;
        } else {
          scrollSmoothRef.current += (scrollTargetRef.current - scrollSmoothRef.current) * 0.14;
          scrollVelRef.current *= 0.9;
        }
      } else {
        scrollSmoothRef.current = 0;
        scrollVelRef.current = 0;
      }
      material.uniforms.uTime.value = elapsed;
      material.uniforms.uScroll.value = scrollSmoothRef.current;
      material.uniforms.uScrollVel.value = scrollVelRef.current;
      mouseRef.current.x += (targetMouseRef.current.x - mouseRef.current.x) * (prefersReducedMotion ? 1 : 0.1);
      mouseRef.current.y += (targetMouseRef.current.y - mouseRef.current.y) * (prefersReducedMotion ? 1 : 0.1);
      (material.uniforms.uMouse.value as THREE.Vector2).set(
        mouseRef.current.x,
        1.0 - mouseRef.current.y
      );
      renderer.render(scene, camera);
    };
    renderOnceRef.current = renderFrame;

    const syncSize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      if (w <= 0 || h <= 0) return;
      camera.left = -w / 2;
      camera.right = w / 2;
      camera.top = h / 2;
      camera.bottom = -h / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      mesh.scale.set(w / initW, h / initH, 1);
      (material.uniforms.uResolution.value as THREE.Vector2).set(w, h);
      if (prefersReducedMotion) renderFrame();
    };

    const ro = new ResizeObserver(syncSize);
    ro.observe(container);

    const animate = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      renderFrame();
      if (!prefersReducedMotion) {
        rafRef.current = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      renderOnceRef.current = null;
      materialRef.current = null;
      ro.disconnect();
      cancelAnimationFrame(rafRef.current);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, [prefersReducedMotion, items.length]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    targetMouseRef.current = {
      x: (e.clientX - rect.left) / rect.width,
      y: (e.clientY - rect.top) / rect.height,
    };
  }, []);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLElement>) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return;
      if (items.length === 0) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        setActiveIndex((i) => (i + 1) % items.length);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveIndex((i) => (i - 1 + items.length) % items.length);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setRegeneration((r) => r + 1);
      } else if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) {
        e.preventDefault();
        onItemSelect?.(items[safeIndex]);
      }
    },
    [items, safeIndex, onItemSelect]
  );

  const effectiveStatus = isError ? 'error' : isLoading ? 'loading' : items.length === 0 ? 'empty' : statusProp;
  const activeItem = items[safeIndex];

  if (effectiveStatus === 'loading') {
    return (
      <section className="w-full min-h-[680px] md:min-h-screen bg-[#060A0F] text-[#F1F5F9] flex flex-col items-center justify-center p-8" role="status" aria-label="Loading inactive users">
        <Zap className="w-10 h-10 animate-spin text-[#2DD4BF]" />
        <p className="mt-6 tracking-[0.2em] text-sm text-[#CBD5E1]">Loading inactive users…</p>
      </section>
    );
  }
  if (effectiveStatus === 'empty') {
    return (
      <section className="w-full min-h-[680px] md:min-h-screen bg-[#060A0F] text-[#F1F5F9] flex flex-col items-center justify-center p-8" aria-label="No inactive users">
        <Activity className="w-14 h-14 text-[#2DD4BF]/30" />
        <p className="mt-6 tracking-[0.2em] text-sm text-[#94A3B8]">No inactive users right now.</p>
      </section>
    );
  }
  if (effectiveStatus === 'error') {
    return (
      <section className="w-full min-h-[680px] md:min-h-screen bg-[#060A0F] text-[#F1F5F9] flex flex-col items-center justify-center p-8" aria-label="Inactive users error">
        <p className="text-[#F87171] tracking-[0.2em] text-sm">{errorProp || 'Unable to load inactive users.'}</p>
        <button
          type="button"
          onClick={() => { setIsError(false); setIsLoading(false); }}
          className="mt-6 px-6 py-2 border border-[#2DD4BF] text-[#2DD4BF] tracking-[0.2em] text-xs uppercase hover:bg-[#2DD4BF] hover:text-[#060A0F] transition-colors cursor-pointer"
        >
          Retry
        </button>
      </section>
    );
  }

  return (
    <section
      ref={outerRef}
      className={`relative isolate w-full bg-[#120608] text-[#F1F5F9] selection:bg-[#F43F5E] selection:text-white ${
        isScrollMode ? 'lg:min-h-[250vh] overflow-x-clip' : 'min-h-[680px] md:min-h-screen overflow-hidden'
      }`}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      role="region"
      aria-label="Inactive coders"
      aria-roledescription="list"
    >
      <div
        ref={stageRef}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => { targetMouseRef.current = { x: 0.65, y: 0.48 }; }}
        className={
          isScrollMode
            ? 'relative min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] w-full overflow-x-clip lg:overflow-hidden flex flex-col justify-between gap-4 p-4 sm:p-10 md:p-14'
            : 'relative z-10 min-h-[680px] md:min-h-screen flex flex-col justify-between p-6 sm:p-10 md:p-14'
        }
      >
        <canvas ref={canvasRef} className="absolute inset-0 z-0 block w-full h-full pointer-events-none" aria-hidden="true" />

        {/* Header */}
        <div className="relative z-10 flex flex-wrap items-start justify-between gap-4 pointer-events-none">
          <div className="flex flex-col gap-1.5">
            <span className="text-[#FB7185] text-[11px] tracking-[0.38em] uppercase font-bold font-mono">
              INACTIVE WATCH
            </span>
            <h2 className="text-[#F1F5F9] text-[clamp(2.4rem,6vw,5.25rem)] tracking-tight leading-[0.9] font-serif italic">
              Zero Contests
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2.5 px-3 py-1.5 border border-[#FB7185]/45 bg-[#120608]/85 backdrop-blur-sm">
              <div className="w-2 h-2 rounded-full bg-[#F43F5E]" aria-hidden="true" />
              <span className="text-[#F1F5F9] text-[11px] font-mono tracking-[0.2em] uppercase">
                {safeIndex + 1} / {items.length}
              </span>
            </div>
          </div>
        </div>

        {topSlot && (
          <div className="relative z-20 w-full mt-4 pointer-events-auto">
            {topSlot}
          </div>
        )}

        {/* Active inactive coder */}
        <div
          className="relative z-10 my-auto py-4 flex flex-col md:flex-row md:items-end justify-between gap-6 pointer-events-none"
          style={
            isScrollMode && !prefersReducedMotion
              ? { transform: `translate3d(0, ${(scrollProgress - 0.5) * -16}px, 0)` }
              : undefined
          }
        >
          <div
            className="text-left md:text-right max-w-xl ml-auto"
          >
            <span className="text-[#FB7185] text-[11px] font-mono tracking-[0.36em] uppercase font-bold block mb-2">
              {activeItem.id === 'clean'
                ? 'ALL ACTIVE THIS WEEK'
                : activeItem.badge
                  ? `${activeItem.badge} ${activeItem.badgeSub || 'WEEKS'} ABSENT`
                  : 'NO CONTEST THIS WEEK'}
            </span>
            <h1
              onClick={() => activeItem.id !== 'clean' && onItemSelect?.(activeItem)}
              className={`pointer-events-auto text-[#F1F5F9] text-[clamp(2.2rem,5.5vw,4.5rem)] tracking-tight leading-[0.94] font-serif italic ${activeItem.id !== 'clean' ? 'cursor-pointer' : ''}`}
            >
              {activeItem.label}
            </h1>
            <p className="mt-3 text-[#FECDD3] text-sm sm:text-base tracking-wide">
              {activeItem.id === 'clean'
                ? 'Every registered user competed in at least one contest this week.'
                : 'Click any user below to open their full profile.'}
            </p>
          </div>
        </div>

        {/* Inactive users switcher */}
        <div className="relative z-10 pt-4 border-t border-white/15 flex flex-col gap-3 pointer-events-auto">
          {isScrollMode ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex-1 min-w-0 grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2.5 py-1" role="tablist" aria-label="Inactive coders">
                {items.map((item, idx) => {
                  const selected = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setActiveIndex(idx);
                        onItemSelect?.(item);
                      }}
                      className={`w-full min-w-0 flex items-center gap-2.5 p-2 text-left border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FB7185] ${
                            selected
                              ? 'bg-[#F43F5E]/22 border-[#FB7185] text-[#F1F5F9] shadow-[0_0_24px_rgba(244,63,94,0.28)]'
                              : 'bg-[#120608]/85 border-white/15 text-[#FECDD3]/90 hover:border-[#FB7185]/70'
                          }`}
                        >
                          <div className="w-11 h-11 shrink-0 flex flex-col items-center justify-center border border-[#FB7185]/50 bg-[#26090F] text-[#FECDD3] leading-none">
                            <span className="text-base font-black tabular-nums">{item.badge ?? '0'}</span>
                            <span className="mt-0.5 text-[7px] font-mono uppercase tracking-wider text-[#FB7185]">{item.badgeSub ?? 'WEEKS'}</span>
                          </div>
                          <div className="min-w-0">
                            <div className="text-[11px] font-mono tracking-[0.12em] uppercase font-bold truncate">
                              {item.label}
                            </div>
                            <div className="text-[9px] font-mono text-[#FDA4AF]/80 uppercase tracking-wider">
                              Absent
                            </div>
                          </div>
                        </button>
                      );
                    })}
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Inactive coders">
                {items.map((item, idx) => {
                  const selected = idx === safeIndex;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="tab"
                      aria-selected={selected}
                      onClick={() => {
                        setActiveIndex(idx);
                        onItemSelect?.(item);
                      }}
                      className={`px-3 py-1.5 text-[10px] font-mono tracking-[0.16em] uppercase font-bold border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2DD4BF] ${
                        selected
                          ? 'bg-[#2DD4BF] text-[#060A0F] border-[#2DD4BF]'
                          : 'bg-[#060A0F]/80 text-[#E2E8F0] border-white/20 hover:border-[#2DD4BF] hover:text-[#2DD4BF]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setRegeneration((r) => r + 1)}
                  className="px-4 py-1.5 border border-[#C084FC]/60 bg-[#060A0F]/80 text-[#E9D5FF] text-[10px] font-mono tracking-[0.2em] uppercase font-bold hover:bg-[#C084FC] hover:text-[#060A0F] transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C084FC]"
                >
                  Regenerate Seed ↻
                </button>
                <div className="hidden sm:flex items-center gap-2 text-[#CBD5E1] text-[10px] font-mono tracking-[0.18em] uppercase">
                  <kbd className="px-2 py-0.5 border border-white/25 bg-[#060A0F]/70">← →</kbd>
                  <span>Browse</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};

export default GenerativeProceduralGallery;
