import * as React from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

/**
 * COMP-013 HauteEdito — High-fashion editorial hero.
 * Palette: Swiss Ivory #F5F3EE / Couture Ink #1A1A1A / Vermilion #FF3B00.
 * Three.js flowing couture silk plane with analytic normals, Fresnel specular sheen,
 * volumetric grain, magnetic pointer spring uniforms, variable-width clamp typography,
 * full ARIA keyboard support. Mounts at frame 0 — zero loading state.
 */

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const SILK_VERTEX = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vFold;
uniform float uTime;
uniform float uTension;
uniform vec2 uMouse;

float silkHeight(vec2 uv, float t, float tension, vec2 mouse) {
  float diagonal = sin(uv.x * 5.2 - uv.y * 3.8 + t * 0.95) * 0.22;
  float crossFold = cos(uv.x * 2.8 + uv.y * 6.2 - t * 0.72) * 0.14;
  float ripple = sin(length(uv - mouse) * 14.0 - t * 2.2) * exp(-length(uv - mouse) * 3.6) * 0.18;
  return (diagonal + crossFold) * tension + ripple;
}

void main() {
  vUv = uv;
  float eps = 0.015;
  float h = silkHeight(uv, uTime, uTension, uMouse);
  float hx = silkHeight(uv + vec2(eps, 0.0), uTime, uTension, uMouse);
  float hy = silkHeight(uv + vec2(0.0, eps), uTime, uTension, uMouse);

  vec3 pos = position;
  pos.z += h;
  vFold = h;

  vec3 tangentX = normalize(vec3(eps * 4.5, 0.0, hx - h));
  vec3 tangentY = normalize(vec3(0.0, eps * 3.5, hy - h));
  vec3 analyticNormal = normalize(cross(tangentX, tangentY));
  vNormal = normalize(normalMatrix * analyticNormal);

  vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
  vViewDir = normalize(-mvPos.xyz);
  gl_Position = projectionMatrix * mvPos;
}
`;

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const SILK_FRAGMENT = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vViewDir;
varying float vFold;
uniform float uTime;
uniform vec3 uColorIvory;
uniform vec3 uColorVermilion;
uniform vec3 uColorCrimson;
uniform float uGrain;

void main() {
  vec3 n = normalize(vNormal);
  vec3 v = normalize(vViewDir);
  vec3 lightDir = normalize(vec3(-0.45, 0.65, 0.85));
  float diff = max(dot(n, lightDir), 0.15);
  float spec = pow(max(dot(reflect(-lightDir, n), v), 0.0), 28.0);
  float fresnel = pow(1.0 - max(dot(n, v), 0.0), 2.8);

  // Couture silk gradient across sculptural folds
  float foldTone = smoothstep(-0.28, 0.28, vFold);
  vec3 silk = mix(uColorCrimson, uColorVermilion, foldTone);
  silk = mix(silk, uColorIvory, smoothstep(0.12, 0.36, vFold) * 0.45 + fresnel * 0.62);
  silk *= 0.58 + 0.55 * diff;
  silk += vec3(1.0, 0.96, 0.9) * spec * 0.48;

  // Soft organic silhouette fade along left/outer edges onto ivory paper
  float edgeX = smoothstep(0.0, 0.32, vUv.x) * smoothstep(1.0, 0.82, vUv.x);
  float edgeY = smoothstep(0.0, 0.18, vUv.y) * smoothstep(1.0, 0.84, vUv.y);
  float alpha = clamp(edgeX * edgeY * 0.96, 0.0, 0.96);

  float grain = (fract(sin(dot(vUv * 260.0 + fract(uTime) * 13.7, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * uGrain;
  gl_FragColor = vec4(silk + grain, alpha);
}
`;

// <----INSERT YOUR GALLERY ITEMS----->
const LOOKS = [
  { id: '01', name: 'Codeforces Silk', tension: 1.0, note: 'Live Div 1–4 rating tension rippling across ivory atelier paper.' },
  { id: '02', name: 'LeetCode Pleat', tension: 1.45, note: 'High-tension speed contests reacting to magnetic cursor velocity.' },
  { id: '03', name: 'AtCoder Fresnel', tension: 0.72, note: 'Soft specular rim-light & low-frequency competitive precision.' },
] as const;

export interface HauteLook {
  id: string;
  name: string;
  tension: number;
  note: string;
}

