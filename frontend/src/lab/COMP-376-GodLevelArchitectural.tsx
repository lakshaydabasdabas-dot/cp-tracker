import {
  useRef,
  useEffect,
  useState,
  useCallback,
} from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

const VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vPosition;
  varying float vElevation;
  uniform float uTime;
  uniform float uNoiseAmp;
  uniform vec2 uMouse;
  uniform float uState;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.5;
    for (int i = 0; i < 3; i++) {
      v += amp * noise2d(p);
      p = p * 2.03 + vec2(17.1, 31.7);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vUv = uv;
    vec3 pos = position;
    float n = fbm(pos.xz * 0.22 + vec2(uTime * 0.16, -uTime * 0.11));
    float terraces = floor(n * 8.0) / 8.0;
    float structureBlend = mix(n, terraces, smoothstep(0.5, 1.5, uState));
    float heightScale = mix(0.85, 2.35, clamp(uState / 3.0, 0.0, 1.0));
    pos.y += (structureBlend - 0.35) * heightScale * uNoiseAmp;

    float dist = length(pos.xz - uMouse * 7.5);
    pos.y += exp(-dist * 0.32) * 0.75 * uNoiseAmp * (0.65 + 0.35 * sin(uTime * 2.2 - dist));

    vPosition = pos;
    vElevation = pos.y;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying vec3 vPosition;
  varying float vElevation;
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uAccent;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  void main() {
    float n = noise2d(vUv * 8.0 + uTime * 0.12);
    float elevFactor = clamp(vElevation * 0.45 + 0.42, 0.0, 1.0);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.15, 0.85, elevFactor * 0.75 + n * 0.25));

    vec2 gridUv = fract(vUv * 36.0);
    vec2 gridEdge = step(vec2(0.955), gridUv);
    float grid = max(gridEdge.x, gridEdge.y);

    float contour = smoothstep(0.92, 0.99, abs(sin(vElevation * 8.0)));
    col = mix(col, uAccent, clamp(grid * 0.38 + contour * 0.45, 0.0, 0.85));

    float radialFade = 1.0 - smoothstep(0.32, 0.52, length(vUv - vec2(0.5)));
    gl_FragColor = vec4(col, radialFade * 0.92);
  }
