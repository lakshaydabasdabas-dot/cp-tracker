import * as React from 'react';
import type { JSX } from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

/* ------------------------------------------------------------------ */
/*  COMP-150 · Spatial 3D Interface                                   */
/*  Category: 10-editorial                                            */
/*  Palette: Swiss Ivory / Vermilion (#F5F3EE / #FF3B00)             */
/*  Tech: Three.js kinetic 3D cards, spatial depth, point-cloud       */
/*         constellation, variable-width optical typography           */
/* ------------------------------------------------------------------ */

interface COMP150Props {
  className?: string;
  productName?: string;
  eyebrow?: string;
  subtitle?: string;
  accentColor?: string;
  backgroundColor?: string;
  cardFooter?: string;
  pointCount?: number;
  cardCount?: number;
  volumes?: string[];
  disabled?: boolean;
  onSelectVolume?: (idx: number) => void;
  statsSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
}

const IVORY = '#F5F3EE';
const VERMILION = '#FF3B00';

// <----INSERT YOUR TYPOGRAPHY / COPY----->
const VOLUMES = [
  'VOL. 01 · CODEFORCES',
  'VOL. 02 · LEETCODE',
  'VOL. 03 · CODECHEF',
  'VOL. 04 · ATCODER',
  'VOL. 05 · HACKERRANK',
  'VOL. 06 · MOST CORRECT',
  'VOL. 07 · 1ST DEBUTS',
  'VOL. 08 · MAX GAIN',
  'VOL. 09 · INACTIVE ROSTER',
  'VOL. 10 · WEEKLY SWEEP',
  'VOL. 11 · RATING DELTA',
  'VOL. 12 · INDEX FINAL',
];

