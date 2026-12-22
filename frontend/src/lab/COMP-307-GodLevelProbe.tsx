import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Sparkles, Loader2, AlertTriangle, Radio } from 'lucide-react';

/**
 * COMP-115 · 07-buttons · God-Level Probe CTA
 *
 * WebGL shader-driven magnetic probe stage with a rippling distortion
 * field, orbiting particle ring, SVG telemetry reticle, and full
 * idle/loading/empty/error state machine.
 *
 * Zero props required — standalone mountable.
 */

type ProbeStatus = 'idle' | 'loading' | 'empty' | 'error';

interface GodLevelProbeProps {
  className?: string;
  label?: string;
  onClick?: () => void;
  status?: ProbeStatus;
}

const DEFAULT_LABEL = 'REGISTER ACCOUNTS';

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const VERTEX_SHADER = `
  uniform float uTime;
  uniform float uHover;
  uniform vec2 uMouse;
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vUv = uv;
    vec3 pos = position;
    vec2 centered = (uv - 0.5) * 2.0;
    vec2 toMouse = centered - uMouse;
    float dist = length(toMouse);
    vDist = dist;
    float r = length(centered);
    float ripple = sin(r * 7.0 - uTime * 2.6) * (0.06 + uHover * 0.10);
    vec2 dir = dist > 0.0001 ? toMouse / dist : vec2(0.0);
    float magnetic = (1.0 - smoothstep(0.0, 1.35, dist)) * (0.14 + uHover * 0.22);
    pos.xy += dir * magnetic;
    pos.z += ripple;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

// <----INSERT YOUR SHADER / VISUAL EFFECT----->
const FRAGMENT_SHADER = `
  uniform float uTime;
  uniform float uHover;
  uniform float uAspect;
  uniform vec2 uMouse;
  uniform vec3 uColor;
  varying vec2 vUv;
  varying float vDist;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    p.x *= uAspect;
    float r = length(p);
    float ring1 = 1.0 - smoothstep(0.0, 0.035, abs(r - (0.42 + sin(uTime * 1.6) * 0.025)));
    float ring2 = (1.0 - smoothstep(0.0, 0.025, abs(r - (0.68 + cos(uTime * 1.2) * 0.03)))) * 0.6;
    float mouseGlow = exp(-length((vUv - 0.5) * 2.0 - uMouse) * 2.0) * (0.68 + 0.75 * uHover);
    float coreGlow = exp(-r * 2.1) * (0.38 + 0.35 * uHover);
    float wave = 0.5 + 0.5 * sin(r * 16.0 - uTime * 3.2);
    vec3 col = uColor * (coreGlow + ring1 * 0.9 + ring2 + mouseGlow * 0.85 + wave * 0.18 * exp(-r * 1.5));
    float alpha = clamp(coreGlow + ring1 * 0.85 + ring2 * 0.65 + mouseGlow * 0.6, 0.0, 0.92);
    gl_FragColor = vec4(col, alpha);
  }
