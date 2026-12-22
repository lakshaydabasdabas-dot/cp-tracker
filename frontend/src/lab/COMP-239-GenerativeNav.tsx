import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import * as THREE from 'three';

type ProcItem = {
  id: string;
  label: string;
  rule: string;
  accent: string;
  formula: string;
  detail?: string;
  linked?: boolean;
  weekly_solved?: number;
  lifetime_solved?: number;
  metadata?: Record<string, unknown>;
  contests?: Array<{
    handle: string;
    contest_name: string;
    contest_ts: number;
    rank: number | null;
    problems_solved: number | null;
    new_rating: number | null;
    rating_delta: number | null;
  }>;
};

// <----INSERT YOUR NAV LINKS----->
const PROC_ITEMS: ProcItem[] = [
  { id: 'cf', label: 'Codeforces', rule: 'Div 1–4 · solves + rating', accent: '#38bdf8', formula: 'ΔR = R_new − R_old' },
  { id: 'lc', label: 'LeetCode', rule: 'Weekly & Biweekly', accent: '#fbbf24', formula: 'P = solved / 4' },
  { id: 'cc', label: 'CodeChef', rule: 'Starters & Cook-Off', accent: '#fb923c', formula: 'rank ∈ Starters' },
  { id: 'ac', label: 'AtCoder', rule: 'ABC / ARC / AGC', accent: '#a78bfa', formula: 'Perf → Rating' },
  { id: 'hr', label: 'HackerRank', rule: 'Algorithms & Math Elo', accent: '#34d399', formula: 'Elo(category)' },
];