export function COMP_013_HauteEdito({
  looks: customLooks,
  titlePrefix = 'Global',
  titleAccent = 'Toppers',
  subtitle = 'Top 3 cross-platform coders combined across all rated rounds this Sunday → Sunday week.',
  onOpenLook,
}: {
  looks?: readonly HauteLook[];
  titlePrefix?: string;
  titleAccent?: string;
  subtitle?: string;
  onOpenLook?: (idx: number) => void;
} = {}) {
  const activeLooks = customLooks?.length ? customLooks : LOOKS;
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollWrapRef = React.useRef<HTMLDivElement>(null);
  const scrollProgress = useScrollProgress(scrollWrapRef, isScrollMode);

  const containerRef = React.useRef<HTMLElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);

  const [lookIdx, setLookIdx] = React.useState(0);
  const [lookbookOpen, setLookbookOpen] = React.useState(false);

  const tensionTargetRef = React.useRef<number>(LOOKS[0].tension);
  const pointerTargetRef = React.useRef({ x: 0.65, y: 0.5 });
  const isScrollRef = React.useRef(isScrollMode);
  const scrollProgressRef = React.useRef(0);

  isScrollRef.current = isScrollMode;
  scrollProgressRef.current = scrollProgress;

  React.useEffect(() => {
    if (!isScrollMode) return;
    const idx = Math.min(activeLooks.length - 1, Math.floor(scrollProgress * activeLooks.length));
    setLookIdx(idx);
  }, [isScrollMode, scrollProgress, activeLooks.length]);

  const reduced = React.useMemo(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  );

  React.useEffect(() => {
    tensionTargetRef.current = LOOKS[lookIdx].tension * (lookbookOpen ? 1.2 : 1.0);
  }, [lookIdx, lookbookOpen]);

  // Single-init Three.js scene — zero per-frame renderer recreation or state updates
  React.useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    let disposed = false;
    let rafId = 0;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return undefined;
    }

    const initW = container.clientWidth || 1280;
    const initH = container.clientHeight || 720;

    renderer.setSize(initW, initH, false);
    renderer.setPixelRatio(1);
    renderer.setClearColor(0x000000, 0);

    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, initW / initH, 0.1, 100);
    camera.position.set(0, 0, 4.2);

    // <----3D-DESIGN OF YOUR CHOICE----->
    const geometry = new THREE.PlaneGeometry(4.6, 3.8, 96, 80);
    const material = new THREE.ShaderMaterial({
      vertexShader: SILK_VERTEX,
      fragmentShader: SILK_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uTension: { value: tensionTargetRef.current },
        uMouse: { value: new THREE.Vector2(0.65, 0.5) },
        uColorIvory: { value: new THREE.Color(0xf5f3ee) },
        uColorVermilion: { value: new THREE.Color(0xff3b00) },
        uColorCrimson: { value: new THREE.Color(0xb82400) },
        uGrain: { value: 0.035 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });

    // <----3D-DESIGN OF YOUR CHOICE----->
    const mesh = new THREE.Mesh(geometry, material);
    mesh.position.set(initW >= 1024 ? 1.05 : 0.3, -0.05, 0);
    mesh.rotation.set(-0.18, -0.22, 0.08);
    scene.add(mesh);

    const onResize = () => {
      if (disposed) return;
      const w = container.clientWidth || 1;
      const h = container.clientHeight || 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      mesh.position.x = w >= 1024 ? 1.05 : 0.3;
    };
    window.addEventListener('resize', onResize, { passive: true });

    const onMove = (e: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      pointerTargetRef.current.x = (e.clientX - rect.left) / rect.width;
      pointerTargetRef.current.y = 1.0 - (e.clientY - rect.top) / rect.height;
    };
    container.addEventListener('pointermove', onMove, { passive: true });

    const start = performance.now();
    const renderFrame = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      const t = reduced ? 0.5 : (performance.now() - start) * 0.001;
      const sp = isScrollRef.current ? scrollProgressRef.current : 0;
      const px = isScrollRef.current ? 0.28 + sp * 0.55 : pointerTargetRef.current.x;
      const py = isScrollRef.current ? 0.5 + Math.sin(sp * Math.PI * 2) * 0.25 : pointerTargetRef.current.y;

      material.uniforms.uTime.value = t + sp * 2.2;
      material.uniforms.uTension.value +=
        (tensionTargetRef.current - material.uniforms.uTension.value) * 0.07;
      material.uniforms.uMouse.value.lerp(new THREE.Vector2(px, py), 0.1);

      mesh.rotation.y +=
        (-0.22 + (px - 0.5) * 0.35 - mesh.rotation.y) * 0.11;
      mesh.rotation.x +=
        (-0.18 - (py - 0.5) * 0.24 - mesh.rotation.x) * 0.11;

      renderer.render(scene, camera);
    };

    const animate = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      renderFrame();
      if (!reduced) {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', onResize);
      container.removeEventListener('pointermove', onMove);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    };
  }, [reduced]);

  const currentLook = activeLooks[lookIdx] ?? activeLooks[0];

  return (
    <div
      ref={scrollWrapRef}
      className={isScrollMode ? 'relative w-full min-h-[250vh] overflow-x-clip bg-[#F5F3EE]' : 'relative w-full'}
    >
    <section
      ref={containerRef}
      className={
        isScrollMode
          ? 'sticky top-0 h-screen min-h-[600px] w-full bg-[#F5F3EE] text-[#1A1A1A] overflow-hidden selection:bg-[#FF3B00] selection:text-white flex items-center'
          : 'relative isolate w-full min-h-screen bg-[#F5F3EE] text-[#1A1A1A] overflow-hidden selection:bg-[#FF3B00] selection:text-white flex items-center'
      }
      role="region"
      aria-label="Global top 3 coders"
    >
      <div className="sr-only" aria-live="polite">
        Top 3 overall coders ranked by combined weekly rating gain.
      </div>

      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 block w-full h-full pointer-events-none"
        aria-hidden="true"
      />

      <div className="relative z-10 w-full mx-auto max-w-[1240px] px-6 lg:px-12 py-16 lg:py-24 pointer-events-none">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 pointer-events-auto">
            <span className="inline-block rounded-none px-3 py-1 text-xs font-mono font-semibold tracking-[0.3em] uppercase text-[#FF3B00] bg-[#F5F3EE]/90 border border-[#FF3B00]/40 mb-6">
              {`RANK ${currentLook.id} · WEEKLY STANDINGS`}
            </span>

            <h1
              className="text-[#1A1A1A] font-serif italic tracking-tighter leading-none mb-6"
              style={{
                fontSize: 'clamp(2.85rem, 6.8vw, 5.75rem)',
                lineHeight: 0.92,
                letterSpacing: '-0.04em',
                fontFamily: 'ui-serif, "Playfair Display", Georgia, serif',
              }}
            >
              {titlePrefix} <span className="text-[#FF3B00] font-bold not-italic">{titleAccent}</span>
            </h1>

            <p className="mt-6 text-base sm:text-lg md:text-xl text-[#1A1A1A]/80 leading-relaxed max-w-xl bg-[#F5F3EE]/70 backdrop-blur-[2px] py-2 pr-4">
              {subtitle}
            </p>

            {/* Silhouette Lookbook Selector */}
            <div className="mt-7 flex flex-wrap gap-2" role="tablist" aria-label="Global leaders">
              {activeLooks.map((look, idx) => (
                <button
                  key={look.id}
                  type="button"
                  role="tab"
                  aria-selected={lookIdx === idx}
                  onClick={() => {
                    setLookIdx(idx);
                    onOpenLook?.(idx);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-mono uppercase tracking-wider border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B00] ${
                    lookIdx === idx
                      ? 'border-[#1A1A1A] bg-[#1A1A1A] text-[#F5F3EE]'
                      : 'border-[#1A1A1A]/25 bg-[#F5F3EE]/85 text-[#1A1A1A] hover:border-[#FF3B00]'
                  }`}
                >
                  {look.id} · {look.name}
                </button>
              ))}
            </div>

            <div className="mt-8 flex flex-wrap items-center gap-5">
              <button
                type="button"
                onClick={() => {
                  setLookbookOpen((prev) => !prev);
                  onOpenLook?.(lookIdx);
                }}
                aria-expanded={lookbookOpen}
                className="inline-flex items-center gap-3 rounded-full px-8 py-4 text-xs sm:text-sm font-mono font-bold uppercase tracking-widest text-[#F5F3EE] bg-[#1A1A1A] hover:bg-[#FF3B00] transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FF3B00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F3EE] cursor-pointer"
                aria-label="Open full profile"
              >
                <span>{onOpenLook ? 'Open full profile' : lookbookOpen ? 'Close lookbook' : 'Enter the lookbook'}</span>
                <span aria-hidden="true">→</span>
              </button>

              {lookbookOpen && (
                <div className="border-l-2 border-[#FF3B00] bg-[#F5F3EE]/90 backdrop-blur-sm px-4 py-2 text-xs font-mono text-[#1A1A1A]">
                  <span className="block font-bold uppercase tracking-wider text-[#FF3B00]">
                    {currentLook.name}
                  </span>
                  <span>{currentLook.note}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </section>
    </div>
  );
}

export default COMP_013_HauteEdito;
