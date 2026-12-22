import * as React from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

interface COMP202Props {
  className?: string;
  reducedMotion?: boolean;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  tickerItems?: string[];
  statsSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
  modeLabels?: readonly [
    { label: string; tag: string },
    { label: string; tag: string },
    { label: string; tag: string },
    { label: string; tag: string },
  ];
}

const MODES = [
  { id: 'slab', code: '01', label: 'PURE RATING', tag: 'NO SOLVE COUNTS', spread: 1.05, glow: 0x8fd694, accent: '#8fd694' },
  { id: 'bevel', code: '02', label: 'MATH CHECK', tag: 'HUMBLED BY B', spread: 1.55, glow: 0x6ee7b7, accent: '#6ee7b7' },
  { id: 'fracture', code: '03', label: 'EXPLODED AXIS', tag: 'SKILL ISSUE', spread: 2.25, glow: 0xa7f3d0, accent: '#a7f3d0' },
  { id: 'overdrive', code: '04', label: 'OVERDRIVE', tag: 'ONLY VIBES', spread: 2.85, glow: 0xd9ff3f, accent: '#d9ff3f' },
] as const;

const METABALL_VS = `
  varying highp vec3 vPosition;
  varying highp vec3 vNormal;
  uniform float uTime;
  uniform vec2 uMouse;
  uniform float uSpread;
  void main() {
    vPosition = position;
    vNormal = normal;
    vec3 p = position;
    float ptrDist = length(p.xy * 0.14 - uMouse);
    float m = sin(p.x * 1.45 + uTime * 1.35) * 0.28;
    m += cos(p.z * 1.75 - uTime * 1.55) * 0.24;
    m += sin(p.y * 1.3 + uTime * 1.1) * 0.16;
    m += exp(-ptrDist * 1.5) * 0.5 * uSpread;
    p += normal * m;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;

const METABALL_FS = `
  varying highp vec3 vPosition;
  varying highp vec3 vNormal;
  uniform float uTime;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  void main() {
    float n = sin(vPosition.x * 2.1 + uTime * 1.4) * 0.5 + 0.5;
    n += cos(vPosition.z * 2.5 - uTime * 1.65) * 0.5 + 0.5;
    n *= 0.5;
    vec3 color = mix(uColorA, uColorB, n);
    color.r = floor(color.r * 5.0) / 5.0;
    color.g = floor(color.g * 5.0) / 5.0;
    color.b = floor(color.b * 4.0) / 4.0;
    gl_FragColor = vec4(color, 1.0);
  }
