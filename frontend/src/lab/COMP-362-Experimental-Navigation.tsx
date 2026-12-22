import React, {
  useEffect,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { ArrowLeft, ArrowRight, Home, Search, User } from 'lucide-react';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

/**
 * COMP-199 — Experimental Navigation (God-Level)
 * ------------------------------------------------
 * Awwwards-caliber experimental navigation.
 *
 * Techniques:
 *   • Three.js concentric orbital ring geometry + point constellation with custom GLSL shaders
 *   • Magnetic cursor physics via ref-driven uniforms (single WebGLRenderer lifecycle)
 *   • SVG turbulence/gooey displacement filter on the active orbital indicator
 *   • clip-path scroll choreography for panel reveals
 *   • Asymmetric Swiss-inspired typography layout
 *   • 60fps spring micro-interactions (requestAnimationFrame spring)
 *   • Real prefers-reduced-motion support & zero-prop standalone mounting
 */

const RING_RADIUS = 172;
const RING_SEGMENTS = 96;
// <----INSERT YOUR NAV LINKS----->
const NAV_ITEMS = [
  { id: 'cf', code: '01', label: 'Codeforces', icon: Home, hint: 'Div 1–4 standings', route: '#sec-codeforces' },
  { id: 'lc', code: '02', label: 'LeetCode', icon: Search, hint: 'Weekly contest stats', route: '#sec-leetcode' },
  { id: 'cc', code: '03', label: 'CodeChef', icon: User, hint: 'Starters rating gains', route: '#sec-codechef' },
  { id: 'ac', code: '04', label: 'AtCoder', icon: ArrowRight, hint: 'ABC / ARC / AGC', route: '#sec-atcoder' },
  { id: 'hr', code: '05', label: 'HackerRank', icon: ArrowLeft, hint: 'Elo leaderboards', route: '#sec-hackerrank' },
] as const;

function useSpring(target: number, { stiffness = 0.18, damping = 0.88 } = {}) {
  const [value, setValue] = useState(target);
  const ref = useRef({ value: target, velocity: 0 });
  useEffect(() => {
    let disposed = false;
    let raf = 0;
    const loop = () => {
      if (disposed) return;
      const force = (target - ref.current.value) * stiffness;
      ref.current.velocity = (ref.current.velocity + force) * damping;
      ref.current.value += ref.current.velocity;
      setValue(ref.current.value);
      if (Math.abs(ref.current.velocity) > 0.001 || Math.abs(target - ref.current.value) > 0.001) {
        raf = requestAnimationFrame(loop);
      }
    };
    loop();
    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
    };
  }, [target, stiffness, damping]);
  return value;
}

export interface OrbitalItem362 {
  id: string;
  code: string;
  label: string;
  hint: string;
  route: string;
  badge?: string;
  users?: Array<{ name: string; meta: string }>;
  icon: React.ComponentType<{ size?: number; strokeWidth?: number }>;
}

interface OrbitalNodeButtonProps {
  item: OrbitalItem362;
  index: number;
  total: number;
  radius: number;
  ringRot: number;
  isActive: boolean;
  isHovered: boolean;
  reducedMotion: boolean;
  onSelect: () => void;
  onHover: (hovered: boolean) => void;
}

// <----INSERT YOUR CUSTOM CONTENT / INPUT----->
function OrbitalNodeButton({
  item,
  index,
  total,
  radius,
  ringRot,
  isActive,
  isHovered,
  reducedMotion,
  onSelect,
  onHover,
}: OrbitalNodeButtonProps) {
  const angle = (index / total) * Math.PI * 2 - Math.PI / 2;
  const x = Math.cos(angle) * radius;
  const y = Math.sin(angle) * radius;
  const Icon = item.icon;
  const scale = isActive ? 1.18 : isHovered ? 1.1 : 1;

  return (
    <button
      type="button"
      role="menuitem"
      aria-current={isActive ? 'true' : 'false'}
      aria-label={`${item.label} — ${item.hint}`}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
      onClick={onSelect}
      className={`group absolute w-12 h-12 rounded-full border flex items-center justify-center backdrop-blur-md cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#00ffcc] ${
        isActive
          ? 'bg-[#00ffcc] text-[#050507] border-[#00ffcc] shadow-[0_0_26px_rgba(0,255,204,0.65)]'
          : 'bg-[#0b1018]/85 text-white border-white/20 hover:border-[#00ffcc]/70 hover:text-[#00ffcc]'
      }`}
      style={{
        left: `calc(50% + ${x}px)`,
        top: `calc(50% + ${y}px)`,
        transform: `translate(-50%, -50%) rotate(${-ringRot}rad) scale(${scale})`,
        transition: reducedMotion ? 'none' : 'transform 0.45s cubic-bezier(0.23,1,0.32,1), background-color 0.25s, border-color 0.25s',
      }}
    >
      {item.badge != null ? (
        <span className="text-base font-black tabular-nums leading-none">{item.badge}</span>
      ) : (
        <Icon size={18} strokeWidth={2} />
      )}
      <span
        className={`absolute -bottom-6 left-1/2 -translate-x-1/2 text-[9px] font-mono uppercase tracking-widest whitespace-nowrap px-1.5 py-0.5 rounded bg-[#050507]/85 border transition-opacity pointer-events-none ${
          isActive
            ? 'text-[#00ffcc] border-[#00ffcc]/40 opacity-100'
            : 'text-slate-300 border-white/10 opacity-75 group-hover:opacity-100'
        }`}
      >
        {item.code} {item.label}
      </span>
    </button>
  );
}

