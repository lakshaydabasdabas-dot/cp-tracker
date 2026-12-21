// GOD-LEVEL COMPONENT - COMP-348 (COMP-155) Generative & Procedural Visuals
// Zero-prop standalone mount. WebGL/Three.js procedural harmonic shader field,
// reactive pointer distortion, preset modes, prefers-reduced-motion support.

import React, { useRef, useEffect, useState, useCallback } from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

interface GenerativeVisualsProps {
  className?: string;
  presets?: Array<{ id: FieldPreset; name: string; code: string }>;
  headingTop?: string;
  headingAccent?: string;
  subline?: string;
}

type FieldPreset = 0 | 1 | 2;

// <----INSERT YOUR TYPOGRAPHY / COPY----->
const PRESETS: Array<{ id: FieldPreset; name: string; code: string }> = [
  { id: 0, name: 'Rating Ribbon', code: 'CF' },
  { id: 1, name: 'Contest Vortex', code: 'LC' },
  { id: 2, name: 'Elo Lattice', code: 'HR' },
];

// <----INSERT YOUR TYPOGRAPHY / COPY----->
const COMP155GenerativeVisualsGod = ({
  className,
  presets: customPresets,
  headingTop = 'RATING',
  headingAccent = 'VELOCITY',
  subline = 'Live cohort tier distribution across active coders · Move cursor to warp field',
}: GenerativeVisualsProps) => {
  const activePresets = customPresets?.length ? customPresets : PRESETS;
  const sectionRef = useRef<HTMLElement>(null);
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<number>(0);
  const pausedRef = useRef<boolean>(false);

  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollProgress = useScrollProgress(scrollWrapRef, isScrollMode);
  const isScrollModeRef = useRef(isScrollMode);
  const scrollTargetRef = useRef({ x: 0, y: 0 });

  const [preset, setPreset] = useState<FieldPreset>(0);
  const [paused, setPaused] = useState(false);
  const [webglError, setWebglError] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    isScrollModeRef.current = isScrollMode;
    if (!isScrollMode) return;
    const nextPreset = Math.min(2, Math.floor(scrollProgress * 3)) as FieldPreset;
    setPreset(nextPreset);
    const angle = scrollProgress * Math.PI * 2;
    scrollTargetRef.current = {
      x: Math.cos(angle) * 0.78,
      y: Math.sin(angle * 0.85) * 0.64,
    };
  }, [isScrollMode, scrollProgress]);

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    modeRef.current = preset;
  }, [preset]);

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const section = sectionRef.current;
    if (!canvas || !section) return;

    let disposed = false;
    let raf = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let geometry: THREE.BufferGeometry | null = null;
    let material: THREE.ShaderMaterial | null = null;

    let width = canvas.clientWidth || 800;
    let height = canvas.clientHeight || 680;

    try {
      // <----3D-DESIGN OF YOUR CHOICE----->
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(60, width / height, 0.1, 400);
      camera.position.z = 54;

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(1);
      renderer.setClearColor(0x000000, 0);

      const uniforms = {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uMode: { value: modeRef.current },
        uReducedMotion: { value: reducedMotion ? 1 : 0 },
      };

      const count = reducedMotion ? 2400 : 12000;
      const positions = new Float32Array(count * 3);
      const colors = new Float32Array(count * 3);
      const sizes = new Float32Array(count);

      for (let i = 0; i < count; i++) {
        const u = (i / count) * Math.PI * 16;
        const v = (Math.random() - 0.5) * 2.4;
        const radius = 18 + Math.cos(u * 0.5) * 7;
        positions[i * 3] = Math.cos(u) * radius + (Math.random() - 0.5) * 14;
        positions[i * 3 + 1] = Math.sin(u * 0.7) * 14 + v * 7;
        positions[i * 3 + 2] = Math.sin(u) * radius * 0.7 + (Math.random() - 0.5) * 12;

        const mix = i / count;
        colors[i * 3] = 0.85 + mix * 0.12;
        colors[i * 3 + 1] = 0.68 + Math.sin(mix * Math.PI) * 0.22;
        colors[i * 3 + 2] = 0.42 + (1 - mix) * 0.45;

        sizes[i] = 1.2 + Math.random() * 2.4;
      }

      // <----3D-DESIGN OF YOUR CHOICE----->
      geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));

      const vertexShader = `
        attribute float size;
        varying vec3 vColor;
        varying float vEnergy;
        uniform float uTime;
        uniform vec2 uMouse;
        uniform float uMode;
        uniform float uReducedMotion;

        void main() {
          vColor = color;
          vec3 pos = position;
          float energy = 0.0;

          if (uReducedMotion < 0.5) {
            vec2 mouseWorld = uMouse * 32.0;
            float d = length(pos.xy - mouseWorld);
            float influence = 1.0 - smoothstep(0.0, 22.0, d);
            vec3 radial = normalize(pos + vec3(0.0001));

            if (uMode < 0.5) {
              float wave = sin(pos.x * 0.12 + uTime * 1.1) * cos(pos.y * 0.14 - uTime * 0.9);
              pos += radial * wave * 4.2;
              pos.z += sin(pos.x * 0.1 + uTime) * 3.0;
            } else if (uMode < 1.5) {
              float angle = uTime * 0.4 + length(pos.xz) * 0.06;
              float c = cos(angle);
              float s = sin(angle);
              pos.xz = mat2(c, -s, s, c) * pos.xz;
              pos.y += sin(length(pos.xz) * 0.2 - uTime * 1.5) * 3.5;
            } else {
              pos.x += sin(pos.y * 0.25 + uTime) * 2.6;
              pos.y += cos(pos.z * 0.25 + uTime) * 2.6;
            }

            pos.xy += normalize(pos.xy - mouseWorld + vec2(0.0001)) * influence * 7.5;
            pos.z += influence * 8.0;
            energy = influence;
          }

          vEnergy = energy;
          vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          gl_PointSize = clamp((size + energy * 2.2) * (140.0 / max(1.0, -mvPosition.z)), 1.5, 18.0);
        }
      `;

      const fragmentShader = `
        varying vec3 vColor;
        varying float vEnergy;

        void main() {
          float dist = length(gl_PointCoord - vec2(0.5));
          if (dist > 0.5) discard;
          float glow = 1.0 - smoothstep(0.05, 0.5, dist);
          vec3 col = mix(vColor, vec3(0.96, 0.85, 0.55), vEnergy * 0.65);
          gl_FragColor = vec4(col * (0.9 + glow * 0.5), glow * (0.65 + vEnergy * 0.35));
        }
      `;

      // <----3D-DESIGN OF YOUR CHOICE----->
      material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
        transparent: true,
        depthWrite: false,
        vertexColors: true,
        blending: THREE.AdditiveBlending,
      });

      // <----3D-DESIGN OF YOUR CHOICE----->
      const points = new THREE.Points(geometry, material);
      scene.add(points);

      const handleResize = () => {
        if (!canvas || !renderer || disposed) return;
        width = canvas.clientWidth || 800;
        height = canvas.clientHeight || 680;
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setSize(width, height, false);
      };

      const targetMouse = new THREE.Vector2(0, 0);
      const handlePointerMove = (e: PointerEvent) => {
        const rect = section.getBoundingClientRect();
        targetMouse.x = ((e.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
        targetMouse.y = -((e.clientY - rect.top) / (rect.height || 1)) * 2 + 1;
      };

      const handleTouchMove = (e: TouchEvent) => {
        const t = e.touches[0];
        if (!t) return;
        const rect = section.getBoundingClientRect();
        targetMouse.x = ((t.clientX - rect.left) / (rect.width || 1)) * 2 - 1;
        targetMouse.y = -((t.clientY - rect.top) / (rect.height || 1)) * 2 + 1;
      };

      window.addEventListener('resize', handleResize);
      section.addEventListener('pointermove', handlePointerMove);
      section.addEventListener('touchmove', handleTouchMove, { passive: true });

      const animate = () => {
        if (disposed || !renderer || renderer.getContext().isContextLost()) return;
        uniforms.uMode.value = modeRef.current;
        if (isScrollModeRef.current) {
          targetMouse.set(scrollTargetRef.current.x, scrollTargetRef.current.y);
        }
        uniforms.uMouse.value.lerp(targetMouse, 0.08);
        if (!pausedRef.current && !reducedMotion) {
          uniforms.uTime.value += 0.014;
          points.rotation.y += 0.0022;
          points.rotation.x = Math.sin(uniforms.uTime.value * 0.2) * 0.14;
        }
        renderer.render(scene, camera);
        raf = requestAnimationFrame(animate);
      };

      animate();

      return () => {
        disposed = true;
        if (raf) cancelAnimationFrame(raf);
        window.removeEventListener('resize', handleResize);
        section.removeEventListener('pointermove', handlePointerMove);
        section.removeEventListener('touchmove', handleTouchMove);
        geometry?.dispose();
        material?.dispose();
        renderer?.dispose();
      };
    } catch {
      setWebglError(true);
    }
  }, [reducedMotion]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLElement>) => {
    if (e.code === 'Space') {
      e.preventDefault();
      setPaused((p) => !p);
    } else if (e.key === '1') {
      setPreset(0);
    } else if (e.key === '2') {
      setPreset(1);
    } else if (e.key === '3') {
      setPreset(2);
    }
  }, []);

  if (webglError) {
    return (
      <div className="w-full min-h-[680px] bg-[#08090e] flex items-center justify-center text-[#f4efe6] p-6">
        <div className="text-center">
          <h2 className="text-2xl font-bold tracking-tight mb-2">Procedural Visuals Unavailable</h2>
          <p className="text-[#8b95a7] tracking-wide">WebGL context could not be initialized.</p>
          <button
            type="button"
            onClick={() => setWebglError(false)}
            className="mt-4 inline-block px-6 py-2 bg-[#e5c17b] text-[#08090e] text-sm font-bold uppercase tracking-widest"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  const activePreset = activePresets[preset] ?? activePresets[0];

  return (
    <div
      ref={scrollWrapRef}
      className={isScrollMode ? 'relative min-h-[250vh] w-full overflow-x-clip bg-[#08090e]' : 'relative w-full'}
    >
      <section
        ref={sectionRef}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        className={`${
          isScrollMode
            ? 'sticky top-0 h-screen min-h-[600px]'
            : 'relative min-h-screen'
        } w-full bg-[#08090e] text-[#f4efe6] overflow-hidden focus:outline-none ${className || ''}`}
        role="region"
        aria-label="Contest history overview"
      >
        <canvas ref={canvasRef} className="absolute inset-0 z-0 w-full h-full block" aria-hidden="true" />

        {/* Subtle warm radial contrast scrim behind typography */}
        <div
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            background:
              'radial-gradient(circle at 28% 50%, rgba(8,9,14,0.58) 0%, rgba(8,9,14,0.12) 60%, transparent 100%)',
          }}
          aria-hidden="true"
        />

        {/* Editorial overlay */}
        <div
          className={`relative z-10 flex flex-col justify-between pointer-events-none ${
            isScrollMode ? 'h-full p-6 md:p-8' : 'min-h-screen p-8 md:p-14 md:pr-48 pr-44'
          }`}
        >
        <div className="flex flex-wrap justify-between items-center gap-4">
          <div className="flex items-center gap-3">
            <div className="w-16 h-[1px] bg-[#e5c17b]/70" />
            <span className="text-[10px] font-mono uppercase tracking-[0.28em] text-[#e5c17b]">
              Contest History Overview
            </span>
          </div>
          <div className="flex items-center gap-2 pointer-events-auto">
            {activePresets.map((item) => {
              const active = preset === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setPreset(item.id)}
                  className={`px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.18em] border transition-colors ${
                    active
                      ? 'border-[#e5c17b] bg-[#e5c17b] text-[#08090e] font-bold'
                      : 'border-white/15 bg-[#08090e]/65 text-[#f4efe6]/75 hover:border-[#e5c17b]/60'
                  }`}
                >
                  {item.name}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setPaused((p) => !p)}
              className="px-3 py-1.5 text-[10px] font-mono uppercase tracking-[0.18em] border border-white/15 bg-[#08090e]/65 text-[#f4efe6]/80 hover:border-white/40 transition-colors"
            >
              {paused ? 'Resume' : 'Pause'}
            </button>
          </div>
        </div>

        <div className="my-auto py-12 max-w-2xl">
          <p className="text-[11px] font-mono uppercase tracking-[0.34em] text-[#7aa2f7] mb-4">
            {activePreset.name} · Rating Overview
          </p>
          <h1 className="text-5xl sm:text-7xl md:text-8xl font-black text-[#f4efe6] tracking-tighter leading-[0.9] italic mb-6">
            {headingTop}
            <br />
            <span className="text-[#e5c17b]">{headingAccent}</span>
          </h1>
          <p className="text-xs sm:text-sm text-[#f4efe6]/75 tracking-[0.26em] uppercase font-medium max-w-md leading-relaxed">
            {subline}
          </p>
        </div>
      </div>
      </section>
    </div>
  );
};

export default COMP155GenerativeVisualsGod;
