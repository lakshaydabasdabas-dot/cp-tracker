import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useInteractionMode } from '../lib/interaction/modeContext';

export interface COMP079Props {
 ariaLabel?: string;
 eyebrow?: string;
 heading?: string;
 cardFooter?: string;
 radius?: number;
 count?: number;
 displacement?: number;
 stiffness?: number;
 damping?: number;
 titles?: string[];
 subtitles?: string[];
 reducedMotion?: boolean;
 onSelectFrame?: (idx: number) => void;
 statsSlot?: React.ReactNode;
 overlaySlot?: React.ReactNode;
}

const DEFAULT_COUNT = 7;
const DEFAULT_RADIUS = 2.6;

/**
 * COMP-079 — Experimental Navigation Reel
 * Palette: Swiss Ivory (#F5F3EE) / Vermilion (#FF3B00)
 *
 * A cinema-reel navigation gallery built with a custom Three.js GLSL displacement
 * shader, magnetic spring centering, variable-width optical typography, and full
 * keyboard ARIA navigation. Mounts interactively at frame 0 — no loading states,
 * no external images, no placeholder URLs.
 */
// <----INSERT YOUR GALLERY ITEMS----->
export function COMP079_ExperimentalNavigationReel({
 ariaLabel = 'Cinema reel navigation gallery',
 eyebrow,
 heading,
 cardFooter = 'THIS WEEK · LIVE REEL',
 radius = DEFAULT_RADIUS,
 count = DEFAULT_COUNT,
 displacement = 0.06,
 stiffness = 0.18,
 damping = 0.82,
 titles: customTitles,
 subtitles: customSubtitles,
 reducedMotion = false,
 onSelectFrame,
 statsSlot,
 overlaySlot,
}: COMP079Props): React.ReactElement {
 const interactionMode = useInteractionMode();
 const isScrollMode = interactionMode === 'scroll';

 const scrollOuterRef = useRef<HTMLDivElement>(null);
 const containerRef = useRef<HTMLDivElement>(null);
 const rafRef = useRef<number>(0);
 const mouseRef = useRef({ x: 0, y: 0 });
 const targetIndexRef = useRef(0);
 const currentAngleRef = useRef(0);
 const timeRef = useRef(0);
 const isScrollModeRef = useRef(isScrollMode);
 const scrollProgressRef = useRef(0);
 const scrollVelRef = useRef(0);
 const scrollTargetFloatRef = useRef(0);
 const useScrollTargetRef = useRef(false);
 const lastScrollIdxRef = useRef(-1);

 isScrollModeRef.current = isScrollMode;

  const titles = customTitles?.length ? customTitles : [
  'CODEFORCES',
  'LEETCODE',
  'CODECHEF',
  'ATCODER',
  'HACKERRANK',
  'DEBUTANTS',
  'SHAME WALL',
 ];
 const subtitles = customSubtitles?.length ? customSubtitles : [
  'Div 1–4 rating delta & solves.',
  'Weekly & Biweekly rank climbs.',
  'Starters rated movements.',
  'ABC, ARC & AGC performance.',
  'Algorithms & Math Elo gains.',
  'First-ever contest rookies.',
  'Zero contests all week.',
 ];

 const safeCount = Math.max(3, Math.min(count, titles.length));
 const [activeIndex, setActiveIndex] = useState(0);
 const [isReduced, setIsReduced] = useState(reducedMotion);
 const displacementRef = useRef(displacement);
 const stiffnessRef = useRef(stiffness);
 const dampingRef = useRef(damping);
 const reducedRef = useRef(isReduced);

 useEffect(() => { displacementRef.current = displacement; }, [displacement]);
 useEffect(() => { stiffnessRef.current = stiffness; }, [stiffness]);
 useEffect(() => { dampingRef.current = damping; }, [damping]);
 useEffect(() => { reducedRef.current = isReduced; }, [isReduced]);

 useEffect(() => {
  if (activeIndex >= safeCount) {
   targetIndexRef.current = 0;
   setActiveIndex(0);
  }
 }, [activeIndex, safeCount]);

 const vertexShader = `
  uniform float uTime;
  uniform float uDisplacement;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying float vWave;
  void main() {
   vUv = uv;
   vec3 pos = position;
   float wave = sin(pos.x * 3.0 + uTime * 1.8) * cos(pos.y * 2.2 - uTime * 1.1) * 0.5 + 0.5;
   vWave = wave;
   pos += normal * wave * uDisplacement * 0.45;
   vec3 perturbed = normalize(normal + vec3(cos(pos.x * 3.0 + uTime * 1.8) * 0.14, -sin(pos.y * 2.2 - uTime * 1.1) * 0.14, 0.0));
   vWorldNormal = normalize(normalMatrix * perturbed);
   gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
 `;

 const fragmentShader = `
  uniform float uTime;
  uniform float uActive;
  uniform float uIndex;
  uniform sampler2D uTex;
  varying vec2 vUv;
  varying vec3 vWorldNormal;
  varying float vWave;
  void main() {
   vec3 texCol = texture2D(uTex, vUv).rgb;
   vec3 charcoal = vec3(0.1, 0.1, 0.1);
   vec3 vermilion = vec3(1.0, 0.231, 0.0);

   vec3 N = normalize(vWorldNormal);
   float rim = pow(1.0 - max(0.0, dot(N, vec3(0.0, 0.0, 1.0))), 2.4);

   float borderX = step(vUv.x, 0.022) + step(0.978, vUv.x);
   float borderY = step(vUv.y, 0.018) + step(0.982, vUv.y);
   float border = clamp(borderX + borderY, 0.0, 1.0);

   vec3 base = texCol * (0.94 + uActive * 0.1);
   base = mix(base, vermilion, clamp(rim * (0.28 + uActive * 0.35), 0.0, 0.55));
   vec3 edgeCol = mix(charcoal, vermilion, uActive);
   vec3 color = mix(base, edgeCol, border * 0.92);
   gl_FragColor = vec4(color, 0.98);
  }
 `;

 const paintReelCard = (idx: number, title: string, subtitle: string): THREE.CanvasTexture => {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 704;
  const ctx = c.getContext('2d');
  if (ctx) {
   const isDark = idx % 2 === 1;
   ctx.fillStyle = isDark ? '#141413' : '#F5F3EE';
   ctx.fillRect(0, 0, 512, 704);

   // Sprocket holes along left and right film borders
   ctx.fillStyle = isDark ? 'rgba(245,243,238,0.18)' : 'rgba(20,20,19,0.16)';
   for (let y = 34; y < 680; y += 54) {
    ctx.fillRect(14, y, 16, 26);
    ctx.fillRect(482, y, 16, 26);
   }

   // Vermilion top film band
   ctx.fillStyle = '#FF3B00';
   ctx.fillRect(44, 42, 424, 10);

   ctx.fillStyle = '#FF3B00';
   ctx.font = '700 22px ui-monospace, SFMono-Regular, monospace';
   ctx.fillText(`CONTEST ${String(idx + 1).padStart(2, '0')} / ${String(safeCount).padStart(2, '0')}`, 48, 98);

   // Subtle graphic emblem
   ctx.strokeStyle = '#FF3B00';
   ctx.globalAlpha = 0.22;
   ctx.lineWidth = 4;
   ctx.beginPath();
   ctx.arc(388, 224, 72, 0, Math.PI * 2);
   ctx.stroke();
   ctx.globalAlpha = 1;

   // Bold contest title constrained inside card border
   ctx.fillStyle = isDark ? '#F5F3EE' : '#141413';
   ctx.font = '900 46px ui-sans-serif, system-ui, sans-serif';
   ctx.fillText(title, 48, 360, 416);

   ctx.fillStyle = '#FF3B00';
   ctx.fillRect(48, 392, 112, 6);

   // Wrap live subtitle data cleanly inside card width
   ctx.fillStyle = isDark ? 'rgba(245,243,238,0.92)' : 'rgba(20,20,19,0.88)';
   ctx.font = '600 24px ui-monospace, SFMono-Regular, monospace';
   const words = subtitle.split(' ');
   let line = '';
   let cy = 456;
   for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > 410 && line) {
     if (cy > 590) break;
     ctx.fillText(line, 48, cy, 416);
     line = w;
     cy += 34;
    } else {
     line = test;
    }
   }
   if (line && cy <= 600) ctx.fillText(line, 48, cy, 416);

   // Footer tag
   ctx.fillStyle = isDark ? 'rgba(245,243,238,0.72)' : 'rgba(20,20,19,0.72)';
   ctx.font = '600 18px ui-monospace, SFMono-Regular, monospace';
   ctx.fillText(cardFooterRef.current, 48, 650, 416);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
 };

 const titlesRef = useRef(titles);
 const subtitlesRef = useRef(subtitles);
 const onSelectFrameRef = useRef(onSelectFrame);
 const cardFooterRef = useRef(cardFooter);
 titlesRef.current = titles;
 subtitlesRef.current = subtitles;
 onSelectFrameRef.current = onSelectFrame;
 cardFooterRef.current = cardFooter;
 const reelMatsRef = useRef<THREE.ShaderMaterial[]>([]);
 const reelTexRef = useRef<THREE.CanvasTexture[]>([]);
 const dataKey = `${safeCount}|${cardFooter}|${titles.join('|')}||${subtitles.join('|')}`;

 useEffect(() => {
  if (!reelMatsRef.current.length) return;
  reelMatsRef.current.forEach((mat, i) => {
   const nextTex = paintReelCard(i, titlesRef.current[i] ?? '', subtitlesRef.current[i] ?? '');
   const oldTex = reelTexRef.current[i];
   reelTexRef.current[i] = nextTex;
   mat.uniforms.uTex.value = nextTex;
   oldTex?.dispose();
  });
 }, [dataKey]);

 const goToIndex = useCallback((index: number) => {
  const next = ((index % safeCount) + safeCount) % safeCount;
  useScrollTargetRef.current = false;
  targetIndexRef.current = next;
  setActiveIndex(next);
 }, [safeCount]);

 const goNext = useCallback(() => goToIndex(targetIndexRef.current + 1), [goToIndex]);
 const goPrev = useCallback(() => goToIndex(targetIndexRef.current - 1), [goToIndex]);

 useEffect(() => {
  const onKeyDown = (e: KeyboardEvent) => {
   const target = e.target as HTMLElement | null;
   if (!target || !containerRef.current?.contains(target)) return;
   const tag = target.tagName;
   if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
   if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); goNext(); }
   else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); goPrev(); }
   else if (e.key === 'Home') { e.preventDefault(); goToIndex(0); }
   else if (e.key === 'End') { e.preventDefault(); goToIndex(safeCount - 1); }
  };
  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
 }, [safeCount, goNext, goPrev, goToIndex]);

 // Respect prefers-reduced-motion without mutating props
 useEffect(() => {
  if (typeof window === 'undefined') return;
  const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => setIsReduced(reducedMotion || mql.matches);
  update();
  mql.addEventListener('change', update);
  return () => mql.removeEventListener('change', update);
 }, [reducedMotion]);

 // Scroll choreography when Showcase Scroll mode is active
 useEffect(() => {
  if (!isScrollMode) {
   useScrollTargetRef.current = false;
   scrollProgressRef.current = 0;
   scrollVelRef.current = 0;
   scrollTargetFloatRef.current = 0;
   lastScrollIdxRef.current = -1;
   return undefined;
  }

  const outer = scrollOuterRef.current;
  if (!outer) return undefined;

  const findScrollAncestor = (el: HTMLElement): HTMLElement | null => {
   const marked = el.closest('[data-showcase-scroll-stage="true"]');
   if (marked instanceof HTMLElement) return marked;
   let p = el.parentElement;
   while (p && p !== document.body && p !== document.documentElement) {
    const oy = window.getComputedStyle(p).overflowY;
    if (oy === 'auto' || oy === 'scroll') return p;
    p = p.parentElement;
   }
   return null;
  };

  const scrollAncestor = findScrollAncestor(outer);
  let disposed = false;
  let rafSync = 0;
  let lastProgress = 0;
  let lastTime = performance.now();

  const adjustVel = (vel: number) => {
   if (reducedRef.current) {
    scrollVelRef.current = 0;
    return;
   }
   scrollVelRef.current = Math.max(-0.25, Math.min(0.25, scrollVelRef.current * 0.45 + vel * 0.55));
  };

  const applyProgress = (next: number, impulseVel?: number) => {
   if (disposed) return;
   const clamped = Math.min(1, Math.max(0, next));
   const now = performance.now();
   if (Math.abs(clamped - lastProgress) > 1e-5) {
    const dt = Math.max(8, now - lastTime);
    adjustVel(((clamped - lastProgress) / dt) * 16);
    lastProgress = clamped;
    lastTime = now;
    useScrollTargetRef.current = true;
   } else if (impulseVel) {
    adjustVel(impulseVel);
   }

   scrollProgressRef.current = clamped;

   const floatIdx = clamped * (safeCount - 1);
   scrollTargetFloatRef.current = floatIdx;
   const discreteIdx = Math.min(safeCount - 1, Math.max(0, Math.round(floatIdx)));
   if (discreteIdx !== lastScrollIdxRef.current) {
    lastScrollIdxRef.current = discreteIdx;
    targetIndexRef.current = discreteIdx;
    useScrollTargetRef.current = true;
    setActiveIndex(discreteIdx);
   }
  };

  const measure = () => {
   if (disposed) return;
   let next = 0;
   if (scrollAncestor) {
    const max = scrollAncestor.scrollHeight - scrollAncestor.clientHeight;
    if (max > 1) next = scrollAncestor.scrollTop / max;
   } else {
    const rect = outer.getBoundingClientRect();
    const span = rect.height - window.innerHeight;
    if (span > 1) {
     next = -rect.top / span;
    } else {
     const doc = document.documentElement;
     const docMax = doc.scrollHeight - window.innerHeight;
     next = docMax > 1 ? (window.scrollY || doc.scrollTop) / docMax : 0;
    }
   }
   applyProgress(next);
  };

  const scheduleMeasure = () => {
   if (disposed || rafSync) return;
   rafSync = requestAnimationFrame(() => {
    rafSync = 0;
    measure();
   });
  };

  const onWheel = (e: WheelEvent) => {
   const maxAncestor = scrollAncestor ? scrollAncestor.scrollHeight - scrollAncestor.clientHeight : 0;
   const docMax = document.documentElement.scrollHeight - window.innerHeight;
   if (maxAncestor <= 1 && docMax <= 1) {
    applyProgress(scrollProgressRef.current + e.deltaY * 0.0008, e.deltaY * 0.0008);
   } else {
    adjustVel(e.deltaY * 0.0003);
    scheduleMeasure();
   }
  };

  measure();
  scrollAncestor?.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('scroll', measure, { passive: true });
  window.addEventListener('resize', scheduleMeasure, { passive: true });
  outer.addEventListener('wheel', onWheel, { passive: true });

  return () => {
   disposed = true;
   cancelAnimationFrame(rafSync);
   scrollAncestor?.removeEventListener('scroll', measure);
   window.removeEventListener('scroll', measure);
   window.removeEventListener('resize', scheduleMeasure);
   outer.removeEventListener('wheel', onWheel);
  };
 }, [isScrollMode, safeCount]);

 // Pointer hover tracking for subtle parallax
 useEffect(() => {
  const el = containerRef.current;
  if (!el) return;
  const onMove = (e: PointerEvent) => {
   const rect = el.getBoundingClientRect();
   mouseRef.current.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
   mouseRef.current.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
  };
  const onLeave = () => {
   mouseRef.current.x = 0;
   mouseRef.current.y = 0;
  };
  el.addEventListener('pointermove', onMove);
  el.addEventListener('pointerleave', onLeave);
  return () => {
   el.removeEventListener('pointermove', onMove);
   el.removeEventListener('pointerleave', onLeave);
  };
 }, []);

 // Three.js scene — mounts once at frame 0
 useEffect(() => {
  const el = containerRef.current;
  if (!el) return undefined;

  let disposed = false;
  const w0 = Math.max(1, el.clientWidth);
  const h0 = Math.max(1, el.clientHeight);

  // <----3D-DESIGN OF YOUR CHOICE----->
  const scene = new THREE.Scene();
  const hasOverlay = Boolean(overlaySlot);
  const camZ = hasOverlay ? Math.max(8.8, radius * 3.35) : Math.max(7.4, radius * 2.75);
  const camera = new THREE.PerspectiveCamera(44, w0 / h0, 0.1, 100);
  camera.position.set(0, 0.15, camZ);
  camera.lookAt(0, 0, 0);

  let renderer: THREE.WebGLRenderer;
  try {
   renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
   return undefined;
  }
  renderer.setSize(w0, h0);
  renderer.setPixelRatio(1);
  renderer.setClearColor(0xf5f3ee, 1);
  renderer.domElement.className = 'absolute inset-0 w-full h-full block z-0 pointer-events-none';
  renderer.domElement.setAttribute('aria-hidden', 'true');
  el.appendChild(renderer.domElement);

  // <----3D-DESIGN OF YOUR CHOICE----->
  const geometry = new THREE.PlaneGeometry(1.55, 2.15, 36, 48);
  const reelGroup = new THREE.Group();
  const frames: THREE.Mesh[] = [];
  const materials: THREE.ShaderMaterial[] = [];
  const textures: THREE.CanvasTexture[] = [];
  const spacing = (Math.PI * 2) / safeCount;

  for (let i = 0; i < safeCount; i++) {
   const tex = paintReelCard(i, titlesRef.current[i] ?? '', subtitlesRef.current[i] ?? '');
   textures.push(tex);
   const material = new THREE.ShaderMaterial({
    uniforms: {
     uTime: { value: 0 },
     uDisplacement: { value: displacementRef.current },
     uActive: { value: i === 0 ? 1 : 0 },
     uIndex: { value: i },
     uTex: { value: tex },
    },
    vertexShader,
    fragmentShader,
    transparent: true,
    side: THREE.DoubleSide,
   });
   materials.push(material);

   // <----3D-DESIGN OF YOUR CHOICE----->
   const mesh = new THREE.Mesh(geometry, material);
   const angle = i * spacing;
   mesh.position.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius);
   mesh.rotation.y = angle;
   mesh.userData = { index: i, angle };
   reelGroup.add(mesh);
   frames.push(mesh);
  }
  reelMatsRef.current = materials;
  reelTexRef.current = textures;
  scene.add(reelGroup);

  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();

  const onClick = (e: MouseEvent) => {
   if ((e.target as HTMLElement)?.closest('button')) return;
   const rect = el.getBoundingClientRect();
   pointer.set(((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1);
   raycaster.setFromCamera(pointer, camera);
   const intersects = raycaster.intersectObjects(frames);
   if (intersects.length > 0) {
    const idx = (intersects[0].object as THREE.Mesh).userData.index as number;
    goToIndex(idx);
    onSelectFrameRef.current?.(idx);
   }
  };
  const onFrameHover = (e: PointerEvent) => {
   if ((e.target as HTMLElement)?.closest('button')) {
    el.style.cursor = '';
    return;
   }
   const rect = el.getBoundingClientRect();
   pointer.set(((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1, -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1);
   raycaster.setFromCamera(pointer, camera);
   el.style.cursor = raycaster.intersectObjects(frames).length > 0 ? 'pointer' : '';
  };
  el.addEventListener('click', onClick);
  el.addEventListener('pointermove', onFrameHover);

  const animate = () => {
   if (disposed || renderer.getContext().isContextLost()) return;
   rafRef.current = requestAnimationFrame(animate);

   const reduced = reducedRef.current;
   const scrollActive = isScrollModeRef.current;
   const sp = scrollProgressRef.current;
   const sv = reduced ? 0 : scrollVelRef.current;
   if (!reduced) {
    timeRef.current += 0.016;
    scrollVelRef.current *= 0.9;
   }

   const activeFloat = scrollActive && useScrollTargetRef.current ? scrollTargetFloatRef.current : targetIndexRef.current;
   const targetAngle = activeFloat * spacing;
   let delta = targetAngle - currentAngleRef.current;
   while (delta > Math.PI) delta -= Math.PI * 2;
   while (delta < -Math.PI) delta += Math.PI * 2;
   const dampFactor = Math.min(0.28, Math.max(0.06, stiffnessRef.current * (1 - dampingRef.current * 0.25)));
   currentAngleRef.current += reduced ? delta : delta * dampFactor;

   if (scrollActive) {
    camera.position.z = camZ - (reduced ? 0 : Math.sin(sp * Math.PI) * 0.7);
    camera.position.y = reduced ? 0.15 : 0.15 + (0.5 - sp) * 0.28;
    camera.lookAt(0, 0, 0);
    reelGroup.position.y = hasOverlay ? 0.88 : 0;
    reelGroup.rotation.y = -currentAngleRef.current;
    reelGroup.rotation.x = reduced ? 0 : (sp - 0.5) * 0.12;
   } else {
    camera.position.set(0, 0.15, camZ);
    camera.lookAt(0, 0, 0);
    reelGroup.position.y = hasOverlay ? 0.88 : 0;
    reelGroup.rotation.y = -currentAngleRef.current + (reduced ? 0 : mouseRef.current.x * 0.14);
    reelGroup.rotation.x = reduced ? 0 : -mouseRef.current.y * 0.08;
   }

   frames.forEach((mesh, i) => {
    const baseAngle = i * spacing;
    let rel = baseAngle - currentAngleRef.current;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    const facing = Math.max(0, 1.0 - Math.abs(rel) / Math.PI);
    mesh.scale.setScalar(0.74 + facing * 0.34);
    mesh.rotation.x = rel * 0.14;
    mesh.position.y = Math.abs(rel) > Math.PI / 2 ? -0.35 : 0.08;

    const mat = materials[i];
    mat.uniforms.uTime.value = timeRef.current;
    mat.uniforms.uDisplacement.value = reduced
     ? 0.01
     : displacementRef.current + (scrollActive ? Math.min(0.16, Math.abs(sv) * 0.45) : 0);
    const activeGlow = scrollActive && useScrollTargetRef.current
     ? Math.max(0, 1.0 - Math.abs(i - activeFloat) * 0.85)
     : i === targetIndexRef.current
      ? 1.0
      : 0.0;
    mat.uniforms.uActive.value += (activeGlow - mat.uniforms.uActive.value) * 0.14;
   });

   renderer.render(scene, camera);
  };

  animate();

  const onResize = () => {
   if (disposed) return;
   const w = Math.max(1, el.clientWidth);
   const h = Math.max(1, el.clientHeight);
   camera.aspect = w / h;
   camera.updateProjectionMatrix();
   renderer.setSize(w, h);
  };
  const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
  ro?.observe(el);
  window.addEventListener('resize', onResize);

  return () => {
   disposed = true;
   cancelAnimationFrame(rafRef.current);
   ro?.disconnect();
   window.removeEventListener('resize', onResize);
   el.removeEventListener('click', onClick);
   el.removeEventListener('pointermove', onFrameHover);
   if (el.contains(renderer.domElement)) {
    el.removeChild(renderer.domElement);
   }
   reelTexRef.current.forEach((tx) => tx.dispose());
   materials.forEach((m) => m.dispose());
   reelMatsRef.current = [];
   reelTexRef.current = [];
   geometry.dispose();
   renderer.dispose();
  };
 }, [safeCount, radius, goToIndex]);

 const rmStyle = isReduced ? 'reduce-motion' : '';

 return (
  <div
   ref={scrollOuterRef}
   className={isScrollMode ? 'relative w-full lg:min-h-[340vh] overflow-x-clip bg-[#f5f3ee]' : 'relative w-full'}
  >
  <section
   ref={containerRef}
   role="region"
   aria-label={ariaLabel}
   aria-roledescription="navigation reel"
   tabIndex={0}
   className={
    isScrollMode
     ? `relative min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] w-full overflow-x-clip lg:overflow-hidden bg-[#f5f3ee] text-[#1a1a1a] flex flex-col justify-between gap-4 p-4 sm:p-6 md:p-10 ${rmStyle}`
     : `relative min-h-[680px] w-full overflow-hidden bg-[#f5f3ee] text-[#1a1a1a] flex flex-col justify-between p-6 md:p-10 ${rmStyle}`
   }
   data-preview-ready="true"
  >
   {/* Top header: Cinema Reel caption + controls */}
   <div className="relative z-20 flex flex-wrap items-start justify-between gap-4">
    <header className="pointer-events-none bg-[#f5f3ee]/92 backdrop-blur-xs border border-[#1a1a1a]/15 px-4 py-3 max-w-xl">
     <div className="font-mono text-[0.7rem] font-bold uppercase tracking-[0.22em] text-[#ff3b00]">
      {eyebrow ?? `WEEKLY CONTESTS · ${String(activeIndex + 1).padStart(2, '0')} / ${String(safeCount).padStart(2, '0')}`}
     </div>
     <h2
      id="reel-current-title"
      className="mt-1 text-[clamp(1.75rem,3.6vw,3rem)] font-black tracking-tighter italic text-[#1a1a1a] leading-none"
     >
      {heading ?? titles[activeIndex]}
     </h2>
     <p
      id="reel-current-subtitle"
      className="mt-1.5 text-xs md:text-sm text-[#1a1a1a] tracking-wider font-semibold"
     >
      {titles[activeIndex]} — {subtitles[activeIndex]}
     </p>
    </header>

    <div className="flex flex-col items-start sm:items-end gap-2 pointer-events-auto w-full sm:w-auto">
     {statsSlot}
     <div className="flex flex-wrap items-center gap-2">
     <button
      type="button"
      onClick={goPrev}
      aria-label="Previous reel frame"
      className="px-3 py-1.5 border border-[#1a1a1a]/35 bg-[#f5f3ee]/92 text-xs font-mono font-bold uppercase tracking-widest hover:border-[#ff3b00] hover:text-[#ff3b00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b00] transition-colors cursor-pointer"
     >
      ← Prev
     </button>
     <button
      type="button"
      onClick={goNext}
      aria-label="Next reel frame"
      className="px-3 py-1.5 border border-[#1a1a1a] bg-[#1a1a1a] text-[#f5f3ee] text-xs font-mono font-bold uppercase tracking-widest hover:bg-[#ff3b00] hover:border-[#ff3b00] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b00] transition-colors cursor-pointer"
     >
      Next →
     </button>
     {onSelectFrame && (
      <button
       type="button"
       onClick={() => onSelectFrame(activeIndex)}
       className="px-3 py-1.5 border border-[#ff3b00] bg-[#ff3b00] text-[#fffdf9] text-xs font-mono font-bold uppercase tracking-widest hover:bg-[#1a1a1a] hover:border-[#1a1a1a] transition-colors cursor-pointer"
      >
       Open Profile
      </button>
     )}
     </div>
    </div>
   </div>

   {overlaySlot && (
    <div className="relative z-20 w-full max-w-7xl mx-auto mt-auto pb-2 pointer-events-auto">
     {overlaySlot}
    </div>
   )}

   {/* Bottom reel chapter rail */}
   {isScrollMode ? (
    <nav
     className="relative z-20 w-full overflow-x-auto pt-4 border-t border-[#1a1a1a]/15"
     role="tablist"
     aria-label="Reel navigation controls"
    >
     <div className="flex items-center justify-start md:justify-center gap-2 md:gap-3 py-1 min-w-max">
      {titles.slice(0, safeCount).map((title, i) => {
       const active = i === activeIndex;
       return (
        <button
         key={`${title}-${i}`}
         type="button"
         role="tab"
         aria-selected={active}
         aria-controls={`reel-frame-${i}`}
         data-index={String(i)}
         onClick={() => { goToIndex(i); onSelectFrame?.(i); }}
         className={`relative w-[132px] md:w-[144px] shrink-0 px-3 py-2 border text-left transition-colors duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b00] ${
          active
           ? 'bg-[#ff3b00] text-[#fffdf9] border-[#1a1a1a] shadow-[3px_3px_0_0_#1a1a1a]'
           : 'bg-[#f5f3ee]/92 text-[#1a1a1a] border-[#1a1a1a]/25 hover:border-[#ff3b00]'
         }`}
        >
         <span className="block font-mono text-[0.62rem] tracking-widest opacity-80">
          {String(i + 1).padStart(2, '0')}
         </span>
         <span id={`reel-frame-${i}`} className="block text-xs md:text-sm font-black tracking-tight uppercase leading-tight truncate">
          {title}
         </span>
        </button>
       );
      })}
     </div>
    </nav>
   ) : (
    <nav
     className="relative z-20 flex flex-wrap items-center justify-center gap-2 md:gap-3 pt-4 border-t border-[#1a1a1a]/15"
     role="tablist"
     aria-label="Reel navigation controls"
    >
     {titles.slice(0, safeCount).map((title, i) => {
      const active = i === activeIndex;
      return (
       <button
        key={`${title}-${i}`}
        type="button"
        role="tab"
        aria-selected={active}
        aria-controls={`reel-frame-${i}`}
        data-index={String(i)}
        onClick={() => { goToIndex(i); onSelectFrame?.(i); }}
        className={`relative px-3.5 py-2 border text-left transition-all duration-200 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#ff3b00] ${
         active
          ? 'bg-[#ff3b00] text-[#fffdf9] border-[#1a1a1a] shadow-[3px_3px_0_0_#1a1a1a] -translate-y-0.5'
          : 'bg-[#f5f3ee]/92 text-[#1a1a1a] border-[#1a1a1a]/25 hover:border-[#ff3b00]'
        }`}
       >
        <span className="block font-mono text-[0.62rem] tracking-widest opacity-80">
         {String(i + 1).padStart(2, '0')}
        </span>
        <span id={`reel-frame-${i}`} className="block text-xs md:text-sm font-black tracking-tight uppercase leading-tight">
         {title}
        </span>
       </button>
      );
     })}
    </nav>
   )}

   <p className="sr-only" aria-live="polite">
    Frame {activeIndex + 1} of {safeCount}: {titles[activeIndex]}. Use arrow keys to navigate the reel.
   </p>
  </section>
  </div>
 );
}

export default COMP079_ExperimentalNavigationReel;