// ── Three.js procedural generative shader field ─────────────────────────
// <----INSERT YOUR NAV LINKS----->
function GenerativeField({
  modeIndex,
  reduced,
}: {
  modeIndex: number;
  reduced: boolean;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const modeRef = useRef<number>(modeIndex);
  const [webglFallback, setWebglFallback] = useState(false);

  useEffect(() => {
    modeRef.current = modeIndex;
  }, [modeIndex]);

  useEffect(() => {
    const el = hostRef.current;
    const canvas = canvasRef.current;
    if (!el || !canvas) return;

    let disposed = false;
    let rafId = 0;
    let renderer: THREE.WebGLRenderer | null = null;
    let geo: THREE.PlaneGeometry | null = null;
    let material: THREE.ShaderMaterial | null = null;

    const getSize = () => ({
      w: Math.max(1, el.clientWidth || 640),
      h: Math.max(1, el.clientHeight || 320),
    });

    try {
      const { w, h } = getSize();
      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
      camera.position.z = 1;

      renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
      renderer.setSize(w, h, false);
      renderer.setPixelRatio(1);

      const vertexShader = `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `;

      const fragmentShader = `
        uniform float uTime;
        uniform vec2 uMouse;
        uniform vec2 uTrail;
        uniform float uEnergy;
        uniform vec2 uResolution;
        uniform float uMode;
        varying vec2 vUv;

        float hash21(vec2 p) {
          p = fract(p * vec2(123.34, 456.21));
          p += dot(p, p + 45.32);
          return fract(p.x * p.y);
        }

        float valueNoise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          float a = hash21(i);
          float b = hash21(i + vec2(1.0, 0.0));
          float c = hash21(i + vec2(0.0, 1.0));
          float d = hash21(i + vec2(1.0, 1.0));
          return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.52;
          mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
          for (int i = 0; i < 4; i++) {
            v += a * valueNoise(p);
            p = rot * p * 2.04 + vec2(11.3, 7.1);
            a *= 0.5;
          }
          return v;
        }

        void main() {
          float aspect = uResolution.x / max(1.0, uResolution.y);
          vec2 uv = (vUv - 0.5) * vec2(aspect, 1.0);
          vec2 m = (uMouse - 0.5) * vec2(aspect, 1.0);
          vec2 tr = (uTrail - 0.5) * vec2(aspect, 1.0);
          float t = uTime * 0.65;

          // Strong cursor gravity swirl distorting the entire purple/obsidian field
          vec2 toM = uv - m;
          float distM = length(toM);
          float pull = exp(-distM * 1.45) * (0.48 + 0.35 * uEnergy);
          float ang = pull * 3.8;
          mat2 swirl = mat2(cos(ang), -sin(ang), sin(ang), cos(ang));
          vec2 warpedUv = m + swirl * toM;

          // Heavy 4-octave domain-warped liquid plasma
          vec2 q = vec2(
            fbm(warpedUv * 2.2 + vec2(t * 0.32, -t * 0.24)),
            fbm(warpedUv * 2.2 + vec2(-t * 0.28, t * 0.36) + vec2(5.2, 1.3))
          );
          float n = fbm(warpedUv * (2.6 + uMode * 0.28) + q * 2.15 + vec2(0.0, t * 0.18));
          float ridge = pow(1.0 - abs(n * 2.0 - 1.0), 1.8);

          // Dominant concentric cursor shockwaves
          float wave = sin(distM * (18.0 + uMode * 2.0) - t * 5.2) * exp(-distM * 1.35);
          float wave2 = sin(distM * 30.0 - t * 7.8) * exp(-distM * 2.4) * 0.5;

          // Subtle platform-mode harmonic lattice
          float lattice = sin(warpedUv.x * (9.0 + uMode * 1.5) + t * 1.2) * cos(warpedUv.y * (9.0 + uMode * 1.5) - t);
          float field = mix(n + ridge * 0.48, 0.5 + 0.5 * lattice, clamp(uMode * 0.12, 0.0, 0.38)) + (wave + wave2) * (0.34 + 0.18 * uEnergy);

          // Deep velvet-black & royal-purple base with dominant electric-violet cursor vortex
          vec3 obsidian = vec3(0.010, 0.004, 0.028);
          vec3 deepPurple = vec3(0.11, 0.015, 0.25);
          vec3 electricViolet = vec3(0.46, 0.10, 0.88);
          vec3 neonFuchsia = vec3(0.82, 0.12, 0.64);
          vec3 cyanSpark = vec3(0.16, 0.72, 1.0);

          vec3 col = mix(obsidian, deepPurple, smoothstep(0.28, 0.68, field));
          col = mix(col, electricViolet, smoothstep(0.60, 0.92, field + ridge * 0.26));
          col += neonFuchsia * smoothstep(0.84, 1.15, field + max(0.0, wave) * 0.45) * 0.42;

          // Glowing liquid contour veins
          float contour = abs(fract(field * 5.0) - 0.5);
          float line = 1.0 - smoothstep(0.0, 0.045, contour);
          col += mix(electricViolet, cyanSpark, clamp(uMode * 0.2 + 0.15, 0.0, 1.0)) * line * (0.42 + 0.3 * pull);

          // Scale cursor halo against min dimension so portrait phone/iPad keep dark obsidian borders
          vec2 dNorm = vec2((vUv.x - uMouse.x) * aspect, vUv.y - uMouse.y);
          float dScaled = length(dNorm);
          float halo = exp(-dScaled * 3.1) * (0.58 + 0.34 * uEnergy);
          float ring = exp(-pow(dScaled - (0.19 + 0.06 * sin(t * 2.5)), 2.0) * 52.0) * (0.72 + 0.42 * uEnergy);
          float dTrScaled = length(vec2((vUv.x - uTrail.x) * aspect, vUv.y - uTrail.y));
          float wakeScaled = exp(-dTrScaled * 3.8) * (0.42 + 0.48 * uEnergy);
          col += electricViolet * halo * 0.62;
          col += neonFuchsia * (ring * 0.72 + wakeScaled * 0.42);
          col += cyanSpark * exp(-dScaled * 8.5) * (0.52 + 0.40 * uEnergy);

          // Strong aspect-independent obsidian edge vignette
          float vig = 1.0 - smoothstep(0.32, 0.88, length(vUv - 0.5));
          col *= mix(0.28, 0.94, vig);
          col = min(col, vec3(0.76, 0.32, 0.92));

          gl_FragColor = vec4(col, 1.0);
        }
      `;

      const uniforms = {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0.5, 0.5) },
        uTrail: { value: new THREE.Vector2(0.5, 0.5) },
        uEnergy: { value: 0.25 },
        uResolution: { value: new THREE.Vector2(w, h) },
        uMode: { value: 0 },
      };

      material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms,
      });

      geo = new THREE.PlaneGeometry(2, 2);
      const mesh = new THREE.Mesh(geo, material);
      scene.add(mesh);

      const targetPointer = new THREE.Vector2(0.5, 0.5);
      let cursorEnergy = 0.25;
      let lastPointerX = 0.5;
      let lastPointerY = 0.5;
      let lastMoveAt = performance.now();

      const updatePointer = (clientX: number, clientY: number) => {
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) return;
        const nx = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
        const ny = Math.min(1, Math.max(0, 1 - (clientY - r.top) / r.height));
        const speed = Math.hypot(nx - lastPointerX, ny - lastPointerY);
        cursorEnergy = Math.min(1.4, Math.max(cursorEnergy, 0.45 + speed * 8.0));
        lastPointerX = nx;
        lastPointerY = ny;
        lastMoveAt = performance.now();
        targetPointer.set(nx, ny);
      };
      const onPointerMove = (e: PointerEvent) => updatePointer(e.clientX, e.clientY);
      const onMouseMove = (e: MouseEvent) => updatePointer(e.clientX, e.clientY);
      const onTouchMove = (e: TouchEvent) => {
        const touch = e.touches[0];
        if (touch) updatePointer(touch.clientX, touch.clientY);
      };
      // Listen on window so the cursor shader keeps reacting right behind cards & tables
      window.addEventListener('pointermove', onPointerMove, { passive: true });
      window.addEventListener('mousemove', onMouseMove, { passive: true });
      window.addEventListener('touchmove', onTouchMove, { passive: true });

      const onResize = () => {
        if (disposed || !renderer) return;
        const next = getSize();
        renderer.setSize(next.w, next.h, false);
        uniforms.uResolution.value.set(next.w, next.h);
      };
      const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
      ro?.observe(el);
      window.addEventListener('resize', onResize);

      const start = performance.now();
      const animate = (now: number) => {
        if (disposed || !renderer) return;
        const gl = renderer.getContext();
        if (gl && gl.isContextLost()) return;

        const elapsed = reduced ? 1.2 : (now - start) * 0.001;
        // Gently orbit idle hotspot when user isn't moving the mouse so background always feels alive
        if (!reduced && now - lastMoveAt > 3500) {
          targetPointer.set(
            0.5 + Math.cos(elapsed * 0.38) * 0.28,
            0.5 + Math.sin(elapsed * 0.52) * 0.22
          );
        }
        cursorEnergy += (0.28 - cursorEnergy) * 0.04;

        uniforms.uTime.value = elapsed;
        uniforms.uMouse.value.lerp(targetPointer, 0.14);
        uniforms.uTrail.value.lerp(uniforms.uMouse.value, 0.055);
        uniforms.uEnergy.value = cursorEnergy;
        uniforms.uMode.value += (modeRef.current - uniforms.uMode.value) * 0.1;

        renderer.render(scene, camera);
        if (!reduced) {
          rafId = requestAnimationFrame(animate);
        }
      };

      animate(start);

      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
        ro?.disconnect();
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('resize', onResize);
        geo?.dispose();
        material?.dispose();
        renderer?.dispose();
      };
    } catch {
      setWebglFallback(true);
      return () => {
        disposed = true;
        cancelAnimationFrame(rafId);
      };
    }
  }, [reduced]);

  return (
    <div
      ref={hostRef}
      className="absolute inset-0 w-full h-full bg-[#0a0c1d] overflow-hidden"
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      {webglFallback && (
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 30% 40%, rgba(56,189,248,0.35), transparent 50%), radial-gradient(circle at 75% 60%, rgba(168,85,247,0.38), transparent 55%)',
          }}
          aria-hidden="true"
        />
      )}
    </div>
  );
}

