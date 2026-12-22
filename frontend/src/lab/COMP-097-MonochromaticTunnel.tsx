import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import * as THREE from "three";
import { useReducedMotion } from "../motion/useReducedMotion";

export interface TunnelCheckpoint {
  code: string;
  title: string;
  scroll: number;
  note: string;
}

type COMP_097_MonochromaticTunnelProps = {
  tunnelLength?: number;
  tunnelRadius?: number;
  segmentCount?: number;
  rotationSpeed?: number;
  displacementStrength?: number;
  grainOpacity?: number;
  accentColor?: string;
  baseColor?: string;
  className?: string;
  style?: React.CSSProperties;
  eyebrow?: string;
  title?: string;
  subtitle?: string;
  checkpoints?: TunnelCheckpoint[];
  statsSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
};

const DEFAULT_ACCENT = "#10b981";
const DEFAULT_BASE = "#040a08";

type WarpMode = "drift" | "warp" | "surge";

const WARP_SPEEDS: Record<WarpMode, number> = {
  drift: 0.75,
  warp: 1.5,
  surge: 2.6,
};

const DEFAULT_CHECKPOINTS: TunnelCheckpoint[] = [
  { code: "01", title: "Max Rating Gain", scroll: 0, note: "Top weekly rating climbers on this platform." },
  { code: "02", title: "First Contest Debuts", scroll: 0.5, note: "Users playing their very first rated contest here." },
  { code: "03", title: "Most Problems Solved", scroll: 1, note: "Solved count availability and leaders." },
];

function getScrollHost(outerEl: HTMLElement): HTMLElement | null {
  const modalStage = outerEl.closest<HTMLElement>('[data-showcase-scroll-stage="true"]');
  if (modalStage) return modalStage;
  let cur = outerEl.parentElement;
  while (cur && cur !== document.body && cur !== document.documentElement) {
    const oy = window.getComputedStyle(cur).overflowY;
    if ((oy === "auto" || oy === "scroll" || oy === "overlay") && cur.scrollHeight > cur.clientHeight + 2) {
      return cur;
    }
    cur = cur.parentElement;
  }
  return null;
}

function measureScrollProgress(outerEl: HTMLElement): {
  progress: number | null;
  host: HTMLElement | null;
  scrollable: boolean;
} {
  const host = getScrollHost(outerEl);
  if (host && host.scrollHeight > host.clientHeight + 2) {
    const hostRect = host.getBoundingClientRect();
    const outerRect = outerEl.getBoundingClientRect();
    const travel = Math.max(1, outerEl.offsetHeight - host.clientHeight);
    return {
      progress: Math.min(1, Math.max(0, (hostRect.top - outerRect.top) / travel)),
      host,
      scrollable: true,
    };
  }

  const outerRect = outerEl.getBoundingClientRect();
  const travel = Math.max(1, outerEl.offsetHeight - window.innerHeight);
  return {
    progress: Math.min(1, Math.max(0, -outerRect.top / travel)),
    host: null,
    scrollable: document.documentElement.scrollHeight > window.innerHeight + 2,
  };
}

