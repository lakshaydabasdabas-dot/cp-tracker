import React, { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';

/**
 * COMP-037 MonoDisplace — Monochromatic visual systems
 *
 * Art-directed world: Obsidian Indigo monochromatic (#06070A / #141830 / #6366F1 / #A5B4FC).
 *
 * High-contrast kinetic typography painted to an offscreen Canvas 2D surface in
 * logical viewport coordinates, uploaded as a CanvasTexture, and draped over a
 * high-segment displaced WebGL mesh with Fresnel rim glow, scanline texture,
 * and chromatic aberration. Transparent alpha falloff eliminates box seams.
 *
 * Accessibility: full keyboard operability (Escape resets, Tab focuses), ARIA
 * labels, reduced-motion gating via prefers-reduced-motion.
 */

type MonoDisplaceProps = {
  className?: string;
  lines?: string[];
  winnerName?: string;
  onOpenWinner?: () => void;
  runners?: Array<{ name: string; label: string; onClick: () => void }>;
};

function paintMonoTypography(
  canvas: HTMLCanvasElement,
  ctx: CanvasRenderingContext2D,
  cw: number,
  ch: number,
  dpr: number,
  lines: string[] = ['WEEKLY', 'LEADERBOARD'],
) {
  canvas.width = Math.max(1, Math.ceil(cw * dpr));
  canvas.height = Math.max(1, Math.ceil(ch * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, cw, ch);

  if (!lines.length) return;
  let fontSize = Math.round(Math.min(cw * 0.16, ch * 0.18, 156));
  const setFont = (size: number) => {
    ctx.font = `900 ${size}px ui-sans-serif, system-ui, -apple-system, sans-serif`;
  };
  setFont(fontSize);

  const tracking = Math.max(4, cw * 0.016);
  const maxAllowedW = cw * 0.82;
  const widestLine = Math.max(
    ...lines.map((line) => {
      const chars = line.split('');
      const glyphSum = chars.reduce((acc, c) => acc + ctx.measureText(c).width, 0);
      return glyphSum + tracking * Math.max(0, chars.length - 1);
    }),
  );
  if (widestLine > maxAllowedW && widestLine > 0) {
    fontSize = Math.max(28, Math.floor(fontSize * (maxAllowedW / widestLine)));
    setFont(fontSize);
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';

  const lineStep = fontSize * 1.08;
  const centerY = ch * 0.49;

  lines.forEach((line, rowIdx) => {
    const chars = line.split('');
    const totalW =
      chars.reduce((acc, c) => acc + ctx.measureText(c).width, 0) +
      tracking * Math.max(0, chars.length - 1);
    let cursorX = cw / 2 - totalW / 2;
    const y = centerY + (rowIdx - (lines.length - 1) / 2) * lineStep;

    chars.forEach((ch) => {
      const w = ctx.measureText(ch).width;
      ctx.fillText(ch, cursorX + w / 2, y);
      cursorX += w + tracking;
    });
  });
}

// <----INSERT YOUR TYPOGRAPHY / COPY----->
export function COMP_037_MonoDisplace({
  className = '',
  lines = ['WEEKLY', 'LEADERBOARD'],
  winnerName,
  onOpenWinner,
  runners,
}: MonoDisplaceProps = {}) {
  const linesRef = useRef(lines);
  linesRef.current = lines;
  const linesKey = lines.join('\n');
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const offscreenRef = useRef<HTMLCanvasElement | null>(null);
  const octxRef = useRef<CanvasRenderingContext2D | null>(null);
  const textTextureRef = useRef<THREE.CanvasTexture | null>(null);
  const dimsRef = useRef({ cw: 1280, ch: 720 });

  const pointerRef = useRef({ x: 0.5, y: 0.5 });
  const targetRef = useRef({ x: 0.5, y: 0.5 });
  const pulseImpulseRef = useRef(0);

  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const renderOnceRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    const offscreen = offscreenRef.current;
    const octx = octxRef.current;
    const textTexture = textTextureRef.current;
    if (!offscreen || !octx || !textTexture) return;
    paintMonoTypography(offscreen, octx, dimsRef.current.cw, dimsRef.current.ch, 1, linesRef.current);
    textTexture.needsUpdate = true;
    renderOnceRef.current?.();
  }, [linesKey]);

  useEffect(() => {
    const mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    setReducedMotion(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return undefined;

    let disposed = false;
    let rafId = 0;

    const cw = Math.max(300, container.clientWidth || window.innerWidth);
    const ch = Math.max(400, container.clientHeight || window.innerHeight);
    const dpr = 1;

    const offscreen = document.createElement('canvas');
    const octx = offscreen.getContext('2d', { alpha: true });
    if (!octx) return undefined;
    dimsRef.current = { cw, ch };
    paintMonoTypography(offscreen, octx, cw, ch, dpr, linesRef.current);

    const grainCanvas = document.createElement('canvas');
    grainCanvas.width = 256;
    grainCanvas.height = 256;
    // <----INSERT YOUR SHADER / VISUAL EFFECT----->
    const gctx = grainCanvas.getContext('2d');
    if (gctx) {
      const img = gctx.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 255;
      }
      gctx.putImageData(img, 0, 0);
    }

    // <----3D-DESIGN OF YOUR CHOICE----->
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, cw / ch, 0.1, 50);
    camera.position.set(0, 0, 3.4);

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
    renderer.setSize(cw, ch, false);
    renderer.setPixelRatio(dpr);
    renderer.setClearColor(0x000000, 0);

    const textTexture = new THREE.CanvasTexture(offscreen);
    textTexture.needsUpdate = true;
    offscreenRef.current = offscreen;
    octxRef.current = octx;
    textTextureRef.current = textTexture;
    const grainTexture = new THREE.CanvasTexture(grainCanvas);
    grainTexture.wrapS = THREE.RepeatWrapping;
    grainTexture.wrapT = THREE.RepeatWrapping;
    grainTexture.needsUpdate = true;

    const getFrustumSize = (w: number, h: number) => {
      const vFov = (42 * Math.PI) / 180;
      const planeH = 2 * Math.tan(vFov / 2) * 3.4;
      return { planeW: planeH * (w / Math.max(1, h)), planeH };
    };

    const { planeW, planeH } = getFrustumSize(cw, ch);
    // <----3D-DESIGN OF YOUR CHOICE----->
    let geometry = new THREE.PlaneGeometry(planeW, planeH, 160, 110);

    // <----3D-DESIGN OF YOUR CHOICE----->
    const material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPointer: { value: new THREE.Vector2(0.5, 0.5) },
        uDisplace: { value: reducedMotionRef.current ? 0.0 : 0.42 },
        uAberr: { value: 1.25 },
        uZDepth: { value: 1.75 },
        uText: { value: textTexture },
        uGrain: { value: grainTexture },
        uInk: { value: new THREE.Color('#a5b4fc') },
        uAccent: { value: new THREE.Color('#6366f1') },
        uDeep: { value: new THREE.Color('#1e2246') },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        uniform float uTime;
        uniform vec2 uPointer;
        uniform float uDisplace;
        uniform float uZDepth;
        uniform sampler2D uText;

        void main() {
          vUv = uv;
          vec3 pos = position;
          float mask = texture2D(uText, uv).a;
          float wave = sin(uv.y * 5.0 + uTime * 2.1) * 0.22 + cos(uv.x * 4.5 - uTime * 1.5) * 0.14;
          float ripple = exp(-distance(uv, uPointer) * 7.5) * 0.78;
          float vertWave = (uPointer.y - 0.5) * 0.42 + sin(uTime * 1.35 + uv.x * 3.2) * 0.14;
          float lift = mask * ((wave + ripple) * uDisplace + vertWave) * uZDepth;
          pos.z += lift;
          vNormal = normalize(vec3(
            -sin(uv.x * 4.5 - uTime * 1.5) * 0.34 * mask * uZDepth,
            -cos(uv.y * 5.0 + uTime * 2.1) * 0.34 * mask * uZDepth,
            1.0
          ));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
        }
      `,
      fragmentShader: `
        varying vec2 vUv;
        varying vec3 vNormal;
        uniform float uTime;
        uniform vec2 uPointer;
        uniform float uDisplace;
        uniform float uAberr;
        uniform sampler2D uText;
        uniform sampler2D uGrain;
        uniform vec3 uInk;
        uniform vec3 uAccent;
        uniform vec3 uDeep;

        void main() {
          float mask = texture2D(uText, vUv).a;
          float dPtr = exp(-distance(vUv, uPointer) * 3.6);
          float pulse = 0.75 + 0.25 * sin(uTime * 2.0 + vUv.y * 5.0);
          vec2 dir = normalize((vUv - uPointer) + vec2(0.85, 0.28));
          vec2 aberr = dir * (0.011 + dPtr * 0.019 + uDisplace * 0.008) * pulse * uAberr;
          float maskR = texture2D(uText, clamp(vUv + aberr, 0.002, 0.998)).a;
          float maskG = texture2D(uText, clamp(vUv + aberr * 0.18, 0.002, 0.998)).a;
          float maskB = texture2D(uText, clamp(vUv - aberr, 0.002, 0.998)).a;
          float halo = max(max(maskR, maskG), maskB) - mask;

          vec4 grainSample = texture2D(uGrain, vUv * 3.0 + uTime * 0.08);
          float grain = (grainSample.r - 0.5) * 0.14;
          float scan = sin(vUv.y * 180.0 + uTime * 2.0) * 0.045;
          float fresnel = pow(max(0.0001, 1.0 - max(0.05, dot(normalize(vNormal), vec3(0.0, 0.0, 1.0)))), 2.4);

          vec3 bodyCol = mix(uDeep, uInk, 0.55 + 0.35 * sin(vUv.y * 3.14159));
          bodyCol = mix(bodyCol, uAccent, fresnel * 0.72);
          bodyCol += vec3(maskR - mask, 0.0, maskB - mask) * (0.65 + uAberr * 0.18);
          bodyCol += grain - scan;

          vec3 prismCol = vec3(maskR * 1.08, maskG * 0.45, maskB * 1.18);
          vec3 edgeTint = mix(uAccent * 1.15, prismCol, clamp(0.78 + uAberr * 0.05, 0.0, 1.0));
          vec3 finalCol = mix(edgeTint, bodyCol, mask);

          float alpha = clamp(mask * 0.98 + clamp(halo, 0.0, 1.0) * 0.88, 0.0, 1.0);
          if (alpha < 0.01) discard;
          gl_FragColor = vec4(finalCol, alpha);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    // <----3D-DESIGN OF YOUR CHOICE----->
    const mesh = new THREE.Mesh(geometry, material);
    scene.add(mesh);

    const onResize = () => {
      if (disposed) return;
      const w = Math.max(300, container.clientWidth);
      const h = Math.max(400, container.clientHeight);
      const curDpr = 1;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      renderer.setPixelRatio(curDpr);

      dimsRef.current = { cw: w, ch: h };
      paintMonoTypography(offscreen, octx, w, h, curDpr, linesRef.current);
      textTexture.needsUpdate = true;

      const nextSize = getFrustumSize(w, h);
      // <----3D-DESIGN OF YOUR CHOICE----->
      const nextGeo = new THREE.PlaneGeometry(nextSize.planeW, nextSize.planeH, 160, 110);
      mesh.geometry = nextGeo;
      geometry.dispose();
      geometry = nextGeo;
    };

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    ro?.observe(container);
    window.addEventListener('resize', onResize);

    let time = 0.6;
    const renderFrame = () => {
      if (disposed || renderer.getContext().isContextLost()) return;
      material.uniforms.uTime.value = time;
      material.uniforms.uPointer.value.set(pointerRef.current.x, pointerRef.current.y);
      material.uniforms.uDisplace.value = reducedMotionRef.current
        ? 0.0
        : 0.45 + pulseImpulseRef.current;
      material.uniforms.uAberr.value = 1.25;
      const zScale = 1.75;
      material.uniforms.uZDepth.value = reducedMotionRef.current ? 0.0 : zScale;
      const tilt = Math.min(1.6, zScale * 0.45);
      mesh.rotation.x = (pointerRef.current.y - 0.5) * -0.34 * tilt + Math.sin(time * 0.9) * 0.31 * tilt;
      mesh.rotation.y = (pointerRef.current.x - 0.5) * 0.28 * tilt;
      camera.position.y = (pointerRef.current.y - 0.5) * -0.45 * tilt;
      camera.lookAt(0, 0, 0);
      renderer.render(scene, camera);
    };

    renderOnceRef.current = renderFrame;

    if (reducedMotionRef.current) {
      renderFrame();
    } else {
      const animate = () => {
        if (disposed || renderer.getContext().isContextLost()) return;
        time += 0.016;
        pointerRef.current.x += (targetRef.current.x - pointerRef.current.x) * 0.1;
        pointerRef.current.y += (targetRef.current.y - pointerRef.current.y) * 0.1;
        pulseImpulseRef.current *= 0.94;
        renderFrame();
        rafId = requestAnimationFrame(animate);
      };
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      renderOnceRef.current = null;
      offscreenRef.current = null;
      octxRef.current = null;
      textTextureRef.current = null;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      window.removeEventListener('resize', onResize);
      scene.remove(mesh);
      geometry.dispose();
      material.dispose();
      textTexture.dispose();
      grainTexture.dispose();
      renderer.dispose();
    };
  }, [reducedMotion]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    targetRef.current.x = (e.clientX - rect.left) / Math.max(1, rect.width);
    targetRef.current.y = 1 - (e.clientY - rect.top) / Math.max(1, rect.height);
  }, []);

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      targetRef.current = { x: 0.5, y: 0.5 };
      pulseImpulseRef.current = 0;
    }
  }, []);

  return (
    <div
      ref={containerRef}
      className={`composer comp-037 relative min-h-screen w-full overflow-hidden bg-[#06070a] text-[#a5b4fc] flex flex-col justify-between ${className}`}
      onPointerMove={handlePointerMove}
      onKeyDown={handleKeyDown}
      tabIndex={0}
      role="region"
      aria-label="Top weekly climber"
      aria-roledescription="visual system"
      data-reduced-motion={reducedMotion ? 'true' : 'false'}
      data-preview-ready="true"
    >
      <canvas
        ref={canvasRef}
        className="absolute inset-0 z-0 w-full h-full block"
        aria-hidden="true"
      />

      <div className="relative z-10 mx-auto max-w-6xl w-full flex-1 flex flex-col justify-between px-6 py-8 md:px-10 md:py-12 pointer-events-none">
        <header className="pointer-events-auto flex flex-wrap items-center justify-between gap-4 border-b border-[#6366f1]/25 pb-5">
          <div>
            <span className="font-mono text-[11px] font-semibold tracking-[0.22em] text-[#a5b4fc] uppercase">
              Weekly Standings · Top 5 Rating Gainers
            </span>
            <h1 className="mt-1 text-2xl sm:text-3xl font-black tracking-tight text-[#e0e7ff]">
              Top <span className="text-[#818cf8]">5 Climbers</span>
            </h1>
            <p className="mt-1 text-xs text-[#e0e7ff]/90">
              Combined rating gain across all contests this week (including debuts). Click any user to open their profile.
            </p>
          </div>
          {onOpenWinner && winnerName && (
            <button
              type="button"
              onClick={onOpenWinner}
              className="px-5 py-2.5 rounded text-xs font-bold tracking-wider uppercase text-[#06070a] bg-[#a5b4fc] hover:bg-white transition-colors cursor-pointer"
            >
              Open Profile · {winnerName}
            </button>
          )}
        </header>

        {runners && runners.length > 0 && (
          <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2.5 pt-6 border-t border-[#6366f1]/20">
            {runners.map((r, idx) => (
              <button
                key={`${r.name}-${idx}`}
                type="button"
                onClick={r.onClick}
                className={`px-3.5 py-2 rounded-full border font-mono text-xs transition-colors cursor-pointer ${
                  idx === 0
                    ? 'border-[#a5b4fc] bg-[#6366f1]/30 text-white font-bold'
                    : 'border-[#6366f1]/35 bg-[#0e1124]/80 text-[#c7d2fe] hover:border-[#a5b4fc]'
                }`}
              >
                {idx + 1}. {r.label}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export default COMP_037_MonoDisplace;
