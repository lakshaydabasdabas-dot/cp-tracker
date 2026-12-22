import * as React from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

interface NavItem {
  id: string;
  label: string;
  hint: string;
  color: string;
}

// <----INSERT YOUR TYPOGRAPHY / COPY----->
const ITEMS: NavItem[] = [
  { id: 'solves', label: 'CONTEST SOLVES', hint: 'Most contest problems solved this week', color: '#fbbf24' },
  { id: 'debuts', label: 'DEBUT', hint: 'First contest rookies', color: '#38bdf8' },
  { id: 'gains', label: 'GAINS', hint: 'Max rating delta', color: '#34d399' },
  { id: 'shame', label: 'INACTIVE', hint: 'Inactive users roster', color: '#fb7185' },
];

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const VERTEX_SHADER = `
  uniform float uTime;
  uniform float uScroll;
  uniform vec2 uMouse;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDist;
  void main() {
    float angle = atan(position.y, position.x) + uTime * 0.16 + uScroll * 4.5;
    float r = length(position.xy) * (1.0 + sin(uTime + angle * 3.0) * 0.06 + uScroll * 0.28);
    vec2 orbitPos = vec2(cos(angle) * r, sin(angle) * r);
    vec2 toMouse = orbitPos - uMouse;
    float dist = length(toMouse);
    float repel = 1.0 - smoothstep(0.0, 140.0, dist);
    if (dist > 0.001) {
      orbitPos += normalize(toMouse) * repel * 34.0;
    }
    vec3 pos = vec3(orbitPos, sin(uTime + angle * 2.0 + uScroll * 6.0) * 4.0);
    vColor = color;
    vAlpha = 0.55 + sin(uTime * 1.4 + angle) * 0.35;
    vDist = dist;
    gl_PointSize = 3.5 + vAlpha * 3.0 + repel * 2.5 + uScroll * 1.8;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const FRAGMENT_SHADER = `
  uniform float uTime;
  uniform vec3 uAccent;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vDist;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float alpha = vAlpha * (1.0 - smoothstep(0.08, 0.5, d));
    vec3 tint = mix(vColor, uAccent, 0.65);
    vec3 glow = tint * (0.85 + 0.3 * sin(uTime * 2.0 + vDist * 0.03));
    gl_FragColor = vec4(glow, alpha);
  }
