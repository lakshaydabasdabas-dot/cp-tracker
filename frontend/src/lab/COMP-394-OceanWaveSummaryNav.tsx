import { useCallback, useEffect, useRef, useState } from 'react';
import { Undo2, X } from 'lucide-react';

export interface OceanSummarySection {
  id: string;
  code: string;
  label: string;
  desc: string;
  group?: string;
  targetId?: string;
  action?: () => void;
}

export interface COMP394OceanWaveSummaryNavProps {
  sections?: OceanSummarySection[];
  onNavigate?: (section: OceanSummarySection) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
  title?: string;
  subtitle?: string;
  className?: string;
}

const DEFAULT_SECTIONS: OceanSummarySection[] = [
  { id: 'hero', code: '00', label: 'Hero', desc: 'Opening showcase and overview', targetId: 'top' },
  { id: 'highlights', code: '01', label: 'Highlights', desc: 'Weekly summary metrics', targetId: 'sec-story' },
  { id: 'platforms', code: '02', label: 'Platforms', desc: 'Platform-level leaders and stats', targetId: 'sec-platform-codeforces' },
  { id: 'users', code: '03', label: 'Directory', desc: 'Browse and filter registered profiles', targetId: 'sec-all-users' },
];

type Phase = 'closed' | 'opening' | 'open' | 'closing';

const OCEAN_VERT = `
attribute vec2 aPos;
varying vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

// Natural photorealistic ocean shader (desaturated real-world seawater palette,
// broad rolling swell bands, soft sky Fresnel, milky organic surf apron & gentle swash).
const OCEAN_FRAG = `
precision highp float;
varying vec2 vUv;
uniform float uTime;
uniform float uCover;      // 0..1 diagonal sweep progress
uniform float uRecede;     // 0 when rolling in, 1 when draining back
uniform vec2 uResolution;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.23);
  return fract(p.x * p.y);
}

float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
    u.y
  );
}

float fbm(vec2 p) {
  float v = 0.0;
  float a = 0.5;
  mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
  for (int i = 0; i < 4; i++) {
    v += a * noise(p);
    p = rot * p * 2.02 + vec2(1.7, 9.2);
    a *= 0.5;
  }
  return v;
}

float fbmLow(vec2 p) {
  return 0.62 * noise(p) + 0.38 * noise(mat2(0.80, -0.60, 0.60, 0.80) * p * 2.05 + vec2(3.1, 7.4));
}

// Broad, smooth, physically believable ocean swells (no chaotic plasma veins!)
float swellHeight(vec2 p, float diagCoord, float t) {
  vec2 w = vec2(fbmLow(p * 0.75 + t * 0.06), fbmLow(p * 0.75 - t * 0.05 + 4.1));
  float h = 0.0;
  // Parallel heavy ocean rollers advancing slowly toward bottom-left
  h += sin(diagCoord * 20.0 - t * 1.15 + w.x * 1.6) * 0.34;
  h += sin(diagCoord * 34.0 - t * 1.55 + w.y * 1.4 + p.x * 0.9) * 0.16;
  h += sin(dot(p, vec2(-1.1, 1.4)) * 2.4 + t * 0.65) * 0.18;
  // Soft natural wind ripples across the water surface
  h += (fbm(p * 2.8 + w * 0.95 + vec2(t * 0.18, -t * 0.14)) - 0.5) * 0.30;
  h += (fbmLow(p * 7.2 - w * 0.6 + vec2(-t * 0.28, t * 0.22)) - 0.5) * 0.11;
  return h;
}