`;

const PALETTES = [
  { accent: '#60a5fa', colorA: 0x0b101b, colorB: 0x1d2d4e, accentHex: 0x60a5fa },
  { accent: '#38bdf8', colorA: 0x0a131f, colorB: 0x164e63, accentHex: 0x38bdf8 },
  { accent: '#a78bfa', colorA: 0x100d1d, colorB: 0x312e81, accentHex: 0xa78bfa },
  { accent: '#f472b6', colorA: 0x140b14, colorB: 0x4a1d3d, accentHex: 0xf472b6 },
] as const;

export interface LeaderScene376 {
  id: string;
  label: string;
  stat: string;
  detail: string;
}

const DEFAULT_SCENES: LeaderScene376[] = [
  { id: '01', label: 'Weekly Rank 1', stat: 'No contests yet', detail: 'Waiting for rated contest entries this week.' },
];

export default function COMP376GlobalLeaders({
  className = '',
  heading = 'Global Top 3',
  subtitle = 'Top 3 overall coders ranked by combined weekly rating gain across all rated contests.',
  scenes,
  onSelectScene,
  eyebrow,
  statsSlot,
  overlaySlot,
}: {
  className?: string;
  heading?: string;
  subtitle?: string;
  scenes?: LeaderScene376[];
  onSelectScene?: (idx: number) => void;
  eyebrow?: string;
  statsSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
} = {}) {
  const activeScenes = scenes?.length ? scenes : DEFAULT_SCENES;
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const scrollProgress = useScrollProgress(scrollWrapRef, isScrollMode);

  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const targetMouse = useRef({ x: 0, y: 0 });
  const smoothMouse = useRef({ x: 0, y: 0 });

  const [state, setState] = useState(0);
  const [error, setError] = useState(false);

  const stateRef = useRef(0);
  const smoothStateRef = useRef(0);
  const reducedRef = useRef(false);
  const isScrollRef = useRef(isScrollMode);
  const scrollProgressRef = useRef(0);
  const scenesLenRef = useRef(activeScenes.length);
  const kickFrameRef = useRef<() => void>(() => {});

  isScrollRef.current = isScrollMode;
  scrollProgressRef.current = scrollProgress;
  scenesLenRef.current = activeScenes.length;

  useEffect(() => {
    kickFrameRef.current();
  }, [scrollProgress, state]);

  useEffect(() => {
    if (!isScrollMode) return;
    const idx = Math.min(activeScenes.length - 1, Math.floor(scrollProgress * activeScenes.length));
    setState((prev) => (prev === idx ? prev : idx));
  }, [isScrollMode, scrollProgress, activeScenes.length]);

  useEffect(() => {
    stateRef.current = Math.min(state, activeScenes.length - 1);
  }, [state, activeScenes.length]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedRef.current = mq.matches;
      kickFrameRef.current();
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    setError(false);

    let disposed = false;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let ro: ResizeObserver | null = null;

    try {
      const width = container.clientWidth || 960;
      const height = container.clientHeight || 680;

      scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x06080d, 0.025);

      camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 100);
      camera.position.set(0, 7.2, 13.5);
      camera.lookAt(0, 0, 0);

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(1);
      renderer.setClearColor(0x06080d, 1);

      const group = new THREE.Group();
      const geometry = new THREE.PlaneGeometry(26, 26, 72, 72);
      geometry.rotateX(-Math.PI / 2);

      const targetColorA = new THREE.Color(PALETTES[0].colorA);
      const targetColorB = new THREE.Color(PALETTES[0].colorB);
      const targetAccent = new THREE.Color(PALETTES[0].accentHex);

      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uNoiseAmp: { value: reducedRef.current ? 0.35 : 1.15 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uState: { value: 0 },
        uColorA: { value: targetColorA.clone() },
        uColorB: { value: targetColorB.clone() },
        uAccent: { value: targetAccent.clone() },
      };

      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = -0.8;
      group.add(mesh);

      const wireGeo = new THREE.PlaneGeometry(24, 24, 24, 24);
      wireGeo.rotateX(-Math.PI / 2);
      const wireMat = new THREE.MeshBasicMaterial({
        color: 0x3b82f6,
        wireframe: true,
        transparent: true,
        opacity: 0.12,
      });
      const wireMesh = new THREE.Mesh(wireGeo, wireMat);
      wireMesh.position.y = -0.82;
      group.add(wireMesh);

      const pCount = 1400;
      const pGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(pCount * 3);
      const colors = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 32;
        positions[i * 3 + 1] = Math.random() * 6.5 - 1.5;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 32;
        colors[i * 3] = 0.45 + Math.random() * 0.4;
        colors[i * 3 + 1] = 0.65 + Math.random() * 0.3;
        colors[i * 3 + 2] = 0.9 + Math.random() * 0.1;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const pMat = new THREE.PointsMaterial({
        size: 0.09,
        vertexColors: true,
        transparent: true,
        opacity: 0.72,
        sizeAttenuation: true,
      });
      const particles = new THREE.Points(pGeo, pMat);
      group.add(particles);

      scene.add(group);

      const handleResize = () => {
        if (!container || !camera || !renderer || disposed) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        kickFrameRef.current();
      };

      ro = new ResizeObserver(handleResize);
      ro.observe(container);

      const start = performance.now();
      const animate = () => {
        rafRef.current = 0;
        if (disposed || !renderer || !scene || !camera) return;
        if (renderer.getContext().isContextLost()) {
          setError(true);
          return;
        }
        if (!reducedRef.current) {
          rafRef.current = requestAnimationFrame(animate);
        }

        const elapsed = reducedRef.current ? 0 : (performance.now() - start) * 0.001;
        const maxState = Math.max(1, scenesLenRef.current - 1);
        const targetState = isScrollRef.current
          ? scrollProgressRef.current * maxState
          : stateRef.current;
        smoothStateRef.current += (targetState - smoothStateRef.current) * 0.09;
        const paletteIdx = Math.min(PALETTES.length - 1, Math.round(smoothStateRef.current));
        const palette = PALETTES[paletteIdx] ?? PALETTES[0];
        smoothMouse.current.x += (targetMouse.current.x - smoothMouse.current.x) * 0.12;
        smoothMouse.current.y += (targetMouse.current.y - smoothMouse.current.y) * 0.12;

        targetColorA.setHex(palette.colorA);
        targetColorB.setHex(palette.colorB);
        targetAccent.setHex(palette.accentHex);

        (uniforms.uColorA.value as THREE.Color).lerp(targetColorA, 0.06);
        (uniforms.uColorB.value as THREE.Color).lerp(targetColorB, 0.06);
        (uniforms.uAccent.value as THREE.Color).lerp(targetAccent, 0.08);
        wireMat.color.lerp(targetAccent, 0.08);

        uniforms.uTime.value = elapsed;
        uniforms.uState.value = smoothStateRef.current;
        uniforms.uNoiseAmp.value = reducedRef.current ? 0.35 : 1.15;
        (uniforms.uMouse.value as THREE.Vector2).set(smoothMouse.current.x, smoothMouse.current.y);

        if (!reducedRef.current) {
          const sp = isScrollRef.current ? scrollProgressRef.current : 0;
          particles.rotation.y = elapsed * 0.025 + sp * 1.4;
          group.rotation.y = isScrollRef.current
            ? (sp - 0.5) * 0.9
            : Math.sin(elapsed * 0.14) * 0.16 + smoothMouse.current.x * 0.22;
          group.rotation.x = isScrollRef.current ? 0.14 + Math.sin(sp * Math.PI) * 0.12 : 0.08 + smoothMouse.current.y * 0.1;
          camera.position.x = isScrollRef.current ? (sp - 0.5) * 3.2 : Math.sin(elapsed * 0.18) * 1.4 + smoothMouse.current.x * 0.9;
          camera.position.z = isScrollRef.current ? 14.5 - sp * 4.2 : 13.5 + Math.cos(elapsed * 0.18) * 0.8;
          camera.lookAt(0, -0.3, 0);
        }

        renderer.render(scene, camera);
      };
      kickFrameRef.current = () => {
        if (disposed || rafRef.current) return;
        rafRef.current = requestAnimationFrame(animate);
      };
      animate();
    } catch {
      setError(true);
    }

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      scene?.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const renderable = obj as THREE.Mesh | THREE.Points;
          renderable.geometry?.dispose();
          const mat = renderable.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat?.dispose();
        }
      });
      renderer?.dispose();
    };
  }, []);

  const handlePointerMove = useCallback((e: MouseEvent | TouchEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const touch = 'touches' in e ? e.touches[0] : null;
    if ('touches' in e && !touch) return;
    const clientX = touch ? touch.clientX : (e as MouseEvent).clientX;
    const clientY = touch ? touch.clientY : (e as MouseEvent).clientY;
    targetMouse.current.x = ((clientX - rect.left) / rect.width - 0.5) * 2;
    targetMouse.current.y = (0.5 - (clientY - rect.top) / rect.height) * 2;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.addEventListener('mousemove', handlePointerMove, { passive: true });
    container.addEventListener('touchmove', handlePointerMove, { passive: true });
    return () => {
      container.removeEventListener('mousemove', handlePointerMove);
      container.removeEventListener('touchmove', handlePointerMove);
    };
  }, [handlePointerMove]);

  const safeIdx = Math.min(state, activeScenes.length - 1);
  const active = activeScenes[safeIdx];
  const palette = PALETTES[safeIdx % PALETTES.length];
  const canOpen = Boolean(onSelectScene && scenes?.length);

  return (
    <div
      ref={scrollWrapRef}
      className={isScrollMode ? 'relative w-full min-h-[380vh] overflow-x-clip bg-[#06080d]' : 'relative w-full'}
    >
      <section
        ref={containerRef}
        aria-label={heading}
        className={`${
          isScrollMode
            ? 'sticky top-0 h-screen min-h-[600px] w-full bg-[#06080d] text-white overflow-y-auto md:overflow-hidden select-none'
            : 'relative w-full min-h-screen bg-[#06080d] text-white overflow-hidden select-none'
        } ${className}`}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 z-0 w-full h-full block pointer-events-none"
        />

        {error && (
          <div className="relative z-20 m-8 inline-block rounded-lg border border-sky-400/30 bg-[#0b0e14]/90 px-5 py-3 text-xs font-mono text-sky-200">
            Graphics view unavailable — displaying standings list
          </div>
        )}

        <div className="relative z-10 flex h-full min-h-screen flex-col justify-between p-5 sm:p-8 lg:p-10 pointer-events-none">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <div className="mb-3 h-px w-20 bg-sky-400/60" />
              <p className="text-[11px] font-mono font-bold uppercase tracking-[0.26em] text-sky-300">
                {eyebrow ?? `${heading} · Rank ${String(safeIdx + 1).padStart(2, '0')} of ${String(activeScenes.length).padStart(2, '0')}`}
              </p>
              {overlaySlot ? (
                <>
                  <h2 className="mt-1.5 text-3xl sm:text-5xl font-black tracking-tight text-white leading-none">
                    {heading}
                  </h2>
                  <p className="mt-2 text-xs sm:text-sm text-slate-200 max-w-lg leading-relaxed">
                    {subtitle}
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!canOpen}
                    onClick={() => canOpen && onSelectScene?.(safeIdx)}
                    className={`pointer-events-auto mt-2 text-left bg-transparent border-none p-0 ${canOpen ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <span className="block text-3xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase text-white leading-none">
                      {active.label}
                    </span>
                    <span
                      className="mt-2.5 block text-lg sm:text-2xl font-mono font-bold"
                      style={{ color: palette.accent }}
                    >
                      {active.stat}
                    </span>
                  </button>
                  <p className="mt-3 text-xs sm:text-sm font-mono text-slate-200/85 leading-relaxed">
                    {active.detail}
                  </p>
                  <p className="mt-2 text-xs text-slate-300 max-w-md">
                    {subtitle}
                  </p>
                  {canOpen && (
                    <button
                      type="button"
                      onClick={() => onSelectScene?.(safeIdx)}
                      className="pointer-events-auto mt-5 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#0b101b]/80 px-5 py-2.5 text-xs font-mono font-bold uppercase tracking-widest text-white hover:bg-white/15 cursor-pointer"
                    >
                      <span>Open full profile</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="pointer-events-auto flex flex-col sm:items-end gap-2">
              {statsSlot}
              {!overlaySlot && activeScenes.map((s, idx) => {
                const isSelected = idx === safeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setState(idx);
                      if (canOpen) onSelectScene?.(idx);
                    }}
                    aria-pressed={isSelected}
                    className={`rounded-full border px-4 py-2 text-xs font-mono uppercase tracking-wider transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer ${
                      isSelected
                        ? 'border-white/60 bg-white/15 text-white'
                        : 'border-white/20 bg-[#0b101b]/75 text-slate-300 hover:border-white/40 hover:text-white'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')} · {s.label} ({s.stat})
                  </button>
                );
              })}
            </div>
          </div>

          {overlaySlot && (
            <div className="relative z-20 w-full max-w-7xl mx-auto my-auto py-3 pointer-events-auto">
              {overlaySlot}
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-4">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-slate-300">
              {overlaySlot ? 'Scroll slowly to sweep across all 4 terrain states · Click any user to open profile' : `Scroll to step through the top ${activeScenes.length} coders`}
            </span>
            <div className="pointer-events-auto flex items-center gap-2">
              {overlaySlot && (
                <div className="flex items-center gap-1">
                  {activeScenes.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setState(idx);
                        const wrap = scrollWrapRef.current;
                        if (wrap && isScrollMode) {
                          const travel = Math.max(1, wrap.offsetHeight - window.innerHeight);
                          const top = window.scrollY + wrap.getBoundingClientRect().top + (idx / Math.max(1, activeScenes.length - 1)) * travel;
                          window.scrollTo({ top, behavior: reducedRef.current ? 'auto' : 'smooth' });
                        }
                      }}
                      className="px-2 py-1 rounded border font-mono text-[10px] font-bold cursor-pointer"
                      style={{
                        borderColor: idx === safeIdx ? palette.accent : 'rgba(255,255,255,0.22)',
                        backgroundColor: idx === safeIdx ? palette.accent : 'rgba(11,16,27,0.9)',
                        color: idx === safeIdx ? '#06080d' : '#e2e8f0',
                      }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              )}
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0b101b]/85 px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-white">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.accent }} />
                {overlaySlot ? `${active.label} · ${Math.round(scrollProgress * 100)}%` : `Rank ${safeIdx + 1} of ${activeScenes.length}`}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