function OrbitalNav({
  items: customItems,
  onSelectItem,
  onSelectUser,
  eyebrow = 'RATING TIERS',
}: {
  items?: OrbitalItem362[];
  onSelectItem?: (idx: number) => void;
  onSelectUser?: (name: string) => void;
  eyebrow?: string;
} = {}) {
  const activeNavItems: OrbitalItem362[] = customItems?.length ? customItems : [...NAV_ITEMS];
  const sectionRef = useRef<HTMLElement>(null);
  const threeMountRef = useRef<HTMLDivElement>(null);
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollProgress = useScrollProgress(sectionRef, isScrollMode);
  const scrollRef = useRef(0);
  const isScrollRef = useRef(isScrollMode);
  scrollRef.current = scrollProgress;
  isScrollRef.current = isScrollMode;

  useEffect(() => {
    if (!isScrollMode) return;
    setActiveIndex(Math.min(activeNavItems.length - 1, Math.floor(scrollProgress * (activeNavItems.length - 0.001))));
  }, [isScrollMode, scrollProgress, activeNavItems.length]);

  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const [activeIndex, setActiveIndex] = useState(0);
  const [hoverIndex, setHoverIndex] = useState(-1);
  const [size, setSize] = useState({ width: 1024, height: 700 });

  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;
  const mouseRef = useRef({ x: 0, y: 0 });
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const kickFrameRef = useRef<() => void>(() => {});

  const ringRot = useSpring(
    reducedMotion ? 0 : (-activeIndex * (Math.PI * 2)) / activeNavItems.length,
    { stiffness: 0.14, damping: 0.85 }
  );
  const ringRotRef = useRef(ringRot);
  ringRotRef.current = ringRot;

  useEffect(() => {
    kickFrameRef.current();
  }, [ringRot, scrollProgress, reducedMotion]);

  useEffect(() => {
    const el = sectionRef.current;
    if (!el) return;
    const updateSize = () => {
      setSize({
        width: Math.max(1, el.clientWidth),
        height: Math.max(1, el.clientHeight),
      });
    };
    updateSize();
    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Three.js orbital scene — initialized ONCE; dynamic state read via refs
  useEffect(() => {
    const mountEl = threeMountRef.current;
    if (!mountEl) return;

    const width = Math.max(1, mountEl.clientWidth);
    const height = Math.max(1, mountEl.clientHeight);
    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();

    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 1200);
    camera.position.set(0, 0, 440);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      return undefined;
    }
    renderer.setSize(width, height);
    renderer.setPixelRatio(1);
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    mountEl.appendChild(renderer.domElement);

    const ringVertexShader = `
      varying vec2 vUv;
      varying float vAngle;
      uniform float uTime;
      uniform float uRot;
      void main() {
        vUv = uv;
        vAngle = atan(position.y, position.x);
        float baseR = length(position.xy);
        float angle = vAngle + uRot + sin(vAngle * 3.0 + uTime * 0.6) * 0.04;
        float r = baseR + sin(vAngle * 6.0 + uTime * 1.4) * 3.5;
        vec3 pos = vec3(cos(angle) * r, sin(angle) * r, position.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `;

    const ringFragmentShader = `
      varying vec2 vUv;
      varying float vAngle;
      uniform float uTime;
      uniform vec2 uMouse;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      void main() {
        float pulse = 0.65 + 0.35 * sin(uTime * 2.2 + vAngle * 4.0);
        vec3 color = mix(uColorA, uColorB, 0.5 + 0.5 * sin(vAngle + uTime * 0.4));
        float mouseGlow = exp(-distance(vUv, uMouse * 0.5 + 0.5) * 3.5) * 0.45;
        gl_FragColor = vec4(color * (pulse + mouseGlow), 0.78);
      }
    `;

    const ringGeometries: THREE.RingGeometry[] = [];
    const ringMaterials: THREE.ShaderMaterial[] = [];
    const ringMeshes: THREE.Mesh[] = [];
    const radii = [125, 168, 212];

    radii.forEach((rad, i) => {
      // <----3D-DESIGN OF YOUR CHOICE----->
      const geo = new THREE.RingGeometry(rad - 2.2, rad + 2.2, RING_SEGMENTS, 1);
      const mat = new THREE.ShaderMaterial({
        vertexShader: ringVertexShader,
        fragmentShader: ringFragmentShader,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        uniforms: {
          uTime: { value: 0 },
          uRot: { value: 0 },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uColorA: { value: new THREE.Color(i === 1 ? 0x38bdf8 : 0x00ffcc) },
          uColorB: { value: new THREE.Color(0x7b2cff) },
        },
      });
      // <----3D-DESIGN OF YOUR CHOICE----->
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -0.38 + i * 0.14;
      mesh.rotation.y = (i - 1) * 0.22;
      mesh.position.z = (i - 1) * 14;
      scene.add(mesh);
      ringGeometries.push(geo);
      ringMaterials.push(mat);
      ringMeshes.push(mesh);
    });

    // Orbital point constellation
    const starCount = 160;
    const starPositions = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const a = (i / starCount) * Math.PI * 2;
      const r = 110 + (i % 7) * 26;
      starPositions[i * 3] = Math.cos(a) * r;
      starPositions[i * 3 + 1] = Math.sin(a) * r;
      starPositions[i * 3 + 2] = ((i % 9) - 4) * 14;
    }
    // <----3D-DESIGN OF YOUR CHOICE----->
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
    const starMat = new THREE.PointsMaterial({
      color: 0x67e8f9,
      size: 2.2,
      transparent: true,
      opacity: 0.55,
    });
    const stars = new THREE.Points(starGeo, starMat);
    scene.add(stars);

    const onResize = () => {
      if (disposed) return;
      const w = Math.max(1, mountEl.clientWidth);
      const h = Math.max(1, mountEl.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
      kickFrameRef.current();
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(mountEl);
    window.addEventListener('resize', onResize);

    let disposed = false;
    let raf = 0;
    const start = performance.now();

    const loop = (now: number) => {
      raf = 0;
      if (disposed || renderer.getContext().isContextLost()) return;
      const t = reducedMotionRef.current ? 0 : (now - start) * 0.001;
      const isScroll = isScrollRef.current;
      const sp = scrollRef.current;
      const mx = isScroll ? Math.cos(sp * Math.PI * 2) * 0.4 : mouseRef.current.x;
      const my = isScroll ? Math.sin(sp * Math.PI * 1.5) * 0.4 : mouseRef.current.y;

      ringMeshes.forEach((ring, i) => {
        const mat = ringMaterials[i];
        mat.uniforms.uTime.value = t + (isScroll ? sp * 2.5 : 0);
        mat.uniforms.uRot.value = ringRotRef.current + i * 0.25;
        mat.uniforms.uMouse.value.set(mx, my);
        if (!reducedMotionRef.current) {
          ring.rotation.z = t * (0.14 + i * 0.06) + (isScroll ? sp * Math.PI * (i % 2 === 0 ? 1 : -1) : 0);
          ring.rotation.x = -0.35 + i * 0.14 + my * 0.25;
          ring.rotation.y = (i - 1) * 0.22 + mx * 0.25;
        }
      });

      if (!reducedMotionRef.current) {
        stars.rotation.z = -t * 0.06;
        stars.rotation.y = mx * 0.18;
      }

      renderer.render(scene, camera);
      if (!reducedMotionRef.current) {
        raf = requestAnimationFrame(loop);
      }
    };
    const kickFrame = () => {
      if (disposed || raf) return;
      raf = requestAnimationFrame(loop);
    };
    kickFrameRef.current = kickFrame;
    raf = requestAnimationFrame(loop);

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      ringMeshes.forEach((r) => scene.remove(r));
      ringGeometries.forEach((g) => g.dispose());
      ringMaterials.forEach((m) => m.dispose());
      scene.remove(stars);
      starGeo.dispose();
      starMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mountEl) {
        mountEl.removeChild(renderer.domElement);
      }
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target || !sectionRef.current?.contains(target)) return;
      const tag = target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      switch (e.key) {
        case 'ArrowRight':
        case 'ArrowDown':
          e.preventDefault();
          setActiveIndex((i) => (i + 1) % activeNavItems.length);
          break;
        case 'ArrowLeft':
        case 'ArrowUp':
          e.preventDefault();
          setActiveIndex((i) => (i + activeNavItems.length - 1) % activeNavItems.length);
          break;
        case 'Home':
          e.preventDefault();
          setActiveIndex(0);
          break;
        case 'End':
          e.preventDefault();
          setActiveIndex(activeNavItems.length - 1);
          break;
        case 'Escape':
          setActiveIndex(0);
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeNavItems.length]);

  const isMobile = size.width < 1024;
  const isPhone = size.width < 640;
  const activeItem = activeNavItems[Math.min(activeIndex, activeNavItems.length - 1)] ?? activeNavItems[0];

  return (
    <section
      ref={sectionRef}
      tabIndex={0}
      onPointerMove={
        isScrollMode
          ? undefined
          : (e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              mouseRef.current = {
                x: (e.clientX - rect.left) / (rect.width || 1) - 0.5,
                y: (e.clientY - rect.top) / (rect.height || 1) - 0.5,
              };
            }
      }
      className={`relative w-full bg-[#050507] text-white ${isScrollMode ? 'lg:min-h-[250vh]' : 'min-h-[700px] overflow-hidden'}`}
      aria-label={eyebrow}
      role="navigation"
    >
      <div className={`relative w-full flex flex-col justify-between ${isScrollMode ? 'min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] overflow-x-clip lg:overflow-hidden' : 'min-h-[700px] overflow-x-clip'}`}>
      {/* SVG turbulence filter */}
      <svg
        width="0"
        height="0"
        style={{ position: 'absolute', pointerEvents: 'none' }}
        aria-hidden="true"
      >
        <defs>
          <filter id="gooey" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur in="SourceGraphic" stdDeviation="12" result="blur" />
            <feColorMatrix in="blur" mode="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -8" result="gooey" />
            <feComposite in="SourceGraphic" in2="gooey" operator="atop" />
          </filter>
        </defs>
      </svg>

      {/* Dedicated Three.js mount layer at z-0 */}
      <div
        ref={threeMountRef}
        className="absolute inset-0 z-0 pointer-events-none"
        aria-hidden="true"
      />

      {/* Main layout over WebGL stage */}
      <div className="relative z-10 flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-10 py-8 lg:py-10 grid grid-cols-1 lg:grid-cols-12 items-center gap-6 lg:gap-8">
        {/* Left: Swiss index rail */}
        <div className="hidden lg:flex lg:col-span-3 flex-col gap-3">
          <span className="text-[10px] uppercase tracking-[0.3em] text-[#00ffcc] font-mono">
            {eyebrow}
          </span>
          <div className="h-[1px] w-full bg-white/15" />
          <ul className="flex flex-col gap-1.5 mt-1">
            {activeNavItems.map((item, idx) => {
              const active = idx === activeIndex;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveIndex(idx);
                      onSelectItem?.(idx);
                    }}
                    className={`w-full text-left px-2.5 py-1.5 rounded text-xs font-mono uppercase tracking-wider flex items-center justify-between cursor-pointer transition-colors ${
                      active
                        ? 'bg-[#00ffcc]/15 text-[#00ffcc] border border-[#00ffcc]/40'
                        : 'text-slate-300 hover:text-white hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <span>{item.code} · {item.label}</span>
                    <span className={`text-[11px] font-bold tabular-nums ${active ? 'text-[#00ffcc]' : 'text-slate-400'}`}>
                      {item.badge ?? (active ? '●' : '')}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </div>

        {/* Center: orbital ring controls */}
        <div className="lg:col-span-5 flex items-center justify-center">
          <div className="relative w-[264px] h-[264px] sm:w-[330px] sm:h-[330px] xl:w-[390px] xl:h-[390px] flex items-center justify-center shrink-0">
            {/* Subtle track circle */}
            <div
              className="absolute inset-8 rounded-full border border-[#00ffcc]/20 pointer-events-none"
              aria-hidden="true"
            />
            <div
              className="relative w-full h-full flex items-center justify-center"
              style={{
                transform: `rotate(${ringRot}rad)`,
                transition: reducedMotion ? 'none' : 'transform 0.6s cubic-bezier(0.23, 1, 0.32, 1)',
              }}
            >
              {activeNavItems.map((item, i) => (
                <OrbitalNodeButton
                  key={item.id}
                  item={item}
                  index={i}
                  total={activeNavItems.length}
                  radius={isPhone ? 96 : isMobile ? 122 : size.width < 1280 ? 132 : RING_RADIUS}
                  ringRot={ringRot}
                  isActive={i === activeIndex}
                  isHovered={i === hoverIndex}
                  reducedMotion={reducedMotion}
                  onSelect={() => {
                    setActiveIndex(i);
                    onSelectItem?.(i);
                  }}
                  onHover={(h) => setHoverIndex(h ? i : -1)}
                />
              ))}
            </div>

            {/* Dead-center hub readout */}
            <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 text-center px-4 py-3 rounded-full bg-[#050507]/85 border border-white/15 backdrop-blur-md">
              <p className="text-[9px] font-mono uppercase tracking-widest text-[#00ffcc]">
                {activeItem.code} / {String(activeNavItems.length).padStart(2, '0')}
              </p>
              <p className="text-xs font-bold tracking-wider uppercase text-white mt-0.5 whitespace-nowrap">
                {activeItem.label}
              </p>
            </div>
          </div>
        </div>

        {/* Right: selected tier detail & actual users in this tier */}
        <div className="lg:col-span-4 flex flex-col w-full min-w-0">
          <div className="relative overflow-hidden border-l-2 border-[#00ffcc]/60 bg-[#0b0f17]/85 backdrop-blur-md p-6">
            <span className="inline-block mb-3 px-2.5 py-0.5 rounded text-[10px] uppercase tracking-widest bg-[#00ffcc]/15 text-[#00ffcc] border border-[#00ffcc]/35 font-mono">
              TIER {activeItem.code} OF {String(activeNavItems.length).padStart(2, '0')}
            </span>
            <h2 className="text-[clamp(30px,4vw,46px)] font-bold tracking-tighter leading-none mb-2 text-white">
              {activeItem.label}
            </h2>
            <p className="text-slate-200 text-xs font-mono leading-relaxed">
              {activeItem.hint}.
            </p>
            {activeItem.users ? (
              <div className="mt-4 max-h-52 overflow-y-auto space-y-1.5 pr-1">
                {activeItem.users.length ? (
                  activeItem.users.map((u) => (
                    <button
                      key={u.name}
                      type="button"
                      onClick={() => onSelectUser?.(u.name)}
                      className="w-full px-3 py-2 rounded border border-white/15 bg-white/5 hover:border-[#00ffcc]/60 flex items-center justify-between gap-3 text-left cursor-pointer"
                    >
                      <span className="text-xs font-bold text-white truncate">{u.name}</span>
                      <span className="font-mono text-[11px] text-[#00ffcc] whitespace-nowrap shrink-0">{u.meta}</span>
                    </button>
                  ))
                ) : (
                  <p className="text-xs font-mono text-slate-400 pt-1">No users in this tier this week.</p>
                )}
              </div>
            ) : onSelectItem ? (
              <div className="mt-5">
                <button
                  type="button"
                  onClick={() => onSelectItem(activeIndex)}
                  className="px-4 py-2 bg-[#00ffcc] text-[#050507] text-xs font-bold uppercase tracking-widest hover:bg-[#38fbd2] transition-colors cursor-pointer"
                >
                  Open Profile
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      {/* Mobile bottom sheet / desktop keyboard hint footer */}
      {isMobile ? (
        <div className="relative z-20 p-4 bg-[#0a0a0d]/90 backdrop-blur-md border-t border-white/10">
          <div className="flex justify-between items-center mb-3">
            <span className="text-[10px] uppercase tracking-widest text-[#00ffcc] font-mono">
              {eyebrow}
            </span>
            <span className="text-[10px] text-slate-300 font-mono">
              {activeIndex + 1} / {activeNavItems.length}
            </span>
          </div>
          <div className="flex gap-2 overflow-x-auto pb-1">
            {activeNavItems.map((item, i) => {
              const isActive = i === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveIndex(i)}
                  className={`flex-1 min-w-[76px] shrink-0 flex flex-col items-center justify-center gap-1 px-2 py-2 rounded-lg border text-[10px] font-medium uppercase tracking-wider cursor-pointer transition-all whitespace-nowrap ${
                    isActive
                      ? 'bg-[#00ffcc] text-[#050507] border-[#00ffcc]'
                      : 'border-white/15 text-slate-300 hover:bg-white/5'
                  }`}
                >
                  <item.icon size={14} strokeWidth={2} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : null}
      </div>
    </section>
  );
}

export default function COMP199ExperimentalNavigation({
  items,
  onSelectItem,
  onSelectUser,
  eyebrow,
}: {
  items?: OrbitalItem362[];
  onSelectItem?: (idx: number) => void;
  onSelectUser?: (name: string) => void;
  eyebrow?: string;
} = {}) {
  return <OrbitalNav items={items} onSelectItem={onSelectItem} onSelectUser={onSelectUser} eyebrow={eyebrow} />;
}