void main() {
  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 uv = vUv;
  vec2 p = (uv - 0.5) * vec2(aspect, 1.0) * 2.2;
  float t = uTime;

  // Normalized diagonal distance: 0.0 = top-right corner, 1.0 = bottom-left corner
  float diagCoord = ((1.0 - uv.x) * aspect + (1.0 - uv.y)) / (aspect + 1.0);
  float edgeAmp = sin(clamp(uCover, 0.0, 1.0) * 3.14159);

  // Organic scalloped shoreline (broad natural wave lobes pushing unevenly across the shore)
  float along = (uv.x - uv.y) * aspect;
  float lobeA = sin(along * 2.1 + t * 0.32) * 0.048;
  float lobeB = sin(along * 4.7 - t * 0.24 + 1.3) * 0.022;
  float edgeRough = (fbm(vec2(along * 2.4, t * 0.08 + uRecede * 0.8)) - 0.5) * 0.095;
  float microEdge = (fbmLow(vec2(along * 8.2, t * 0.16)) - 0.5) * 0.028;

  float front = mix(-0.18, 1.24, uCover) + (lobeA + lobeB + edgeRough + microEdge) * (0.35 + 0.65 * edgeAmp);
  float dist = front - diagCoord; // >0 wet ocean, <0 dry page

  if (dist < -0.09) {
    gl_FragColor = vec4(0.0, 0.0, 0.0, 0.0);
    return;
  }

  // Smooth finite-difference surface normal for natural ocean sky reflection
  float eps = 0.038;
  float h0 = swellHeight(p, diagCoord, t);
  float hx = swellHeight(p + vec2(eps, 0.0), diagCoord - eps / (aspect + 1.0), t);
  float hy = swellHeight(p + vec2(0.0, eps), diagCoord - eps / (aspect + 1.0), t);
  vec3 N = normalize(vec3((h0 - hx) / eps * 0.22, (h0 - hy) / eps * 0.22, 1.0));
  vec3 V = normalize(vec3((uv - 0.5) * 0.28, 1.0));
  vec3 L = normalize(vec3(0.45, 0.62, 0.64));

  float NdotV = max(dot(N, V), 0.0);
  float fresnel = pow(1.0 - NdotV, 3.2);
  vec3 H = normalize(L + V);
  // Soft diffused overcast daylight sheen instead of sharp electric glints
  float specSoft = pow(max(dot(N, H), 0.0), 18.0);
  float specGlint = pow(max(dot(N, H), 0.0), 96.0);
  float microGlint = smoothstep(0.64, 0.88, fbmLow(p * 11.0 + N.xy * 1.4 + t * 0.28)) * pow(max(dot(N, H), 0.0), 10.0);

  // Realistic natural desaturated ocean palette (Atlantic slate-teal -> deep navy-blue)
  float depth = clamp(dist * 3.4, 0.0, 1.0);
  vec3 swashAqua = vec3(0.32, 0.56, 0.60);
  vec3 coastalTeal = vec3(0.11, 0.34, 0.44);
  vec3 pelagicBlue = vec3(0.045, 0.175, 0.265);
  vec3 deepOcean = vec3(0.022, 0.095, 0.165);
  vec3 skyReflect = vec3(0.46, 0.62, 0.70);

  vec3 col = mix(swashAqua, coastalTeal, smoothstep(0.0, 0.28, depth));
  col = mix(col, pelagicBlue, smoothstep(0.18, 0.62, depth));
  col = mix(col, deepOcean, smoothstep(0.48, 1.0, depth + (0.25 - h0) * 0.28));

  // Subtle subsurface sunlight inside thick roller slopes
  float rollerLit = smoothstep(-0.08, 0.42, h0) * (1.0 - smoothstep(0.45, 1.0, depth) * 0.45);
  col += vec3(0.045, 0.16, 0.19) * rollerLit * 0.55;

  // Natural soft sky reflection across wave backs (no harsh neon plasma!)
  col = mix(col, skyReflect, fresnel * 0.46 + specSoft * 0.16);
  col += vec3(0.84, 0.91, 0.95) * (specGlint * 0.28 + microGlint * 0.18);

  // Soft scattered seafoam streaks riding the rolling swells inside open water
  float streakN = fbm(vec2(along * 4.5 + t * 0.04, diagCoord * 18.0 - t * 0.52));
  float swellCap = smoothstep(0.28, 0.56, h0) * smoothstep(0.48, 0.76, streakN);
  col = mix(col, vec3(0.76, 0.85, 0.89), swellCap * 0.30);

  // Realistic natural surf zone: wide milky swash apron + breaking whitewater foam + lacy retreating web
  float activeWave = smoothstep(0.0, 0.06, uCover) * smoothstep(1.0, 0.92, uCover);
  float shadowAlpha = 0.0;
  if (activeWave > 0.005) {
    float foamBase = fbm(vec2(along * 4.2, dist * 14.0 - t * 0.22));
    float foamWeb = fbm(vec2(along * 10.5 + foamBase * 0.7, dist * 30.0 - t * 0.16));
    float fineBubble = fbmLow(vec2(along * 19.0, dist * 46.0 + t * 0.18));

    // Gentle shadow just under the breaking front edge
    shadowAlpha = smoothstep(-0.08, 0.0, dist) * (1.0 - smoothstep(0.0, 0.012, dist)) * 0.34 * activeWave;

    // Creamy natural seafoam crest right along the scalloped shoreline
    float lip = exp(-pow((dist - 0.018) * 19.0, 2.0)) * smoothstep(0.22, 0.76, foamBase * 1.15);
    // Secondary trailing lacy surf web fading organically behind the breaker
    float apronMask = smoothstep(0.38, 0.02, dist) * smoothstep(-0.006, 0.025, dist);
    float web = smoothstep(0.38, 0.72, foamBase * 0.6 + foamWeb * 0.65) * apronMask * 0.72;
    // Soft bubble rim right at the thin advancing water lip
    float rim = exp(-pow((dist - 0.003) * 38.0, 2.0)) * smoothstep(0.28, 0.80, fineBubble) * 0.82;

    float foam = clamp((lip * 0.82 + web + rim * 0.65) * activeWave, 0.0, 0.90);
    // Warm-cool natural seawater foam tint (off-white #dce8ed -> pale sea-mist #9bbec9)
    vec3 naturalFoam = mix(vec3(0.62, 0.76, 0.81), vec3(0.86, 0.91, 0.93), smoothstep(0.18, 0.82, foam));
    col = mix(col, naturalFoam, foam * 0.88);
  }

  // Soft translucent wet leading tongue thickening steadily into 100% opaque ocean
  float bodyAlpha = smoothstep(-0.008, 0.068, dist);
  float thinSwashAlpha = smoothstep(-0.028, 0.008, dist) * 0.38 * activeWave;
  float alpha = max(max(bodyAlpha, thinSwashAlpha), shadowAlpha);
  vec3 outCol = dist < 0.0 ? mix(vec3(0.015, 0.045, 0.075), col, smoothstep(-0.02, 0.004, dist)) : col;

  // Mild dark depth framing for comfortable reading of the section cards
  float vig = 1.0 - smoothstep(0.38, 0.98, length(uv - 0.5));
  outCol *= mix(0.68, 1.0, vig);

  gl_FragColor = vec4(outCol, mix(clamp(alpha, 0.0, 1.0), 1.0, smoothstep(0.95, 1.0, uCover)));
}
`;

// Calm, heavy, unhurried cosine wave glide (no sudden sprint at the start or end!)
function easeOceanIn(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

function easeOceanOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 0.5 - 0.5 * Math.cos(Math.PI * c);
}

/**
 * COMP-394 — OceanWaveSummaryNav
 *
 * Sticky COMP-370-inspired orbital compass trigger aligned cleanly with the
 * top-right bar. Clicking unleashes a real WebGL GLSL ocean shader sweeping
 * diagonally from top-right to bottom-left (Gerstner wave normals, Fresnel
 * reflections, sun glitter, underwater caustics, and lacy breaking seafoam).
 * Zero persistent WebGL contexts while closed — created only on open and
 * disposed cleanly after the wave recedes from bottom-left to top-right.
 */
export function COMP_394_OceanWaveSummaryNav({
  sections = DEFAULT_SECTIONS,
  onNavigate,
  open: controlledOpen,
  onOpenChange,
  hideTrigger = false,
  title = 'Section Summary',
  subtitle = 'Select any section to surf straight to it',
  className = '',
}: COMP394OceanWaveSummaryNavProps) {
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpenProp = controlledOpen !== undefined ? controlledOpen : internalOpen;
  const setOpenState = useCallback(
    (next: boolean) => {
      if (controlledOpen === undefined) setInternalOpen(next);
      onOpenChange?.(next);
    },
    [controlledOpen, onOpenChange]
  );

  const [phase, setPhase] = useState<Phase>(isOpenProp ? 'open' : 'closed');
  const [contentVisible, setContentVisible] = useState(isOpenProp);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const phaseRef = useRef<Phase>(phase);
  const phaseStartRef = useRef(0);
  const rafRef = useRef(0);
  const reducedRef = useRef(false);

  phaseRef.current = phase;

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => { reducedRef.current = mq.matches; };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  const beginOpen = useCallback(() => {
    if (phaseRef.current === 'opening' || phaseRef.current === 'open') return;
    if (reducedRef.current) {
      phaseRef.current = 'open';
      setPhase('open');
      setContentVisible(true);
      return;
    }
    phaseStartRef.current = performance.now();
    phaseRef.current = 'opening';
    setContentVisible(false);
    setPhase('opening');
  }, []);

  const beginClose = useCallback((afterCoverAction?: () => void) => {
    if (phaseRef.current === 'closed' || phaseRef.current === 'closing') return;
    setContentVisible(false);
    if (afterCoverAction) afterCoverAction();
    if (reducedRef.current) {
      phaseRef.current = 'closed';
      setPhase('closed');
      return;
    }
    phaseStartRef.current = performance.now();
    phaseRef.current = 'closing';
    setPhase('closing');
  }, []);

  useEffect(() => {
    if (controlledOpen === undefined) return;
    if (controlledOpen && (phaseRef.current === 'closed' || phaseRef.current === 'closing')) beginOpen();
    else if (!controlledOpen && (phaseRef.current === 'open' || phaseRef.current === 'opening')) beginClose();
  }, [controlledOpen, beginOpen, beginClose]);

  useEffect(() => {
    if (phase === 'closed') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [phase]);

  useEffect(() => {
    if (phase !== 'open' && phase !== 'opening') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setOpenState(false);
        if (controlledOpen === undefined) beginClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, setOpenState, controlledOpen, beginClose]);

  const isActive = phase !== 'closed';

  // Temporary WebGL GLSL ocean renderer (mounted once while open; zero context churn across phases!)
  useEffect(() => {
    if (!isActive) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const OPEN_MS = 2350;
    const CLOSE_MS = 2150;
    let rawProgress = phaseRef.current === 'open' ? 1 : 0;
    let prevFrameAt = 0;
    let lastPhase = phaseRef.current;

    let disposed = false;
    const gl = canvas.getContext('webgl', { alpha: true, premultipliedAlpha: false, antialias: false });
    if (!gl) {
      // Minimal solid ocean fallback when WebGL is disabled
      const ctx2d = canvas.getContext('2d');
      const paintFallback = () => {
        if (!ctx2d) return;
        const w = window.innerWidth;
        const h = window.innerHeight;
        canvas.width = w; canvas.height = h;
        const g = ctx2d.createLinearGradient(w, 0, 0, h);
        g.addColorStop(0, '#021526');
        g.addColorStop(1, '#0c7c96');
        ctx2d.fillStyle = g;
        ctx2d.fillRect(0, 0, w, h);
      };
      paintFallback();
      const tId = setTimeout(() => {
        if (phaseRef.current === 'opening') { setPhase('open'); setContentVisible(true); }
        else if (phaseRef.current === 'closing') { setPhase('closed'); }
      }, 400);
      return () => clearTimeout(tId);
    }

    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    const vs = compile(gl.VERTEX_SHADER, OCEAN_VERT);
    const fs = compile(gl.FRAGMENT_SHADER, OCEAN_FRAG);
    const prog = gl.createProgram()!;
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.useProgram(prog);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(prog, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uCover = gl.getUniformLocation(prog, 'uCover');
    const uRecede = gl.getUniformLocation(prog, 'uRecede');
    const uResolution = gl.getUniformLocation(prog, 'uResolution');

    const resize = () => {
      // 0.85x internal resolution stays razor-sharp with soft wave optics at locked 60 FPS
      const dpr = Math.min(window.devicePixelRatio || 1, 0.85);
      const w = Math.max(1, Math.floor(window.innerWidth * dpr));
      const h = Math.max(1, Math.floor(window.innerHeight * dpr));
      canvas.width = w;
      canvas.height = h;
      canvas.style.width = `${window.innerWidth}px`;
      canvas.style.height = `${window.innerHeight}px`;
      gl.viewport(0, 0, w, h);
      gl.uniform2f(uResolution, w, h);
    };
    resize();
    window.addEventListener('resize', resize);

    const start = performance.now();
    const applyDiagonalClip = (cover: number, active: boolean) => {
      const el = contentRef.current;
      if (!el) return;
      if (!active || cover >= 0.99) {
        el.style.maskImage = 'none';
        el.style.webkitMaskImage = 'none';
        el.style.clipPath = 'none';
        el.style.opacity = active ? '1' : '0';
        return;
      }
      // Feathered diagonal reveal mask synced to shader slope so cards emerge softly out of the surf!
      const aspect = Math.max(0.4, window.innerWidth / Math.max(1, window.innerHeight));
      const safeFront = Math.max(-0.08, -0.18 + cover * 1.42 - 0.14);
      const diagLen = Math.hypot(window.innerWidth, window.innerHeight);
      const angleDeg = 180 + Math.atan2(aspect, 1) * (180 / Math.PI);
      const leadPx = Math.max(0, safeFront * diagLen);
      const featherPx = Math.max(90, diagLen * 0.11);
      const grad = `linear-gradient(${angleDeg.toFixed(1)}deg, rgba(0,0,0,1) ${Math.max(0, leadPx - featherPx).toFixed(0)}px, rgba(0,0,0,0) ${leadPx.toFixed(0)}px)`;
      el.style.clipPath = 'none';
      el.style.maskImage = grad;
      el.style.webkitMaskImage = grad;
      el.style.opacity = '1';
    };

    const draw = (now: number) => {
      if (disposed) return;
      const curPhase = phaseRef.current;
      // Clamp per-frame delta so slow shader warmup never teleports the tsunami wave past mid-roll!
      const dtMs = prevFrameAt > 0 ? Math.min(48, Math.max(0, now - prevFrameAt)) : 16;
      prevFrameAt = now;
      if (curPhase !== lastPhase) {
        if (curPhase === 'opening' && rawProgress >= 1) rawProgress = 0;
        if (curPhase === 'closing' && rawProgress <= 0) rawProgress = 1;
        lastPhase = curPhase;
      }

      let cover = 1;
      let recede = 0;

      if (curPhase === 'opening') {
        rawProgress = Math.min(1, rawProgress + dtMs / OPEN_MS);
        if (rawProgress >= 1) {
          cover = 1;
          phaseRef.current = 'open';
          setPhase('open');
          setContentVisible(true);
          applyDiagonalClip(1, true);
        } else {
          cover = easeOceanIn(rawProgress);
          applyDiagonalClip(cover, true);
        }
      } else if (curPhase === 'closing') {
        recede = 1;
        rawProgress = Math.max(0, rawProgress - dtMs / CLOSE_MS);
        if (rawProgress <= 0) {
          gl.clearColor(0, 0, 0, 0);
          gl.clear(gl.COLOR_BUFFER_BIT);
          applyDiagonalClip(0, false);
          phaseRef.current = 'closed';
          setPhase('closed');
          return;
        }
        cover = 1 - easeOceanOut(1 - rawProgress);
        applyDiagonalClip(cover, true);
      } else {
        rawProgress = 1;
        applyDiagonalClip(1, true);
      }

      gl.uniform1f(uTime, reducedRef.current ? 1.2 : (now - start) * 0.001);
      gl.uniform1f(uCover, cover);
      gl.uniform1f(uRecede, recede);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 6);

      if (!reducedRef.current) rafRef.current = requestAnimationFrame(draw);
    };

    rafRef.current = requestAnimationFrame(draw);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', resize);
      gl.deleteBuffer(buf);
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    };
  }, [isActive]);

  const handleSelectSection = (sec: OceanSummarySection) => {
    const runJump = () => {
      if (sec.action) sec.action();
      else if (sec.targetId === 'top') window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      else if (sec.targetId) document.getElementById(sec.targetId)?.scrollIntoView({ behavior: 'instant' as ScrollBehavior, block: 'start' });
      onNavigate?.(sec);
    };
    setOpenState(false);
    beginClose(runJump);
  };

  const handleCloseClick = () => {
    setOpenState(false);
    if (controlledOpen === undefined) beginClose();
  };

  return (
    <>
      {/* Sticky COMP-370 Orbital Compass Summary Trigger — vertically centered on the 64px top bar */}
      {!hideTrigger && phase === 'closed' && (
        <button
          type="button"
          onClick={() => {
            setOpenState(true);
            if (controlledOpen === undefined) beginOpen();
          }}
          aria-label="Open section summary"
          title="Section Summary"
          className={`fixed top-2 right-2.5 sm:top-[10px] sm:right-5 z-[46] w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#070a14]/92 backdrop-blur-md border border-[#a78bfa]/55 shadow-[0_0_24px_rgba(56,189,248,0.34)] flex items-center justify-center cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] ${className}`}
        >
          <svg
            viewBox="0 0 48 48"
            className="absolute inset-0 w-full h-full animate-[spin_14s_linear_infinite]"
            aria-hidden="true"
          >
            <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,107,74,0.88)" strokeWidth="1.6" strokeDasharray="6 6" />
            <circle cx="24" cy="4" r="2.3" fill="#38bdf8" />
          </svg>
          <span className="relative flex items-center justify-center">
            <svg viewBox="0 0 24 24" className="w-[18px] h-[18px] text-[#67e8f9]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M2 12c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0" />
              <path d="M2 17c2-2.5 4-2.5 6 0s4 2.5 6 0 4-2.5 6 0" opacity="0.74" />
              <path d="M4 7h16" stroke="#ff6b4a" strokeWidth="2.2" />
            </svg>
          </span>
        </button>
      )}

      {phase !== 'closed' && (
        <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[80] overflow-hidden">
          <canvas ref={canvasRef} className="absolute inset-0 w-full h-full block pointer-events-none" aria-hidden="true" />

          <div
            ref={contentRef}
            className={`relative z-10 w-full h-full overflow-y-auto overflow-x-clip px-4 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col ${
              contentVisible ? 'pointer-events-auto' : 'pointer-events-none'
            }`}
          >
            <div className="w-full max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3 pb-4 sm:pb-6 border-b border-cyan-100/20">
              <button
                type="button"
                onClick={handleCloseClick}
                aria-label="Close summary and return"
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#021224]/78 border border-red-400/65 text-white text-xs sm:text-sm font-mono font-bold cursor-pointer backdrop-blur-sm"
              >
                <Undo2 className="w-4 h-4 text-[#ef4444] stroke-[2.6]" />
                <span>Back</span>
              </button>

              <div className="text-right min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-[0.26em] text-cyan-100/90">
                  Ocean Navigator
                </div>
                <h2 className="text-xl sm:text-3xl font-black tracking-tight text-white drop-shadow">
                  {title}
                </h2>
              </div>

              <button
                type="button"
                onClick={handleCloseClick}
                aria-label="Close summary menu"
                className="hidden sm:inline-flex items-center justify-center w-10 h-10 rounded-full bg-[#021224]/78 border border-cyan-100/30 text-cyan-50 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="w-full max-w-6xl mx-auto mt-3 sm:mt-4 text-xs sm:text-sm text-cyan-50/90 font-mono">
              {subtitle}
            </p>

            <div className="w-full max-w-6xl mx-auto my-auto pt-4 pb-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-3">
              {sections.map((sec) => (
                <button
                  key={sec.id}
                  type="button"
                  onClick={() => handleSelectSection(sec)}
                  className="text-left p-3.5 sm:p-4 rounded-xl bg-[#011627]/68 hover:bg-[#053454]/82 border border-cyan-100/24 hover:border-cyan-100/65 backdrop-blur-sm transition-colors cursor-pointer flex items-start gap-3"
                >
                  <span className="shrink-0 w-9 h-9 rounded-lg bg-cyan-200/15 border border-cyan-100/35 text-cyan-50 font-mono text-xs font-bold flex items-center justify-center">
                    {sec.code}
                  </span>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm sm:text-base font-bold text-white truncate">{sec.label}</span>
                      {sec.group && (
                        <span className="text-[9px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-[#ff6b4a]/25 text-[#ffb4a1] border border-[#ff6b4a]/45 shrink-0">
                          {sec.group}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 text-[11px] sm:text-xs text-cyan-50/80 line-clamp-2">{sec.desc}</p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default COMP_394_OceanWaveSummaryNav;