`;

const DEFAULT_TICKER = [
  'ZERO PROBLEM COUNTS SHARED — PURE RATING VIBES',
  'BEGINNER CONTEST: HUMBLED ON PROBLEM C',
  'MATH OVER BRUTE FORCE',
  'REGULAR CONTEST: PENALTY TIME REGRET',
  'STILL CLIMBING ANYWAY',
];

export function COMP202_NeoBrutalism({
  className = '',
  reducedMotion = false,
  eyebrow = 'Platform 04 of 05 · AtCoder',
  title = 'AtCoder',
  subtitle = 'Zero problem counts reported — only pure rating gain, debut swings, and questionable contest confidence.',
  tickerItems = DEFAULT_TICKER,
  statsSlot,
  overlaySlot,
  modeLabels,
}: COMP202Props) {
  const sectionRef = React.useRef<HTMLElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const rafRef = React.useRef<number>(0);
  const liftedRef = React.useRef<boolean>(false);
  const modeIdxRef = React.useRef<number>(0);
  const [modeIdx, setModeIdx] = React.useState<number>(0);

  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollProgress = useScrollProgress(sectionRef, isScrollMode);
  const scrollRef = React.useRef(0);
  const isScrollRef = React.useRef(isScrollMode);
  scrollRef.current = scrollProgress;
  isScrollRef.current = isScrollMode;

  React.useEffect(() => {
    if (!isScrollMode) return;
    setModeIdx(Math.min(MODES.length - 1, Math.floor(scrollProgress * (MODES.length - 0.001))));
  }, [isScrollMode, scrollProgress]);

  modeIdxRef.current = modeIdx;

  const [osReduced, setOsReduced] = React.useState(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  const isReduced = reducedMotion || osReduced;

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setOsReduced(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  React.useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;

    let disposed = false;

    const w0 = el.clientWidth || 800;
    const h0 = el.clientHeight || 680;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b1712);

    const camera = new THREE.PerspectiveCamera(48, w0 / Math.max(h0, 1), 0.1, 140);
    camera.position.set(0, 0, 12.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    renderer.setSize(w0, h0, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x0b1712, 1);
    renderer.domElement.style.position = 'absolute';
    renderer.domElement.style.inset = '0';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.zIndex = '0';
    renderer.domElement.style.pointerEvents = 'none';
    el.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.5);
    scene.add(ambient);
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(6, 10, 7);
    scene.add(key);
    const green = new THREE.DirectionalLight(0xd9ff3f, 1.15);
    green.position.set(-6, -5, 6);
    scene.add(green);

    const metaGeo = new THREE.SphereGeometry(8.5, 56, 40);
    const metaMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uSpread: { value: 1.0 },
        uColorA: { value: new THREE.Color(0x08130e) },
        uColorB: { value: new THREE.Color(0x8fd694) },
      },
      vertexShader: METABALL_VS,
      fragmentShader: METABALL_FS,
      side: THREE.BackSide,
    });
    const metaballs = new THREE.Mesh(metaGeo, metaMat);
    metaballs.position.y = -0.8;
    scene.add(metaballs);

    // Multi-layer brutalist monolith stack
    const stackGroup = new THREE.Group();
    scene.add(stackGroup);

    const cardGeo = new THREE.BoxGeometry(5.6, 3.0, 0.52);
    const cardMat = new THREE.MeshStandardMaterial({ color: 0x0b1712, roughness: 0.68, metalness: 0.18 });
    const card = new THREE.Mesh(cardGeo, cardMat);
    card.position.set(0, 0, 2.25);
    card.userData = { lift: 0 };
    const cardEdges = new THREE.LineSegments(
      new THREE.EdgesGeometry(cardGeo),
      new THREE.LineBasicMaterial({ color: 0xd9ff3f, transparent: true, opacity: 0.9 })
    );
    card.add(cardEdges);
    stackGroup.add(card);

    const borderGeo = new THREE.BoxGeometry(6.1, 3.5, 0.44);
    const borderMat = new THREE.MeshStandardMaterial({ color: 0x8fd694, roughness: 0.78, metalness: 0.1 });
    const border = new THREE.Mesh(borderGeo, borderMat);
    border.position.set(0, 0, 1.55);
    border.add(
      new THREE.LineSegments(
        new THREE.EdgesGeometry(borderGeo),
        new THREE.LineBasicMaterial({ color: 0x000000 })
      )
    );
    stackGroup.add(border);

    const cageGeo = new THREE.BoxGeometry(6.8, 4.1, 0.9);
    const cage = new THREE.LineSegments(
      new THREE.EdgesGeometry(cageGeo),
      new THREE.LineBasicMaterial({ color: 0xd9ff3f, transparent: true, opacity: 0.55 })
    );
    cage.position.set(0, 0, 1.1);
    stackGroup.add(cage);

    const shadowGeo = new THREE.BoxGeometry(6.1, 3.5, 0.24);
    const shadow = new THREE.Mesh(shadowGeo, new THREE.MeshBasicMaterial({ color: 0x000000 }));
    shadow.position.set(0.42, -0.42, 0.8);
    stackGroup.add(shadow);

    // 12 kinetic orbiting brutalist cubes on lively 3D paths
    const satGeo = new THREE.BoxGeometry(0.72, 0.72, 0.72);
    const satEdgeGeo = new THREE.EdgesGeometry(satGeo);
    const satMatA = new THREE.MeshStandardMaterial({ color: 0x8fd694, roughness: 0.45, metalness: 0.25 });
    const satMatB = new THREE.MeshStandardMaterial({ color: 0xd9ff3f, roughness: 0.35, metalness: 0.28 });
    const satEdgeMat = new THREE.LineBasicMaterial({ color: 0x000000 });
    const satellites: THREE.Mesh[] = [];
    const satCount = 12;
    for (let i = 0; i < satCount; i++) {
      const m = new THREE.Mesh(satGeo, i % 2 === 0 ? satMatB : satMatA);
      const angle = (i / satCount) * Math.PI * 2;
      const radiusX = 4.6 + (i % 3) * 1.15;
      const radiusY = 2.6 + (i % 2) * 0.95;
      m.scale.setScalar(0.58 + (i % 4) * 0.22);
      m.add(new THREE.LineSegments(satEdgeGeo, satEdgeMat));
      m.userData = {
        angle,
        radiusX,
        radiusY,
        baseZ: -0.6 + (i % 3) * 1.1,
        speed: 0.42 + (i % 4) * 0.16,
        phase: i * 0.72,
      };
      scene.add(m);
      satellites.push(m);
    }

    let targetTiltX = 0;
    let targetTiltY = 0;
    let normX = 0;
    let normY = 0;
    const onPointerMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      normX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      normY = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      targetTiltY = normX * 0.42;
      targetTiltX = -normY * 0.3;
    };
    const onPointerEnter = () => { liftedRef.current = true; };
    const onPointerLeave = () => {
      liftedRef.current = false;
      normX = 0;
      normY = 0;
      targetTiltX = 0;
      targetTiltY = 0;
    };
    el.addEventListener('pointermove', onPointerMove, { passive: true });
    el.addEventListener('pointerenter', onPointerEnter);
    el.addEventListener('pointerleave', onPointerLeave);

    const onResize = () => {
      if (disposed) return;
      const w = el.clientWidth || 800;
      const h = el.clientHeight || 680;
      camera.aspect = w / Math.max(h, 1);
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(el);

    const start = performance.now();
    const glowTarget = new THREE.Color();

    const stepFrame = () => {
      const t = (performance.now() - start) * 0.001;
      const mode = MODES[modeIdxRef.current] ?? MODES[0];
      const isScroll = isScrollRef.current;
      const sp = scrollRef.current;
      const speedMul = 1.45 + modeIdxRef.current * 0.38;

      metaMat.uniforms.uTime.value = isReduced ? 0 : t * speedMul;
      (metaMat.uniforms.uMouse.value as THREE.Vector2).lerp(
        new THREE.Vector2(
          isScroll ? Math.sin(sp * Math.PI * 2 + t * 0.45) * 0.85 : normX,
          isScroll ? Math.cos(sp * Math.PI * 2 + t * 0.35) * 0.75 : normY
        ),
        0.12
      );
      metaMat.uniforms.uSpread.value += (mode.spread - metaMat.uniforms.uSpread.value) * 0.09;
      glowTarget.setHex(mode.glow);
      (metaMat.uniforms.uColorB.value as THREE.Color).lerp(glowTarget, 0.08);
      borderMat.color.lerp(glowTarget, 0.1);

      if (!isReduced) {
        metaballs.rotation.y = t * 0.22 * speedMul;
        metaballs.rotation.x = Math.sin(t * 0.75) * 0.22;
        metaballs.rotation.z = Math.cos(t * 0.5) * 0.12;
      }

      const ambientY = isReduced ? 0 : Math.sin(t * 0.9) * 0.26;
      const ambientX = isReduced ? 0 : Math.cos(t * 0.7) * 0.14;
      const desiredTiltY = (isScroll ? (sp - 0.5) * 0.95 : targetTiltY) + ambientY;
      const desiredTiltX = (isScroll ? Math.sin(sp * Math.PI * 2) * 0.28 : targetTiltX) + ambientX;
      stackGroup.rotation.y += (desiredTiltY - stackGroup.rotation.y) * 0.14;
      stackGroup.rotation.x += (desiredTiltX - stackGroup.rotation.x) * 0.14;
      stackGroup.rotation.z = isReduced ? 0 : Math.sin(t * 0.55) * 0.06;

      const spread = mode.spread;
      const targetLift = liftedRef.current || modeIdxRef.current > 0 ? 0.35 : 0;
      card.userData.lift += (targetLift - card.userData.lift) * 0.14;

      card.position.z += (1.75 + 0.58 * spread - card.position.z) * 0.12;
      card.position.y = card.userData.lift + (isReduced ? 0 : Math.sin(t * 1.4) * 0.16);
      border.position.z += (1.45 - 0.22 * spread - border.position.z) * 0.12;
      cage.position.z += (0.95 - 0.62 * spread - cage.position.z) * 0.12;
      cage.rotation.z = isReduced ? 0 : Math.sin(t * 0.8) * 0.08 + sp * 0.35;
      shadow.position.x += (0.42 - (isScroll ? (sp - 0.5) * 0.8 : normX * 0.6) - shadow.position.x) * 0.14;
      shadow.position.y += (-0.42 - (isScroll ? Math.sin(t * 1.1) * 0.2 : normY * 0.45) - shadow.position.y) * 0.14;
      shadow.position.z += (0.7 - 0.6 * spread - shadow.position.z) * 0.12;

      satellites.forEach((sat) => {
        const d = sat.userData;
        const a = d.angle + (isReduced ? 0 : t * d.speed) + sp * Math.PI * 1.6;
        const expand = 0.92 + spread * 0.16;
        sat.position.x = Math.cos(a) * d.radiusX * expand;
        sat.position.y = Math.sin(a * 1.2 + d.phase) * d.radiusY * expand;
        sat.position.z = d.baseZ + Math.sin(a * 0.8 + d.phase) * 2.1;
        if (!isReduced) {
          sat.rotation.x += 0.028 * (speedMul * 0.7);
          sat.rotation.y += 0.036 * (speedMul * 0.7);
        }
      });

      camera.position.z += ((isScroll ? 12.6 - sp * 2.6 : 12.0) - camera.position.z) * 0.1;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };

    const animate = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      stepFrame();
      rafRef.current = requestAnimationFrame(animate);
    };

    if (isReduced) stepFrame();
    else rafRef.current = requestAnimationFrame(animate);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
      el.removeEventListener('pointermove', onPointerMove);
      el.removeEventListener('pointerenter', onPointerEnter);
      el.removeEventListener('pointerleave', onPointerLeave);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      if (renderer.domElement.parentNode === el) {
        el.removeChild(renderer.domElement);
      }
      renderer.dispose();
      const geos = new Set<THREE.BufferGeometry>();
      const mats = new Set<THREE.Material>();
      scene.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (mesh.geometry) geos.add(mesh.geometry);
        if (mesh.material) {
          (Array.isArray(mesh.material) ? mesh.material : [mesh.material]).forEach((m) => mats.add(m));
        }
      });
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    };
  }, [isReduced]);

  const active = MODES[modeIdx] ?? MODES[0];
  const activeMeta = modeLabels?.[modeIdx] ?? { label: active.label, tag: active.tag };
  const tickerLine = tickerItems.join('   ★   ');

  return (
    <section
      ref={sectionRef}
      className={`relative w-full bg-[#0b1712] text-[#8fd694] ${isScrollMode ? 'lg:min-h-[340vh]' : 'min-h-screen overflow-hidden'} ${className}`}
      data-preview-ready="true"
      aria-label={`${title} Weekly Leaders`}
    >
      <style>{`
        @keyframes comp202-marquee {
          0% { transform: translateX(0%); }
          100% { transform: translateX(-50%); }
        }
      `}</style>
      <div
        ref={containerRef}
        className={`relative w-full flex flex-col justify-between gap-3 p-4 sm:p-8 lg:p-10 ${isScrollMode ? 'min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] overflow-x-clip lg:overflow-hidden' : 'min-h-screen overflow-x-clip'}`}
      >
        {/* Top bar */}
        <div className="relative z-20 flex flex-wrap justify-between items-start gap-3 pointer-events-none">
          <div className="flex flex-wrap items-center gap-3">
            <div className="border-2 border-[#d9ff3f] bg-[#0b1712]/92 px-3.5 py-1.5 shadow-[4px_4px_0_#000000]">
              <span className="text-[11px] font-mono font-black tracking-[0.22em] uppercase" style={{ color: active.accent }}>
                {eyebrow}
              </span>
            </div>
            <div className="border-2 border-black bg-[#d9ff3f] text-[#0b1712] px-3 py-1.5 text-[11px] font-mono font-black tracking-widest uppercase shadow-[4px_4px_0_#000000] -rotate-1">
              {activeMeta.tag}
            </div>
          </div>
          {statsSlot && <div className="pointer-events-auto">{statsSlot}</div>}
        </div>

        {/* Bold ironic marquee tape */}
        <div className="relative z-20 shrink-0 my-2 w-full border-y-2 border-black bg-[#d9ff3f] text-[#0b1712] py-1.5 overflow-hidden select-none pointer-events-none">
          <div
            className="whitespace-nowrap font-mono text-[11px] sm:text-xs font-black tracking-[0.18em] uppercase flex w-max"
            style={isReduced ? undefined : { animation: 'comp202-marquee 18s linear infinite' }}
          >
            <span className="px-6">{tickerLine}</span>
            <span className="px-6">{tickerLine}</span>
          </div>
        </div>

        {/* Center iconic title */}
        <div className="relative z-10 pointer-events-none flex flex-col items-center justify-center text-center my-auto py-2">
          <h2
            className="font-black uppercase tracking-[0.1em] leading-none drop-shadow-[6px_6px_0px_#000000]"
            style={{
              fontSize: 'clamp(2.4rem, 6.2vw, 4.75rem)',
              lineHeight: 0.92,
              WebkitTextStroke: '2px #000000',
              color: active.accent,
            }}
          >
            {title}
          </h2>
          <p className="mt-3 max-w-2xl text-xs sm:text-sm font-black text-[#0b1712] bg-[#8fd694] px-4 py-1.5 border-2 border-black shadow-[4px_4px_0_#000000] rotate-[0.5deg]">
            {subtitle}
          </p>
        </div>

        {/* Data overlay slot */}
        {overlaySlot && (
          <div className="relative z-20 w-full max-w-7xl mx-auto my-2 pointer-events-auto">
            {overlaySlot}
          </div>
        )}

        {/* Bottom 4-state switcher */}
        <div className="relative z-20 flex flex-wrap justify-between items-center gap-3 pt-2 pointer-events-none">
          <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#d9ff3f] bg-[#0b1712]/90 px-3 py-1 border-2 border-[#8fd694]/50 shadow-[3px_3px_0_#000000]">
            Scroll to shake the blocks · Click any user to open profile
          </span>
          <div className="pointer-events-auto flex flex-wrap gap-2">
            {MODES.map((m, idx) => {
              const selected = idx === modeIdx;
              const lbl = modeLabels?.[idx]?.label ?? m.label;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setModeIdx(idx)}
                  aria-pressed={selected}
                  className={`font-black uppercase tracking-wider border-2 px-3 py-1.5 text-[10px] sm:text-[11px] transition-all duration-150 cursor-pointer ${
                    selected
                      ? 'bg-[#d9ff3f] text-[#0b1712] border-black shadow-[4px_4px_0_#000000] -translate-x-0.5 -translate-y-0.5'
                      : 'bg-[#0b1712]/92 text-[#8fd694] border-[#8fd694] shadow-[3px_3px_0_#000000] hover:bg-[#8fd694] hover:text-[#0b1712]'
                  }`}
                >
                  {m.code} {lbl}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}

export default COMP202_NeoBrutalism;