`;

// <----INSERT YOUR BUTTON / CTA DESIGN----->
const STATUS_META: Record<ProbeStatus, { color: string; hex: number; badge: string }> = {
  idle: { color: '#34d399', hex: 0x34d399, badge: 'READY · SIGNAL LOCKED' },
  loading: { color: '#38bdf8', hex: 0x38bdf8, badge: 'CALIBRATING FIELD' },
  empty: { color: '#94a3b8', hex: 0x64748b, badge: 'NO CARRIER' },
  error: { color: '#fb7185', hex: 0xfb7185, badge: 'HARMONIC FAULT' },
};

// <----INSERT YOUR BUTTON / CTA DESIGN----->
export default function GodLevelProbe({
  className = '',
  label: labelProp,
  onClick,
  status: statusProp = 'idle',
}: GodLevelProbeProps) {
  const label = labelProp ?? DEFAULT_LABEL;
  const [activeStatus, setActiveStatus] = useState<ProbeStatus>(statusProp);
  const [isReduced, setIsReduced] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [pressed, setPressed] = useState(false);

  useEffect(() => {
    setActiveStatus(statusProp);
  }, [statusProp]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLElement>(null);
  const hoveredRef = useRef(false);
  hoveredRef.current = hovered;
  const statusRef = useRef<ProbeStatus>(activeStatus);
  statusRef.current = activeStatus;
  const pointerRef = useRef({ x: 0, y: 0 });
  const targetPointerRef = useRef({ x: 0, y: 0 });
  const kickFrameRef = useRef<() => void>(() => {});

  useEffect(() => {
    kickFrameRef.current();
  }, [hovered, activeStatus]);

  const isLoading = activeStatus === 'loading';
  const isEmpty = activeStatus === 'empty';
  const isError = activeStatus === 'error';
  const meta = STATUS_META[activeStatus];

  // Reduced motion detection
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setIsReduced(mq.matches);
    const handler = () => setIsReduced(mq.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  // Three.js WebGL stage scene (initialized once per reduced-motion setting)
  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;

    let disposed = false;
    const w = Math.max(1, stage.clientWidth);
    const h = Math.max(1, stage.clientHeight);
    const aspect = w / h;

    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-aspect, aspect, 1, -1, 0.1, 10);
    camera.position.z = 2;

    const initialAspect = aspect;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(1);
    renderer.setSize(w, h, false);

    // <----3D-DESIGN OF YOUR CHOICE----->
    const geometry = new THREE.PlaneGeometry(aspect * 2, 2, 48, 48);
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uHover: { value: 0 },
        uAspect: { value: aspect },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uColor: { value: new THREE.Color(STATUS_META[statusRef.current].hex) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
    });
    // <----3D-DESIGN OF YOUR CHOICE----->
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    // Orbiting satellite particles
    const particleCount = 48;
    // <----3D-DESIGN OF YOUR CHOICE----->
    const particleGeometry = new THREE.BufferGeometry();
    const positions = new Float32Array(particleCount * 3);
    for (let i = 0; i < particleCount; i++) {
      const angle = (i / particleCount) * Math.PI * 2;
      const r = 0.56 + (i % 3) * 0.14;
      positions[i * 3] = Math.cos(angle) * r;
      positions[i * 3 + 1] = Math.sin(angle) * r;
      positions[i * 3 + 2] = 0.1;
    }
    particleGeometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    // <----3D-DESIGN OF YOUR CHOICE----->
    const particleMaterial = new THREE.PointsMaterial({
      color: STATUS_META[statusRef.current].hex,
      size: 0.04,
      transparent: true,
      opacity: 0.85,
    });
    const particles = new THREE.Points(particleGeometry, particleMaterial);
    scene.add(particles);

    const targetColor = new THREE.Color(STATUS_META[statusRef.current].hex);
    const start = performance.now();
    let frame = 0;

    const animate = () => {
      frame = 0;
      if (disposed || renderer.getContext().isContextLost()) return;
      const elapsed = isReduced ? 0 : (performance.now() - start) / 1000;

      pointerRef.current.x += (targetPointerRef.current.x - pointerRef.current.x) * (isReduced ? 1 : 0.12);
      pointerRef.current.y += (targetPointerRef.current.y - pointerRef.current.y) * (isReduced ? 1 : 0.12);

      targetColor.setHex(STATUS_META[statusRef.current].hex);
      material.uniforms.uColor.value.lerp(targetColor, isReduced ? 1 : 0.1);
      particleMaterial.color.lerp(targetColor, isReduced ? 1 : 0.1);

      material.uniforms.uTime.value = elapsed;
      material.uniforms.uHover.value += ((hoveredRef.current ? 1 : 0) - material.uniforms.uHover.value) * (isReduced ? 1 : 0.12);
      material.uniforms.uMouse.value.set(pointerRef.current.x, pointerRef.current.y);

      if (!isReduced) {
        const speed = statusRef.current === 'loading' ? 1.4 : hoveredRef.current ? 0.65 : 0.25;
        particles.rotation.z = elapsed * speed;
        particles.rotation.x = Math.sin(elapsed * 0.6) * 0.18;
      }

      renderer.render(scene, camera);
      if (!isReduced) {
        frame = requestAnimationFrame(animate);
      }
    };
    const kickFrame = () => {
      if (disposed || frame) return;
      frame = requestAnimationFrame(animate);
    };
    kickFrameRef.current = kickFrame;
    frame = requestAnimationFrame(animate);

    const onResize = () => {
      if (disposed) return;
      const rw = Math.max(1, stage.clientWidth);
      const rh = Math.max(1, stage.clientHeight);
      const nextAspect = rw / rh;
      camera.left = -nextAspect;
      camera.right = nextAspect;
      camera.updateProjectionMatrix();
      material.uniforms.uAspect.value = nextAspect;
      mesh.scale.x = nextAspect / initialAspect;
      renderer.setPixelRatio(1);
      renderer.setSize(rw, rh, false);
      if (isReduced) kickFrame();
    };
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(stage);

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
      geometry.dispose();
      material.dispose();
      particleGeometry.dispose();
      particleMaterial.dispose();
      renderer.dispose();
    };
  }, [isReduced]);

  const handleStagePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
    targetPointerRef.current = { x: nx, y: ny };
  }, []);

  const handleClick = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (isLoading || isError || isEmpty) return;
      onClick?.();
    },
    [isLoading, isError, isEmpty, onClick]
  );

  const scale = pressed ? 0.96 : hovered ? 1.04 : 1;

  return (
    <section
      ref={stageRef}
      onPointerMove={handleStagePointerMove}
      className={`relative w-full min-h-screen bg-[#070b12] text-[#f8fafc] flex flex-col items-center justify-between overflow-hidden px-6 py-10 ${className}`}
      role="region"
      aria-label="Register accounts"
    >
      {/* WebGL Stage Surface */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 w-full h-full block pointer-events-none"
        aria-hidden="true"
      />

      {/* Ambient Precision Reticle SVG */}
      <svg
        className="absolute inset-0 z-[1] w-full h-full pointer-events-none opacity-20"
        viewBox="0 0 800 600"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <circle cx="400" cy="300" r="190" fill="none" stroke={meta.color} strokeWidth="0.75" strokeDasharray="4 8" />
        <line x1="400" y1="60" x2="400" y2="540" stroke={meta.color} strokeWidth="0.5" strokeDasharray="2 10" />
        <line x1="140" y1="300" x2="660" y2="300" stroke={meta.color} strokeWidth="0.5" strokeDasharray="2 10" />
      </svg>

      {/* Top Stage Header */}
      <header className="relative z-10 w-full max-w-4xl flex flex-wrap items-center justify-center gap-4 text-[11px] font-mono uppercase tracking-[0.22em]">
        <div className="flex items-center gap-2.5 text-[#cbd5e1]">
          <Radio className="w-3.5 h-3.5" style={{ color: meta.color }} aria-hidden="true" />
          <span>JOIN THE PUBLIC LEADERBOARD</span>
        </div>
      </header>

      {/* Center Register CTA */}
      <div className="relative z-10 flex flex-col items-center gap-6 my-auto">
        <button
          type="button"
          onClick={handleClick}
          onMouseEnter={() => setHovered(true)}
          onMouseLeave={() => {
            setHovered(false);
            setPressed(false);
          }}
          onMouseDown={() => setPressed(true)}
          onMouseUp={() => setPressed(false)}
          disabled={isLoading || isError || isEmpty}
          aria-busy={isLoading || undefined}
          aria-label={label}
          className="relative inline-flex items-center justify-center gap-3 min-w-[220px] sm:min-w-[260px] md:min-w-[320px] px-7 sm:px-9 py-4 sm:py-5 rounded-full border-2 bg-[#09101a]/85 backdrop-blur-md font-mono font-bold text-sm md:text-base tracking-[0.22em] uppercase select-none cursor-pointer disabled:cursor-not-allowed disabled:opacity-70 focus:outline-none focus:ring-2 focus:ring-[#34d399] focus:ring-offset-4 focus:ring-offset-[#070b12]"
          style={{
            borderColor: meta.color,
            color: '#f8fafc',
            transform: isReduced ? 'none' : `scale(${scale})`,
            boxShadow: hovered
              ? `0 0 36px ${meta.color}66, inset 0 0 18px ${meta.color}28`
              : `0 0 20px ${meta.color}33`,
            transition: isReduced ? 'none' : 'transform 0.2s cubic-bezier(0.23, 1, 0.32, 1), box-shadow 0.25s ease',
          }}
        >
          <span className="relative z-10 flex items-center gap-3" style={{ color: meta.color }}>
            {isLoading ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : isError ? (
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            ) : (
              <Sparkles className="w-4 h-4" aria-hidden="true" />
            )}
            <span style={{ color: '#f8fafc' }}>
              {label}
            </span>
          </span>
        </button>

        <p className="text-[11px] font-mono uppercase tracking-[0.26em] text-[#94a3b8]">
          No login required · Verified handles synced automatically
        </p>
      </div>
    </section>
  );
}