`;

function useReducedMotion() {
  const [reduced, setReduced] = React.useState(false);
  React.useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const h = () => setReduced(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  return reduced;
}

// <----INSERT YOUR TYPOGRAPHY / COPY----->
export default function COMP019ExperimentalNavigationHero({
  className = '',
  items: customItems,
  onSelectItem,
}: {
  className?: string;
  items?: NavItem[];
  onSelectItem?: (idx: number) => void;
}) {
  const navList = customItems?.length ? customItems : ITEMS;
  const [activeIndex, setActiveIndex] = React.useState(0);
  const [isMobile, setIsMobile] = React.useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  const outerRef = React.useRef<HTMLElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const reducedMotion = useReducedMotion();
  const isScrollMode = useInteractionMode() === 'scroll';
  const scrollProgress = useScrollProgress(outerRef, isScrollMode);
  const scrollRef = React.useRef(0);
  scrollRef.current = scrollProgress;
  const isScrollModeRef = React.useRef(isScrollMode);
  isScrollModeRef.current = isScrollMode;

  const safeActiveIdx = Math.min(activeIndex, navList.length - 1);
  const mouseRef = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const item = navList[safeActiveIdx] ?? navList[0];
  const accentColorRef = React.useRef<string>(item.color);
  accentColorRef.current = item.color;
  const navColorsKey = navList.map((n) => n.color).join('|');
  const navListRef = React.useRef(navList);
  navListRef.current = navList;

  React.useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  React.useEffect(() => {
    if (activeIndex >= navList.length) {
      setActiveIndex(Math.max(0, navList.length - 1));
    }
  }, [activeIndex, navList.length]);

  React.useEffect(() => {
    if (!isScrollMode) return;
    const nextIdx = Math.min(navList.length - 1, Math.floor(scrollProgress * navList.length));
    setActiveIndex(nextIdx);
  }, [isScrollMode, scrollProgress, navList.length]);

  const navigate = React.useCallback((dir: number) => {
    setActiveIndex((prev) => (prev + dir + navList.length) % navList.length);
  }, [navList.length]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.target instanceof Node) || !containerRef.current?.contains(e.target)) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        e.preventDefault();
        navigate(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        e.preventDefault();
        navigate(-1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [navigate]);

  // Single-mount Three.js orbital particle ring with cursor repulsion & proper disposal
  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let disposed = false;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      return;
    }

    const w0 = container.clientWidth || 800;
    const h0 = container.clientHeight || 700;
    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-w0 / 2, w0 / 2, h0 / 2, -h0 / 2, 0.1, 100);
    camera.position.z = 10;

    renderer.setSize(w0, h0, false);
    renderer.setPixelRatio(1);

    const count = 320;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2;
      const radius = 145 + Math.random() * 95;
      positions[i * 3] = Math.cos(angle) * radius;
      positions[i * 3 + 1] = Math.sin(angle) * radius - 55;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 4;
      tmpColor.set(navListRef.current[i % navListRef.current.length].color);
      colors[i * 3] = tmpColor.r;
      colors[i * 3 + 1] = tmpColor.g;
      colors[i * 3 + 2] = tmpColor.b;
    }

    // <----3D-DESIGN OF YOUR CHOICE----->
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    // <----3D-DESIGN OF YOUR CHOICE----->
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uScroll: { value: 0 },
        uMouse: { value: new THREE.Vector2(9999, 9999) },
        uAccent: { value: new THREE.Color(accentColorRef.current) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });

    // <----3D-DESIGN OF YOUR CHOICE----->
    const points = new THREE.Points(geometry, material);
    scene.add(points);

    const onResize = () => {
      if (disposed || !container) return;
      const w = container.clientWidth || 800;
      const h = container.clientHeight || 700;
      camera.left = -w / 2;
      camera.right = w / 2;
      camera.top = h / 2;
      camera.bottom = -h / 2;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(container);

    let rafId = 0;
    let time = 0;
    const targetAccent = new THREE.Color();

    const tick = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      if (!reducedMotion) {
        rafId = requestAnimationFrame(tick);
        time += 0.015;
      }
      material.uniforms.uTime.value = time;
      material.uniforms.uScroll.value += ((isScrollModeRef.current ? scrollRef.current : 0) - material.uniforms.uScroll.value) * 0.25;
      targetAccent.set(accentColorRef.current);
      material.uniforms.uAccent.value.lerp(targetAccent, 0.08);

      const rect = container.getBoundingClientRect();
      if (rect.width && rect.height) {
        const mx = mouseRef.current.x - rect.width / 2;
        const my = -(mouseRef.current.y - rect.height / 2);
        material.uniforms.uMouse.value.set(mx, my);
      }

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      material.dispose();
      geometry.dispose();
      renderer.dispose();
    };
  }, [reducedMotion, navColorsKey]);

  const scrollPct = Math.round(scrollProgress * 100);
  const angleStep = 360 / Math.max(1, navList.length);
  const orbitAngle = isScrollMode && !reducedMotion ? scrollProgress * 360 : (safeActiveIdx * angleStep) % 360;

  return (
    <section
      ref={outerRef}
      role="region"
      tabIndex={0}
      aria-label="Most contest problems solved"
      className={`relative w-full ${isScrollMode ? 'min-h-[260vh] overflow-x-clip' : 'min-h-[700px] overflow-hidden'} bg-[#0a0b14] text-[#f8fafc] ${className}`}
    >
      <div
        ref={containerRef}
        onPointerMove={(e) => {
          const rect = containerRef.current?.getBoundingClientRect();
          if (!rect) return;
          mouseRef.current = { x: e.clientX - rect.left, y: e.clientY - rect.top };
        }}
        className={
          isScrollMode
            ? 'sticky top-0 h-screen min-h-[600px] w-full flex flex-col items-center justify-center overflow-y-auto lg:overflow-hidden overflow-x-clip py-8 px-4 sm:px-6'
            : 'relative min-h-[700px] w-full flex flex-col items-center justify-center overflow-x-clip py-14 px-4 sm:px-6'
        }
      >
      <div
        className="absolute inset-0 z-0 pointer-events-none opacity-30"
        style={{
          background: `radial-gradient(circle at 50% 40%, ${item.color}66 0%, transparent 52%)`,
        }}
        aria-hidden="true"
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      />

      {isScrollMode && (
        <div className="relative z-10 w-full max-w-2xl mb-4 flex items-center gap-3">
          <div className="h-[2px] flex-1 bg-white/15 overflow-hidden rounded-full">
            <div className="h-full transition-colors duration-300" style={{ width: `${scrollPct}%`, backgroundColor: item.color }} />
          </div>
          <span className="text-[11px] font-mono font-bold tracking-[0.22em] uppercase" style={{ color: item.color }}>
            TOP SOLVERS · {String(scrollPct).padStart(2, '0')}%
          </span>
        </div>
      )}

      <div className="relative z-10 flex flex-col items-center gap-4 text-center max-w-2xl">
        <p className="text-xs tracking-[0.38em] uppercase text-[#94a3b8] font-mono font-medium">
          Most Contest Problems Solved This Week
        </p>
        <h1
          onClick={() => onSelectItem?.(safeActiveIdx)}
          className={`text-4xl sm:text-5xl md:text-7xl lg:text-8xl font-black tracking-tighter leading-none break-words max-w-full transition-colors duration-500 ${onSelectItem ? 'cursor-pointer' : ''}`}
          style={{ color: item.color }}
        >
          {item.label}
        </h1>
        <p className="text-sm md:text-base text-[#cbd5e1] leading-relaxed">
          {item.hint}. Click any coder name to open their full profile.
        </p>
      </div>

      <nav
        aria-label="Top contest problem solvers"
        className="relative z-10 mt-8 w-[264px] h-[264px] sm:w-[320px] sm:h-[320px] md:w-[340px] md:h-[340px] rounded-full border border-white/15 bg-[#111322]/65 backdrop-blur-md flex items-center justify-center shrink-0"
        style={isScrollMode && !reducedMotion ? { transform: `rotate(${orbitAngle}deg)` } : undefined}
      >
        {/* Center coordinate marker */}
        <div
          className="w-20 h-20 rounded-full border flex items-center justify-center text-[10px] font-mono tracking-widest uppercase transition-colors duration-300"
          style={{
            borderColor: `${item.color}66`,
            color: item.color,
            transform: isScrollMode && !reducedMotion ? `rotate(${-orbitAngle}deg)` : undefined,
          }}
        >
          {String(safeActiveIdx + 1).padStart(2, '0')}/{String(navList.length).padStart(2, '0')}
        </div>

        {navList.map((n, i) => {
          const angle = i * angleStep * (Math.PI / 180);
          const isActive = i === safeActiveIdx;
          const r = isMobile ? 88 : 112;
          return (
            <button
              key={n.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`panel-${n.id}`}
              onClick={() => {
                setActiveIndex(i);
                onSelectItem?.(i);
              }}
              onFocus={() => setActiveIndex(i)}
              className={`absolute -translate-x-1/2 -translate-y-1/2 rounded-full px-3 md:px-4 py-1.5 md:py-2 text-[11px] md:text-xs font-mono font-bold tracking-wider uppercase border cursor-pointer focus:outline-none focus:ring-2 focus:ring-white ${
                reducedMotion ? '' : 'transition-colors duration-300'
              } ${
                isActive
                  ? 'bg-[#f8fafc] text-[#0a0b14] border-[#f8fafc]'
                  : 'bg-[#0a0b14]/80 text-[#cbd5e1] border-white/15 hover:border-white/50 hover:text-white'
              }`}
              style={{
                left: `calc(50% + ${Math.cos(angle) * r}px)`,
                top: `calc(50% + ${Math.sin(angle) * r}px)`,
                boxShadow: isActive ? `0 0 0 6px ${item.color}44, 0 0 20px ${item.color}55` : undefined,
                transform: isScrollMode && !reducedMotion ? `rotate(${-orbitAngle}deg)` : undefined,
              }}
            >
              {n.label}
            </button>
          );
        })}
      </nav>

      <div
        id={`panel-${item.id}`}
        role="tabpanel"
        className="relative z-10 mt-6 text-[#94a3b8] text-xs font-mono tracking-[0.28em] uppercase"
      >
        {item.hint}
      </div>
      </div>
    </section>
  );
}