function useReducedMotion(): boolean {
  const [v, set] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const h = () => set(mq.matches);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  }, []);
  return v;
}

const META_LABELS: Record<string, string> = {
  firstName: 'First Name',
  lastName: 'Last Name',
  friendOfCount: 'Friends',
  maxRating: 'Peak Rating',
  maxRank: 'Peak Rank',
  lastOnlineTimeSeconds: 'Last Online',
  registrationTimeSeconds: 'Registered',
  attendedContestsCount: 'Attended Contests',
  globalRanking: 'Global Rank',
  totalParticipants: 'Total Participants',
  topPercentage: 'Top Percentage',
  latest_performance: 'Latest Performance',
  latest_inner_performance: 'Inner Performance',
  peak_performance: 'Peak Performance',
  rated_contests: 'Rated Contests',
  latest_color: 'Color',
  latest_rank: 'Latest Rank',
  penalised_entries: 'Penalised Entries',
};

function formatMetaLabel(key: string): string {
  if (META_LABELS[key]) return META_LABELS[key];
  return key
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function fmtMeta(key: string, val: unknown): string {
  if (key.endsWith('TimeSeconds') && typeof val === 'number' && Number.isFinite(val)) {
    return new Date(val * 1000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  }
  return String(val);
}

function fmtContestDate(ts: number): string {
  if (!Number.isFinite(ts)) return '—';
  return new Date(ts * 1000).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
}

function RatingGraph({
  contests,
  accent,
  label,
}: {
  contests: NonNullable<ProcItem['contests']>;
  accent: string;
  label: string;
}) {
  const pts = contests
    .filter((c) => c.new_rating != null && Number.isFinite(Number(c.new_rating)) && Number.isFinite(c.contest_ts))
    .slice()
    .sort((a, b) => a.contest_ts - b.contest_ts);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  if (!pts.length) return null;

  const W = 640;
  const H = 220;
  const padL = 56;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const ratings = pts.map((p) => Number(p.new_rating));
  const rawMin = Math.min(...ratings);
  const rawMax = Math.max(...ratings);
  const pad = Math.max(40, (rawMax - rawMin) * 0.16);
  const yMin = Math.floor((rawMin - pad) / 10) * 10;
  const yMax = Math.ceil((rawMax + pad) / 10) * 10;
  const ySpan = Math.max(1, yMax - yMin);

  const coords = pts.map((p, i) => ({
    x: pts.length === 1 ? padL + plotW / 2 : padL + (i / (pts.length - 1)) * plotW,
    y: padT + (1 - (Number(p.new_rating) - yMin) / ySpan) * plotH,
    p,
  }));

  const line = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const area = `${padL},${padT + plotH} ${line} ${coords[coords.length - 1].x.toFixed(1)},${padT + plotH}`;
  const gradId = `rg-${label.replace(/\W/g, '').toLowerCase()}`;
  const active = hoverIdx != null && coords[hoverIdx] ? coords[hoverIdx] : coords[coords.length - 1];

  return (
    <div className="pt-4 border-t border-white/10 space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] font-mono">
        <h3 className="uppercase tracking-[0.2em] font-bold shrink-0" style={{ color: accent }}>
          Rating Graph ({pts.length})
        </h3>
        <div className="text-slate-200 leading-relaxed break-words">
          <span className="font-bold text-white">{active.p.contest_name}</span>
          {' · '}
          {fmtContestDate(active.p.contest_ts)}
          {' · '}
          <span style={{ color: accent }} className="font-bold">{active.p.new_rating}</span>
          {active.p.rating_delta != null && (
            <span className={active.p.rating_delta >= 0 ? ' text-[#00FFA3]' : ' text-rose-400'}>
              {` (${active.p.rating_delta >= 0 ? '+' : ''}${active.p.rating_delta})`}
            </span>
          )}
          {active.p.rank != null && active.p.rank > 0 ? ` · Rank ${active.p.rank}` : ''}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="w-full h-48 sm:h-56 rounded-xl border border-white/12 bg-black/25"
        role="img"
        aria-label={`${label} rating graph`}
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={accent} stopOpacity="0.38" />
            <stop offset="100%" stopColor={accent} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {[0, 0.5, 1].map((t) => {
          const gy = padT + t * plotH;
          const val = Math.round(yMax - t * ySpan);
          return (
            <g key={t}>
              <line x1={padL} y1={gy} x2={W - padR} y2={gy} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
              <text x={padL - 8} y={gy + 4} textAnchor="end" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
                {val}
              </text>
            </g>
          );
        })}
        {coords.length > 1 && <polygon points={area} fill={`url(#${gradId})`} />}
        {coords.length > 1 && <polyline points={line} fill="none" stroke={accent} strokeWidth="2.6" strokeLinejoin="round" strokeLinecap="round" />}
        {coords.map((c, i) => {
          const isHot = hoverIdx === i || (hoverIdx == null && i === coords.length - 1);
          return (
            <g key={`${c.p.contest_ts}-${i}`}>
              <circle
                cx={c.x}
                cy={c.y}
                r={isHot ? 6 : 4}
                fill={isHot ? '#ffffff' : accent}
                stroke={accent}
                strokeWidth="2"
              />
              <circle
                cx={c.x}
                cy={c.y}
                r="16"
                fill="transparent"
                role="button"
                tabIndex={0}
                aria-label={`${c.p.contest_name}, ${fmtContestDate(c.p.contest_ts)}, rating ${c.p.new_rating}`}
                className="cursor-pointer focus:outline-none"
                onMouseEnter={() => setHoverIdx(i)}
                onFocus={() => setHoverIdx(i)}
                onClick={() => setHoverIdx(i)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    setHoverIdx(i);
                  }
                }}
              />
            </g>
          );
        })}
        <text x={padL} y={H - 10} fill="#cbd5e1" fontSize="13" fontFamily="monospace">
          {fmtContestDate(pts[0].contest_ts)}
        </text>
        {pts.length > 1 && (
          <text x={W - padR} y={H - 10} textAnchor="end" fill="#cbd5e1" fontSize="13" fontFamily="monospace">
            {fmtContestDate(pts[pts.length - 1].contest_ts)}
          </text>
        )}
      </svg>
    </div>
  );
}