function createEditorialCardTexture(index: number, title: string, accent: string, footer = 'LIVE WEEKLY DATA'): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 352;
  const ctx = c.getContext('2d');
  if (ctx) {
    const isAccent = index % 3 === 0;
    ctx.fillStyle = isAccent ? accent : index % 2 === 0 ? '#1A1715' : '#FFFFFF';
    ctx.fillRect(0, 0, c.width, c.height);

    ctx.strokeStyle = isAccent ? '#F5F3EE' : '#1A1715';
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, c.width - 20, c.height - 20);

    const parts = title.split('·').map((s) => s.trim());
    ctx.fillStyle = isAccent ? '#F5F3EE' : accent;
    ctx.font = 'bold 18px monospace';
    ctx.fillText(parts[0] || `CARD ${String(index + 1).padStart(2, '0')}`, 24, 48, c.width - 48);

    ctx.fillStyle = isAccent ? '#FFFFFF' : index % 2 === 0 ? '#F5F3EE' : '#1A1715';
    ctx.font = 'bold 26px sans-serif';
    ctx.fillText(parts[1] || 'LEADER', 24, 170, c.width - 48);
    if (parts[2]) {
      ctx.font = 'bold 18px monospace';
      ctx.fillText(parts[2], 24, 212, c.width - 48);
    }

    ctx.fillStyle = isAccent ? 'rgba(255,255,255,0.85)' : 'rgba(110,110,110,0.95)';
    ctx.font = '13px monospace';
    ctx.fillText(footer, 24, 312, c.width - 48);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function COMP150Inner({
  className = '',
  productName = 'Archive Volume',
  eyebrow,
  subtitle = 'Click any floating card or Open Contestant to view their full profile.',
  accentColor = VERMILION,
  backgroundColor = IVORY,
  cardFooter = 'LIVE WEEKLY DATA',
  pointCount = 520,
  cardCount = 8,
  volumes,
  disabled = false,
  onSelectVolume,
  statsSlot,
  overlaySlot,
}: COMP150Props): JSX.Element {
  const activeVolumes = volumes?.length ? volumes : VOLUMES;
  const hasOverlay = Boolean(overlaySlot);
  const volumesKey = `${accentColor}|${cardFooter}|${activeVolumes.join('||')}`;
  const sectionRef = React.useRef<HTMLElement>(null);
  const containerRef = React.useRef<HTMLDivElement>(null);
  const onSelectVolumeRef = React.useRef(onSelectVolume);
  onSelectVolumeRef.current = onSelectVolume;
  const volumesRef = React.useRef(activeVolumes);
  volumesRef.current = activeVolumes;
  const cardMeshesRef = React.useRef<THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[]>([]);
  const texturesRef = React.useRef<THREE.CanvasTexture[]>([]);
  const [activeCards, setActiveCards] = React.useState<number>(Math.max(1, Math.min(12, cardCount)));
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollProgress = useScrollProgress(sectionRef, isScrollMode);
  const scrollRef = React.useRef(0);
  const isScrollRef = React.useRef(isScrollMode);
  scrollRef.current = scrollProgress;
  isScrollRef.current = isScrollMode;

  const activeCardsRef = React.useRef<number>(activeCards);

  React.useEffect(() => {
    setActiveCards(Math.max(1, Math.min(12, cardCount)));
  }, [cardCount]);

  React.useEffect(() => {
    activeCardsRef.current = activeCards;
  }, [activeCards]);

  React.useEffect(() => {
    if (!cardMeshesRef.current.length) return;
    cardMeshesRef.current.forEach((mesh, i) => {
      const nextTex = createEditorialCardTexture(i, volumesRef.current[i % volumesRef.current.length], accentColor, cardFooter);
      const oldTex = texturesRef.current[i];
      texturesRef.current[i] = nextTex;
      mesh.material.map = nextTex;
      mesh.material.needsUpdate = true;
      oldTex?.dispose();
    });
  }, [volumesKey, accentColor, cardFooter]);

  const [reducedMotion, setReducedMotion] = React.useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );

  React.useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  React.useEffect(() => {
    const container = containerRef.current;
    if (!container || disabled) return undefined;

    let disposed = false;
    let rafId = 0;

    const getSize = () => {
      const r = container.getBoundingClientRect();
      return {
        w: Math.max(1, Math.floor(r.width || container.clientWidth || 800)),
        h: Math.max(1, Math.floor(r.height || container.clientHeight || 600)),
      };
    };

    const { w: initW, h: initH } = getSize();
    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(backgroundColor);

    const camera = new THREE.PerspectiveCamera(45, initW / initH, 0.1, 100);
    camera.position.set(0, 0.25, hasOverlay ? 10.6 : 9.2);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
    } catch {
      return undefined;
    }
    renderer.setPixelRatio(1);
    renderer.setSize(initW, initH);
    renderer.setClearColor(new THREE.Color(backgroundColor), 1);
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    container.appendChild(renderer.domElement);

    // Point-cloud constellation
    const positions = new Float32Array(pointCount * 3);
    const colors = new Float32Array(pointCount * 3);
    const colorA = new THREE.Color(accentColor);
    const colorB = new THREE.Color('#7E2F8E');
    for (let i = 0; i < pointCount; i++) {
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(Math.random() * 2 - 1);
      const radius = 2.6 + Math.random() * 6.5;
      positions[i * 3] = radius * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = radius * Math.sin(phi) * Math.sin(theta);
      positions[i * 3 + 2] = radius * Math.cos(phi);
      const mix = Math.random();
      colors[i * 3] = colorA.r * (1 - mix) + colorB.r * mix;
      colors[i * 3 + 1] = colorA.g * (1 - mix) + colorB.g * mix;
      colors[i * 3 + 2] = colorA.b * (1 - mix) + colorB.b * mix;
    }
    // <----3D-DESIGN OF YOUR CHOICE----->
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const ptsMat = new THREE.PointsMaterial({
      size: 0.06,
      vertexColors: true,
      transparent: true,
      opacity: 0.8,
      sizeAttenuation: true,
    });
    // <----3D-DESIGN OF YOUR CHOICE----->
    const points = new THREE.Points(geo, ptsMat);
    scene.add(points);

    // Pre-create max 12 spatial editorial plate meshes so slider toggles visibility without WebGL re-init
    const maxCards = 12;
    // <----INSERT YOUR CARD DESIGN----->
    const cardGeo = new THREE.PlaneGeometry(1.12, 1.54);
    const textures: THREE.CanvasTexture[] = [];
    const cardMeshes: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
    const cardMeta = Array.from({ length: maxCards }, (_, i) => ({
      angle: (i / maxCards) * Math.PI * 2,
      radius: 2.45 + (i % 3) * 0.45,
      speed: 0.003 + (i % 4) * 0.0008,
      height: ((i % 3) - 1) * 0.52 - 0.1,
    }));

    for (let i = 0; i < maxCards; i++) {
      const tex = createEditorialCardTexture(i, volumesRef.current[i % volumesRef.current.length], accentColor, cardFooter);
      textures.push(tex);
      // <----INSERT YOUR CARD DESIGN----->
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.96,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(cardGeo, mat);
      mesh.userData = { cardIndex: i };
      scene.add(mesh);
      cardMeshes.push(mesh);
    }
    cardMeshesRef.current = cardMeshes;
    texturesRef.current = textures;

    let targetRotY = 0;
    let currentRotY = 0;
    let targetRotX = 0;
    let currentRotX = 0;

    const host = container.parentElement ?? container;
    const onPointerMove = (e: PointerEvent) => {
      const r = host.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      targetRotY = ((e.clientX - r.left) / r.width - 0.5) * 1.4;
      targetRotX = -((e.clientY - r.top) / r.height - 0.5) * 0.8;
      if ((e.target as HTMLElement)?.closest('button, input, label')) {
        host.style.cursor = '';
        return;
      }
      clickNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(clickNdc, camera);
      const hits = raycaster.intersectObjects(cardMeshes.filter((m) => m.visible), false);
      host.style.cursor = hits.length > 0 ? 'pointer' : '';
    };
    const raycaster = new THREE.Raycaster();
    const clickNdc = new THREE.Vector2();
    const onCardClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement)?.closest('button, input, label')) return;
      const r = host.getBoundingClientRect();
      if (!r.width || !r.height) return;
      clickNdc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      raycaster.setFromCamera(clickNdc, camera);
      const visibleMeshes = cardMeshes.filter((m) => m.visible);
      const hits = raycaster.intersectObjects(visibleMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData?.cardIndex;
        if (typeof idx === 'number') onSelectVolumeRef.current?.(idx);
      }
    };
    host.addEventListener('click', onCardClick);
    host.addEventListener('pointermove', onPointerMove as EventListener);

    const onResize = () => {
      if (disposed) return;
      const { w, h } = getSize();
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(container);
    window.addEventListener('resize', onResize);

    const start = performance.now();
    const animate = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      const elapsed = (performance.now() - start) * 0.001;

      const isScroll = isScrollRef.current;
      const sp = scrollRef.current;

      currentRotY += ((isScroll ? (sp - 0.5) * 0.6 : targetRotY) - currentRotY) * 0.16;
      currentRotX += ((isScroll ? Math.sin(sp * Math.PI) * 0.28 : targetRotX) - currentRotX) * 0.16;

      if (!reducedMotion) {
        points.rotation.y = isScroll ? sp * Math.PI * 1.4 : elapsed * 0.05 + currentRotY * 0.4;
        points.rotation.x = isScroll ? (sp - 0.5) * 0.45 : Math.sin(elapsed * 0.25) * 0.08 + currentRotX * 0.3;
      }

      const visibleCount = activeCardsRef.current;
      const scrollSpin = isScroll ? sp * Math.PI * 2 * ((visibleCount - 1) / Math.max(1, visibleCount)) : 0;
      const activeIdx = isScroll ? Math.min(visibleCount - 1, Math.floor(sp * (visibleCount - 0.001))) : -1;
      for (let i = 0; i < maxCards; i++) {
        const mesh = cardMeshes[i];
        mesh.visible = i < visibleCount;
        if (!mesh.visible) continue;
        const meta = cardMeta[i];
        if (!isScroll && !reducedMotion) {
          meta.angle += meta.speed;
        }
        const spreadAngle = isScroll
          ? Math.PI * 0.5 + (i / Math.max(1, visibleCount)) * Math.PI * 2 - scrollSpin
          : (i / Math.max(1, visibleCount)) * Math.PI * 2 + (meta.angle - (i / maxCards) * Math.PI * 2);
        const radiusPull = isScroll && i === activeIdx ? meta.radius + 1.15 : meta.radius;
        const x = Math.cos(spreadAngle + currentRotY * 0.45) * radiusPull;
        const z = Math.sin(spreadAngle + currentRotY * 0.45) * radiusPull;
        const y =
          (hasOverlay ? 0.95 : 0) +
          (isScroll && i === activeIdx ? 0.15 : meta.height + Math.sin(elapsed * 0.7 + i * 0.9) * 0.26 + currentRotX * 0.5);
        const targetSc = isScroll ? (i === activeIdx ? 1.38 : 0.92) : 1;
        mesh.scale.x += (targetSc - mesh.scale.x) * 0.12;
        mesh.scale.y = mesh.scale.x;
        mesh.position.set(x, y, z);
        mesh.lookAt(camera.position);
      }

      if (hasOverlay) points.position.y = 0.6;

      renderer.render(scene, camera);
      if (!reducedMotion) {
        rafId = requestAnimationFrame(animate);
      }
    };
    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      host.removeEventListener('click', onCardClick);
      host.removeEventListener('pointermove', onPointerMove as EventListener);
      window.removeEventListener('resize', onResize);
      geo.dispose();
      ptsMat.dispose();
      cardGeo.dispose();
      cardMeshes.forEach((m) => m.material.dispose());
      texturesRef.current.forEach((t) => t.dispose());
      cardMeshesRef.current = [];
      texturesRef.current = [];
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [accentColor, backgroundColor, cardFooter, pointCount, disabled, reducedMotion, hasOverlay]);

  const focalIdx = Math.min(activeCards - 1, Math.floor(scrollProgress * Math.max(0, activeCards - 0.001)));

  return (
    <section
      ref={sectionRef}
      className={`relative w-full text-black ${isScrollMode ? 'lg:min-h-[340vh]' : `min-h-screen overflow-hidden`} ${className}`}
      style={{ backgroundColor }}
      role="region"
      aria-label={`${productName} Weekly Leaders`}
    >
      <div className={`relative w-full ${isScrollMode ? 'min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] overflow-x-clip lg:overflow-hidden' : 'min-h-screen overflow-x-clip'}`}>
      <div ref={containerRef} className="absolute inset-0 z-0" aria-hidden="true" />

      <div className="relative z-10 h-full min-h-screen flex flex-col justify-between gap-4 p-4 sm:p-8 lg:p-10 pointer-events-none">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1.5 max-w-xl bg-[#F5F3EE]/88 backdrop-blur-sm rounded-2xl px-4 py-3 border border-black/15">
            <span className="text-[11px] font-mono font-bold tracking-[0.2em] uppercase" style={{ color: '#92400E' }}>
              {eyebrow ?? activeVolumes[focalIdx % activeVolumes.length]}
            </span>
            <h2 className={`text-3xl sm:text-5xl font-black tracking-tighter leading-none text-black ${reducedMotion ? 'not-italic' : 'italic'}`}>
              {productName}
            </h2>
            <p className="text-neutral-800 text-xs sm:text-sm leading-relaxed">
              {subtitle}
            </p>
          </div>

          <div className="flex flex-col sm:items-end gap-2 pointer-events-auto self-start">
            {statsSlot}
            {onSelectVolume && (
              <button
                type="button"
                onClick={() => onSelectVolume(focalIdx)}
                className="px-4 py-2 rounded-xl border border-black/20 bg-[#1A1715] text-xs font-mono font-bold uppercase tracking-wider text-white hover:opacity-90 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                Open Featured User
              </button>
            )}
          </div>
        </div>

        {overlaySlot && (
          <div className="relative z-20 w-full max-w-7xl mx-auto mt-auto pointer-events-auto">
            {overlaySlot}
          </div>
        )}
      </div>
      </div>
    </section>
  );
}

export function COMP150Spatial3DInterface(props: COMP150Props): JSX.Element {
  return <COMP150Inner {...props} />;
}

export default COMP150Inner;