export function COMP_097_MonochromaticTunnel(props: COMP_097_MonochromaticTunnelProps = {}) {
  const {
    tunnelLength = 46,
    tunnelRadius = 5.4,
    segmentCount = 64,
    rotationSpeed = 0.28,
    displacementStrength = 0.44,
    grainOpacity = 0.035,
    accentColor = DEFAULT_ACCENT,
    baseColor = DEFAULT_BASE,
    className = "",
    style,
    eyebrow = "Platform 05 of 05 · HackerRank",
    title = "HackerRank",
    subtitle = "Algorithms and Math Elo contest gains and first-contest debuts.",
    checkpoints = DEFAULT_CHECKPOINTS,
    statsSlot,
    overlaySlot,
  } = props;

  const uid = useId().replace(/:/g, "");
  const outerRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const progressBarRef = useRef<HTMLDivElement>(null);
  const rafRef = useRef<number>(0);
  const timeRef = useRef(0);
  const reducedRef = useRef(false);
  const warpModeRef = useRef<WarpMode>("warp");
  const warpProgressRef = useRef(0);
  const pointerRef = useRef({ x: 0, y: 0 });
  const propsRef = useRef({
    rotationSpeed,
    displacementStrength,
    grainOpacity,
    accentColor,
    baseColor,
  });

  const reducedMotion = useReducedMotion();
  const checkpointsRef = useRef(checkpoints);
  checkpointsRef.current = checkpoints;
  const kickFrameRef = useRef<() => void>(() => {});
  const [warpMode, setWarpMode] = useState<WarpMode>("warp");
  const [warpPct, setWarpPct] = useState(0);
  const [chapterIdx, setChapterIdx] = useState(0);

  useEffect(() => {
    reducedRef.current = reducedMotion;
    kickFrameRef.current();
  }, [reducedMotion]);
  useEffect(() => {
    warpModeRef.current = warpMode;
    kickFrameRef.current();
  }, [warpMode]);
  useEffect(() => {
    propsRef.current = { rotationSpeed, displacementStrength, grainOpacity, accentColor, baseColor };
    kickFrameRef.current();
  }, [rotationSpeed, displacementStrength, grainOpacity, accentColor, baseColor]);

  const updateWarp = useCallback((next: number) => {
    const clamped = Math.min(1, Math.max(0, next));
    warpProgressRef.current = clamped;
    if (progressBarRef.current) {
      progressBarRef.current.style.transform = `scaleX(${clamped})`;
    }
    const pct = Math.round(clamped * 100);
    setWarpPct((prev) => (prev === pct ? prev : pct));
    const list = checkpointsRef.current;
    let nextChapter = 0;
    let bestDist = Infinity;
    for (let i = 0; i < list.length; i++) {
      const d = Math.abs(clamped - list[i].scroll);
      if (d <= bestDist) {
        bestDist = d;
        nextChapter = i;
      }
    }
    setChapterIdx((prev) => (prev === nextChapter ? prev : nextChapter));
    kickFrameRef.current();
  }, []);

  const scrollToWarp = useCallback(
    (next: number, smooth = true) => {
      const clamped = Math.min(1, Math.max(0, next));
      const outerEl = outerRef.current;
      if (!outerEl) {
        updateWarp(clamped);
        return;
      }
      const info = measureScrollProgress(outerEl);
      if (!info.scrollable) {
        updateWarp(clamped);
        return;
      }
      const behavior: ScrollBehavior = smooth && !reducedRef.current ? "smooth" : "auto";
      if (info.host) {
        const host = info.host;
        const targetTop =
          host.scrollTop +
          (outerEl.getBoundingClientRect().top - host.getBoundingClientRect().top) +
          clamped * Math.max(0, outerEl.offsetHeight - host.clientHeight);
        host.scrollTo({ top: targetTop, behavior });
      } else {
        const targetTop =
          window.scrollY +
          outerEl.getBoundingClientRect().top +
          clamped * Math.max(0, outerEl.offsetHeight - window.innerHeight);
        window.scrollTo({ top: targetTop, behavior });
      }
      if (behavior === "auto") updateWarp(clamped);
    },
    [updateWarp],
  );

  useEffect(() => {
    const outerEl = outerRef.current;
    if (!outerEl) return undefined;

    const syncFromScroll = () => {
      const info = measureScrollProgress(outerEl);
      if (info.progress !== null) updateWarp(info.progress);
    };

    const host = getScrollHost(outerEl);
    syncFromScroll();
    host?.addEventListener("scroll", syncFromScroll, { passive: true });
    window.addEventListener("scroll", syncFromScroll, { passive: true });
    window.addEventListener("resize", syncFromScroll, { passive: true });
    return () => {
      host?.removeEventListener("scroll", syncFromScroll);
      window.removeEventListener("scroll", syncFromScroll);
      window.removeEventListener("resize", syncFromScroll);
    };
  }, [updateWarp]);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;

    let disposed = false;
    let smoothWarp = warpProgressRef.current;
    const w0 = Math.max(320, stage.clientWidth);
    const h0 = Math.max(480, stage.clientHeight);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(62, w0 / h0, 0.1, 120);
    camera.position.set(0, 0, tunnelLength * 0.38);
    camera.lookAt(0, 0, -tunnelLength * 0.5);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      return undefined;
    }

    renderer.setSize(w0, h0, false);
    renderer.setPixelRatio(1);
    renderer.domElement.className = "absolute inset-0 w-full h-full block z-0";
    renderer.domElement.setAttribute("aria-hidden", "true");
    stage.appendChild(renderer.domElement);

    const tunnelGeo = new THREE.CylinderGeometry(tunnelRadius, tunnelRadius, tunnelLength, segmentCount, 48, true);
    tunnelGeo.rotateX(Math.PI / 2);

    const tunnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uDisplacement: { value: propsRef.current.displacementStrength },
        uAccentColor: { value: new THREE.Color(propsRef.current.accentColor) },
        uBaseColor: { value: new THREE.Color(propsRef.current.baseColor) },
        uGrainOpacity: { value: propsRef.current.grainOpacity },
        uTunnelLen: { value: tunnelLength },
      },
      vertexShader: `
        uniform float uTime;
        uniform float uDisplacement;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalDir;
        varying float vNoise;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
        }

        void main() {
          vUv = uv;
          vec3 pos = position;
          float angle = atan(pos.y, pos.x);
          float n = valueNoise(vec2(angle * 2.2, pos.z * 0.18 - uTime * 1.1));
          float ridge = sin(pos.z * 0.75 - uTime * 2.6 + angle * 3.0) * 0.5 + 0.5;
          float disp = (n * 0.7 + ridge * 0.3 - 0.5) * uDisplacement * 1.4;
          vec2 radial = normalize(pos.xy + vec2(0.0001));
          pos.xy += radial * disp;
          vNoise = n * 0.65 + ridge * 0.35;
          vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
          vWorldPos = mvPos.xyz;
          vNormalDir = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uAccentColor;
        uniform vec3 uBaseColor;
        uniform float uTime;
        uniform float uGrainOpacity;
        uniform float uTunnelLen;
        varying vec2 vUv;
        varying vec3 vWorldPos;
        varying vec3 vNormalDir;
        varying float vNoise;

        float hash21(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
        }

        void main() {
          vec3 N = normalize(vNormalDir);
          vec3 V = normalize(-vWorldPos);
          float rim = pow(clamp(1.0 - abs(dot(N, V)), 0.0, 1.0), 2.1);
          float ribs = smoothstep(0.92, 0.99, sin(vUv.y * 125.0 - uTime * 4.5));
          float meridians = smoothstep(0.94, 0.995, cos(vUv.x * 62.8318));
          float lattice = max(ribs * 0.7, meridians * 0.45);
          vec3 body = mix(uBaseColor, uAccentColor * 0.58, vNoise * 0.7 + rim * 0.45);
          body += uAccentColor * lattice * 0.85;
          body += vec3(0.88, 1.0, 0.95) * ribs * rim * 0.42;
          float dist = length(vWorldPos);
          float fog = 1.0 - smoothstep(6.0, max(7.0, uTunnelLen * 0.88), dist);
          vec3 color = mix(uBaseColor, body, fog);
          float g = (hash21(gl_FragCoord.xy * 0.5 + fract(uTime) * 37.0) - 0.5) * uGrainOpacity;
          color += vec3(g);
          gl_FragColor = vec4(color, 1.0);
        }
      `,
      side: THREE.BackSide,
    });

    const tunnel = new THREE.Mesh(tunnelGeo, tunnelMat);
    scene.add(tunnel);

    const ringCount = 14;
    const ringGeo = new THREE.TorusGeometry(tunnelRadius * 0.84, 0.035, 10, 56);
    const ringMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(propsRef.current.accentColor),
      transparent: true,
      opacity: 0.48,
    });
    const rings: THREE.Mesh[] = [];
    for (let i = 0; i < ringCount; i++) {
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.z = -tunnelLength * 0.5 + (i / ringCount) * tunnelLength;
      rings.push(ring);
      scene.add(ring);
    }

    const onResize = () => {
      if (disposed) return;
      const w = Math.max(320, stage.clientWidth);
      const h = Math.max(480, stage.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(onResize) : null;
    ro?.observe(stage);
    window.addEventListener("resize", onResize);

    const accentObj = new THREE.Color();
    const baseObj = new THREE.Color();
    let lastTs = performance.now();

    const animate = () => {
      rafRef.current = 0;
      if (disposed || renderer.getContext().isContextLost()) return;
      if (!reducedRef.current) {
        rafRef.current = requestAnimationFrame(animate);
      }

      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTs) * 0.001);
      lastTs = now;

      const {
        rotationSpeed: rSpeed,
        displacementStrength: disp,
        grainOpacity: grain,
        accentColor: acc,
        baseColor: base,
      } = propsRef.current;

      smoothWarp = reducedRef.current
        ? warpProgressRef.current
        : smoothWarp + (warpProgressRef.current - smoothWarp) * 0.14;

      const modeSpeed = WARP_SPEEDS[warpModeRef.current];
      const depthBoost = 0.7 + smoothWarp * 1.45;
      if (!reducedRef.current) {
        timeRef.current += dt * modeSpeed * depthBoost;
      }

      const travelTime = timeRef.current + smoothWarp * 5.2;
      accentObj.set(acc);
      baseObj.set(base);
      tunnelMat.uniforms.uTime.value = travelTime;
      tunnelMat.uniforms.uDisplacement.value = disp * (0.58 + smoothWarp * 1.15);
      tunnelMat.uniforms.uGrainOpacity.value = grain;
      (tunnelMat.uniforms.uAccentColor.value as THREE.Color).lerp(accentObj, 0.1);
      (tunnelMat.uniforms.uBaseColor.value as THREE.Color).lerp(baseObj, 0.1);
      ringMat.color.lerp(accentObj, 0.1);

      tunnel.rotation.z = timeRef.current * rSpeed + smoothWarp * Math.PI * 0.85;
      for (let i = 0; i < rings.length; i++) {
        const ring = rings[i];
        const offset = ((i / ringCount) + timeRef.current * 0.07 + smoothWarp * 0.9) % 1;
        ring.position.z = -tunnelLength * 0.5 + offset * tunnelLength;
        ring.rotation.z = travelTime * (i % 2 === 0 ? 0.35 : -0.25);
        const s = 0.88 + Math.sin(offset * Math.PI) * 0.12;
        ring.scale.set(s, s, 1);
      }

      const targetFov = 62 + smoothWarp * 16;
      if (Math.abs(camera.fov - targetFov) > 0.05) {
        camera.fov = targetFov;
        camera.updateProjectionMatrix();
      }
      camera.position.x += (pointerRef.current.x * 1.05 - camera.position.x) * 0.07;
      camera.position.y += (pointerRef.current.y * 0.78 - camera.position.y) * 0.07;
      camera.position.z = tunnelLength * 0.38 - smoothWarp * (tunnelLength * 0.36);
      camera.lookAt(pointerRef.current.x * 0.35, pointerRef.current.y * 0.25, -tunnelLength * 0.5);

      renderer.render(scene, camera);
    };
    kickFrameRef.current = () => {
      if (disposed || rafRef.current) return;
      rafRef.current = requestAnimationFrame(animate);
    };
    animate();

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      window.removeEventListener("resize", onResize);
      if (stage.contains(renderer.domElement)) {
        stage.removeChild(renderer.domElement);
      }
      tunnelGeo.dispose();
      tunnelMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    };
  }, [tunnelLength, tunnelRadius, segmentCount]);

  const handlePointerMove = useCallback((e: React.PointerEvent<HTMLElement>) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return;
    pointerRef.current = {
      x: ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1,
      y: -(((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 - 1),
    };
  }, []);

  const activeCheckpoint = checkpoints[chapterIdx] ?? checkpoints[0];

  return (
    <section
      ref={outerRef}
      onPointerMove={handlePointerMove}
      className={`relative w-full lg:min-h-[340vh] overflow-x-clip text-[#f4f4f0] ${className}`.trim()}
      style={{ backgroundColor: baseColor, ...style }}
      data-preview-ready="true"
      role="region"
      aria-label={`${title} Weekly Leaders`}
    >
      {/* Full-screen sticky tunnel stage */}
      <div
        ref={stageRef}
        className="relative min-h-screen lg:sticky lg:top-0 z-0 lg:h-screen lg:min-h-[600px] w-full overflow-x-clip lg:overflow-hidden flex flex-col justify-between gap-4 p-4 sm:p-8 lg:p-10"
      >
        {/* Top Masthead + Speed modes */}
        <header className="relative z-20 flex flex-wrap items-start justify-between gap-4 pointer-events-none">
          <div className="bg-[#040a08]/85 backdrop-blur-sm border-l-2 px-4 py-2.5 max-w-xl" style={{ borderLeftColor: accentColor }}>
            <div className="font-mono text-[11px] font-bold uppercase tracking-[0.22em]" style={{ color: accentColor }}>
              {eyebrow}
            </div>
            <h2 className="mt-1 text-[clamp(2rem,4.5vw,3.4rem)] font-black uppercase tracking-tight leading-none text-white">
              {title}
            </h2>
            <p className="mt-1.5 text-xs sm:text-sm text-[#e2f5ec]/90">{subtitle}</p>
          </div>

          <div className="flex flex-col sm:items-end gap-2 pointer-events-auto">
            {statsSlot}
            <div className="flex items-center gap-1 bg-[#040a08]/85 border border-white/15 p-1 backdrop-blur-sm">
              {(["drift", "warp", "surge"] as WarpMode[]).map((mode) => {
                const active = warpMode === mode;
                return (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setWarpMode(mode)}
                    aria-pressed={active}
                    className="px-3 py-1 font-mono text-[11px] uppercase tracking-wider transition-colors cursor-pointer"
                    style={{
                      backgroundColor: active ? accentColor : "transparent",
                      color: active ? "#04120c" : "#d1fae5",
                      fontWeight: active ? 800 : 600,
                    }}
                  >
                    {mode}
                  </button>
                );
              })}
            </div>
          </div>
        </header>

        {/* Main 3-column leaderboard slot floating over live tunnel */}
        {overlaySlot && (
          <div className="relative z-20 w-full max-w-7xl mx-auto my-auto py-3 pointer-events-auto">
            {overlaySlot}
          </div>
        )}

        {/* Bottom progress scrubber */}
        <footer className="relative z-20 pointer-events-auto border border-white/15 bg-[#040a08]/85 backdrop-blur-sm px-4 py-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {checkpoints.map((cp, idx) => (
                <button
                  key={cp.code}
                  type="button"
                  onClick={() => scrollToWarp(cp.scroll, true)}
                  aria-pressed={chapterIdx === idx}
                  className="px-2.5 py-0.5 border font-mono text-[11px] uppercase transition-colors cursor-pointer"
                  style={{
                    borderColor: chapterIdx === idx ? accentColor : "rgba(255,255,255,0.2)",
                    backgroundColor: chapterIdx === idx ? accentColor : "transparent",
                    color: chapterIdx === idx ? "#04120c" : "#e2f5ec",
                    fontWeight: chapterIdx === idx ? 800 : 600,
                  }}
                >
                  {cp.code} · {cp.title}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-3">
              <span className="hidden md:inline font-mono text-[11px] text-[#a7f3d0]">{activeCheckpoint.note}</span>
              <label htmlFor={`warp-${uid}`} className="font-mono text-[11px] uppercase tracking-wider text-white tabular-nums">
                {warpPct}%
              </label>
              <input
                id={`warp-${uid}`}
                type="range"
                min={0}
                max={100}
                value={warpPct}
                onChange={(e) => scrollToWarp(Number(e.target.value) / 100, false)}
                className="w-24 cursor-pointer"
                style={{ accentColor }}
              />
            </div>
          </div>
          <div className="h-1 w-full bg-white/12 overflow-hidden" aria-hidden="true">
            <div
              ref={progressBarRef}
              className="h-full w-full origin-left"
              style={{ backgroundColor: accentColor, transform: `scaleX(${warpPct / 100})` }}
            />
          </div>
        </footer>
      </div>
    </section>
  );
}

export default COMP_097_MonochromaticTunnel;