export default function GenerativeNav({
  items: customItems,
  defaultActiveIndex = 0,
  title,
  summary,
}: {
  items?: ProcItem[];
  defaultActiveIndex?: number;
  title?: string;
  summary?: string;
} = {}) {
  const activeList = customItems?.length ? customItems : PROC_ITEMS;
  const safeDefault = Math.min(Math.max(0, defaultActiveIndex), activeList.length - 1);
  const [active, setActive] = useState<string>(activeList[safeDefault].id);
  const [focusIdx, setFocusIdx] = useState<number>(safeDefault);
  const [contestQuery, setContestQuery] = useState('');
  const reduced = useReducedMotion();

  const activeIdx = Math.max(
    0,
    activeList.findIndex((p) => p.id === active)
  );
  const currentItem = activeList[activeIdx] ?? activeList[0];

  useEffect(() => {
    setContestQuery('');
  }, [currentItem.id]);

  const filteredContests = currentItem.contests
    ? contestQuery.trim()
      ? currentItem.contests.filter(
          (c) =>
            c.contest_name.toLowerCase().includes(contestQuery.toLowerCase()) ||
            c.handle.toLowerCase().includes(contestQuery.toLowerCase())
        )
      : currentItem.contests
    : undefined;

  const handleKey = useCallback(
    (e: KeyboardEvent<HTMLElement>) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') {
        e.preventDefault();
        const next = (focusIdx + 1) % activeList.length;
        setFocusIdx(next);
        setActive(activeList[next].id);
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') {
        e.preventDefault();
        const prev = (focusIdx - 1 + activeList.length) % activeList.length;
        setFocusIdx(prev);
        setActive(activeList[prev].id);
      } else if (e.key === 'Enter' || e.key === ' ') {
        if ((e.target as HTMLElement)?.tagName !== 'BUTTON') {
          e.preventDefault();
          setActive(activeList[focusIdx].id);
        }
      } else if (e.key === 'Escape') {
        setActive(activeList[0].id);
        setFocusIdx(0);
      }
    },
    [focusIdx, activeList]
  );

  return (
    <nav
      aria-label="Platform breakdown"
      onKeyDown={handleKey}
      className="relative min-h-screen w-full overflow-x-clip bg-[#070411] text-[#f1f5f9] flex flex-col justify-between px-4 sm:px-8 lg:px-10 py-6 sm:py-8"
    >
      {/* Full-surface WebGL shader covering the entire screen edge-to-edge */}
      <GenerativeField modeIndex={activeIdx} reduced={reduced} />

      <a
        href="#gen-detail"
        className="sr-only focus:not-sr-only focus:absolute focus:top-4 focus:left-4 focus:z-50 focus:px-4 focus:py-2 focus:bg-[#38bdf8] focus:text-[#080916] focus:rounded"
      >
        Skip to active platform
      </a>

      <div className="relative z-10 w-full flex-1 flex flex-col justify-between gap-6 pointer-events-none">
        <div className="flex flex-wrap items-center justify-between gap-3 pt-12 sm:pt-0 sm:pr-44 font-mono text-[10px] tracking-[0.28em] uppercase">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-3 py-1 rounded-full bg-[#080916]/65 border border-white/15 backdrop-blur-sm text-[#f1f5f9]/95 font-bold">
              {title || 'PLATFORM BREAKDOWN'}
            </span>
            {summary && (
              <span className="px-3 py-1 rounded-full bg-[#080916]/65 border border-white/15 backdrop-blur-sm text-[#cbd5e1] tracking-[0.14em]">
                {summary}
              </span>
            )}
          </div>
          <span
            className="px-3 py-1 rounded-full bg-[#080916]/75 border border-white/15 font-bold"
            style={{ color: currentItem.accent }}
          >
            {currentItem.formula}
          </span>
        </div>

        <div className="my-auto space-y-5 pointer-events-auto">
          {/* 5-Card Responsive Platform Strip floating over full shader */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3" role="tablist" aria-label="Platforms">
            {activeList.map((p, i) => {
              const isActive = p.id === active;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => {
                    setActive(p.id);
                    setFocusIdx(i);
                  }}
                  onFocus={() => {
                    setActive(p.id);
                    setFocusIdx(i);
                  }}
                  style={{
                    borderColor: isActive ? p.accent : 'rgba(241,245,249,0.22)',
                    boxShadow: isActive ? `0 0 28px -8px ${p.accent}88` : 'none',
                  }}
                  className={`group cursor-pointer text-left px-4 py-4 rounded-xl border backdrop-blur-[5px] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#38bdf8] ${
                    isActive ? 'bg-[#070411]/66 -translate-y-0.5' : 'bg-[#070411]/46 hover:bg-[#070411]/58'
                  }`}
                >
                  <div className="flex items-center justify-between mb-2">
                    <span
                      className="w-8 h-8 rounded-lg flex items-center justify-center font-mono text-xs font-bold border border-white/15"
                      style={{
                        backgroundColor: isActive ? p.accent : 'rgba(255,255,255,0.08)',
                        color: isActive ? '#080916' : p.accent,
                      }}
                    >
                      {p.label.charAt(0)}
                    </span>
                    <span className="font-mono text-[10px] text-[#e2e8f0]">{String(i + 1).padStart(2, '0')}</span>
                  </div>
                  <div className="font-bold tracking-tight text-sm text-[#f1f5f9] truncate">
                    {p.label}
                  </div>
                  <div className="text-[10px] text-[#cbd5e1] font-mono mt-0.5 truncate">
                    {p.rule}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Active Platform Readout + Merged Metadata & Contest History */}
          <main
            id="gen-detail"
            className="rounded-2xl border border-purple-300/30 bg-[#06030f]/58 backdrop-blur-[6px] p-4 sm:p-6 lg:p-7 space-y-5 shadow-[0_24px_80px_-20px_rgba(124,58,237,0.45)]"
          >
            <div>
              <p className="font-mono text-[10px] tracking-[0.26em] uppercase mb-1" style={{ color: currentItem.accent }}>
                ACTIVE PLATFORM · {currentItem.formula}
              </p>
              <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-[#f1f5f9]">
                {currentItem.label}
              </h2>
              <p className="text-sm sm:text-base text-[#cbd5e1] mt-1.5">
                {currentItem.detail || currentItem.rule}
              </p>
            </div>

            {currentItem.linked !== undefined && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-4 border-t border-white/10">
                <div className="rounded-xl border border-white/12 bg-black/30 px-4 py-3">
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-300">
                    All Problems This Week (Practice + Contest) · {currentItem.label}
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-black tabular-nums" style={{ color: currentItem.accent }}>
                    {currentItem.linked ? (currentItem.weekly_solved ?? 0).toLocaleString() : 'Not linked'}
                  </div>
                </div>
                <div className="rounded-xl border border-white/12 bg-black/30 px-4 py-3">
                  <div className="text-[10px] font-mono uppercase tracking-[0.2em] text-slate-300">
                    All-Time Problems Solved · {currentItem.label}
                  </div>
                  <div className="mt-1 text-2xl sm:text-3xl font-black text-white tabular-nums">
                    {currentItem.linked ? (currentItem.lifetime_solved ?? 0).toLocaleString() : 'Not linked'}
                  </div>
                </div>
              </div>
            )}

            {currentItem.metadata && Object.keys(currentItem.metadata).length > 0 && (
              <div className="pt-4 border-t border-white/10">
                <h3 className="text-[11px] font-mono uppercase tracking-[0.2em] mb-3 font-bold" style={{ color: currentItem.accent }}>
                  Profile Details
                </h3>
                <dl className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-x-6 gap-y-2 text-[11px] font-mono">
                  {Object.entries(currentItem.metadata)
                    .filter(([field, val]) => !/avatar|photo|image|pic/i.test(field) && val !== null && val !== undefined && String(val).trim() !== '' && typeof val !== 'object')
                    .slice(0, 12)
                    .map(([field, val]) => (
                      <div key={field} className="flex items-baseline justify-between gap-2 border-b border-white/5 pb-1 min-w-0">
                        <dt className="text-slate-200/90 truncate">{formatMetaLabel(field)}</dt>
                        <dd className="text-white font-semibold truncate text-right">{fmtMeta(field, val)}</dd>
                      </div>
                    ))}
                </dl>
              </div>
            )}

            {currentItem.contests && currentItem.contests.length > 0 && (
              <RatingGraph
                key={currentItem.id}
                contests={currentItem.contests}
                accent={currentItem.accent}
                label={currentItem.label}
              />
            )}

            {filteredContests && currentItem.contests && (
              <div className="pt-4 border-t border-white/10">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="text-[11px] font-mono uppercase tracking-[0.2em] font-bold" style={{ color: currentItem.accent }}>
                    Contest History ({filteredContests.length}{contestQuery.trim() ? ` of ${currentItem.contests.length}` : ''})
                  </h3>
                  {currentItem.contests.length > 0 && (
                    <input
                      value={contestQuery}
                      onChange={(e) => setContestQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.stopPropagation();
                          if (contestQuery) setContestQuery('');
                          else e.currentTarget.blur();
                        }
                      }}
                      placeholder="Filter contests..."
                      aria-label="Filter contest history"
                      className="w-full sm:w-56 px-3 py-1.5 rounded-lg bg-black/45 border border-white/20 text-xs font-mono text-white focus:outline-none focus:border-white/50"
                    />
                  )}
                </div>
                {filteredContests.length > 0 ? (
                  <div className="overflow-x-auto max-h-[340px] overflow-y-auto rounded-xl border border-white/12 bg-black/28">
                    <table className="w-full text-left text-xs font-mono">
                      <thead className="sticky top-0 bg-[#080916]/95 text-slate-300 uppercase text-[10px]">
                        <tr>
                          <th className="px-3 py-2.5 whitespace-nowrap">Date</th>
                          <th className="px-3 py-2.5">Contest</th>
                          <th className="px-3 py-2.5 whitespace-nowrap">Rating</th>
                          <th className="px-3 py-2.5 whitespace-nowrap">Change</th>
                          <th className="px-3 py-2.5 hidden sm:table-cell">Contest Solved</th>
                          <th className="px-3 py-2.5 hidden sm:table-cell">Rank</th>
                          <th className="px-3 py-2.5 hidden md:table-cell">Handle</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/5">
                        {filteredContests.map((c, idx) => (
                          <tr key={`${c.contest_ts}-${idx}`}>
                            <td className="px-3 py-2 text-slate-300 whitespace-nowrap">{fmtContestDate(c.contest_ts)}</td>
                            <td className="px-3 py-2 text-white min-w-[160px]">{c.contest_name}</td>
                            <td className="px-3 py-2 text-white whitespace-nowrap">{c.new_rating ?? '—'}</td>
                            <td className={`px-3 py-2 whitespace-nowrap ${(c.rating_delta ?? 0) >= 0 ? 'text-[#00FFA3]' : 'text-rose-400'}`}>
                              {c.rating_delta != null ? `${c.rating_delta >= 0 ? '+' : ''}${c.rating_delta}` : '—'}
                            </td>
                            <td className="px-3 py-2 text-slate-200 hidden sm:table-cell">{c.problems_solved ?? '—'}</td>
                            <td className="px-3 py-2 text-slate-300 hidden sm:table-cell">{c.rank ?? '—'}</td>
                            <td className="px-3 py-2 text-slate-300 hidden md:table-cell">{c.handle}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs font-mono text-slate-400">
                    {contestQuery.trim()
                      ? `No contests matching "${contestQuery.trim()}".`
                      : `No contest history recorded for ${currentItem.label} yet.`}
                  </p>
                )}
              </div>
            )}
          </main>
        </div>
      </div>
    </nav>
  );
}
