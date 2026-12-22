import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Plus, Search } from 'lucide-react';
import { TurbulenceText } from './TurbulenceText';
import { SpatialFluxButton } from './SpatialFluxButton';
import { formatSigned } from '../lib/analytics';
import type { DashboardData } from '../types';

const CARD_VS = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
uniform float uTime;
uniform float uDisplace;
uniform vec2 uMouse;
void main() {
  vUv = uv;
  vec3 worldPos = (modelMatrix * vec4(position, 1.0)).xyz;
  vWorldPos = worldPos;
  float wave = sin(worldPos.x * 1.4 + uTime * 1.8) * cos(worldPos.y * 1.4 + uTime * 1.4) * 0.14;
  float mouseWave = exp(-length(worldPos.xy - uMouse * 3.5) * 0.9) * 0.24;
  vec3 displaced = position + normal * (wave + mouseWave) * uDisplace;
  vNormal = normalize(normalMatrix * normal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
}
`;

const CARD_FS = `
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPos;
uniform sampler2D uTex;
uniform float uFresnel;
uniform float uFocus;
void main() {
  vec4 tex = texture2D(uTex, vUv);
  vec3 n = normalize(vNormal);
  float fresnel = pow(1.0 - abs(n.z), uFresnel);
  vec3 base = tex.rgb * (0.88 + uFocus * 0.26);
  base += fresnel * vec3(0.50, 0.72, 1.0) * (0.55 + uFocus * 0.55);
  float borderX = step(vUv.x, 0.018) + step(0.982, vUv.x);
  float borderY = step(vUv.y, 0.014) + step(0.986, vUv.y);
  base += clamp(borderX + borderY, 0.0, 1.0) * (0.25 + uFocus * 0.45) * vec3(0.65, 0.78, 1.0);
  gl_FragColor = vec4(base, 0.98);
}
`;

interface HeroCardSpec {
  badge: string;
  title: string;
  metric: string;
  sub: string;
  bgA: string;
  bgB: string;
  accent: string;
  userName?: string;
  fallbackHash?: string;
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxW: number,
  lineH: number,
  maxLines = 2
) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = '';
  for (let wi = 0; wi < words.length; wi++) {
    const w = words[wi];
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = w;
      if (lines.length === maxLines - 1) {
        line = words.slice(wi).join(' ');
        break;
      }
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((ln, i) => {
    let out = ln;
    if (i === maxLines - 1 && ctx.measureText(out).width > maxW) {
      while (out.length > 1 && ctx.measureText(`${out}…`).width > maxW) {
        out = out.slice(0, -1);
      }
      out = `${out}…`;
    }
    ctx.fillText(out, x, y + i * lineH, maxW);
  });
}

function paintCardTexture(spec: HeroCardSpec, idx: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 704;
  const ctx = c.getContext('2d');
  if (ctx) {
    const grad = ctx.createLinearGradient(0, 0, 512, 704);
    grad.addColorStop(0, spec.bgA);
    grad.addColorStop(1, spec.bgB);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 512, 704);

    ctx.save();
    ctx.strokeStyle = spec.accent;
    ctx.globalAlpha = 0.22;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(410, 130, 110, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(410, 130, 66, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 0.14;
    ctx.fillStyle = spec.accent;
    ctx.beginPath();
    ctx.arc(90, 620, 160, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    for (let y = 80; y < 704; y += 64) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    ctx.fillStyle = spec.accent;
    ctx.fillRect(0, 0, 512, 12);

    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.fillRect(36, 48, 360, 44);
    ctx.strokeStyle = spec.accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(36, 48, 360, 44);
    ctx.fillStyle = spec.accent;
    ctx.font = '700 18px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(spec.badge, 50, 76, 334);

    ctx.fillStyle = 'rgba(255,255,255,0.65)';
    ctx.font = '700 24px ui-monospace, SFMono-Regular, monospace';
    ctx.textAlign = 'right';
    ctx.fillText(String(idx + 1).padStart(2, '0'), 476, 78);
    ctx.textAlign = 'left';

    ctx.fillStyle = spec.accent;
    let metricSize = 62;
    ctx.font = `900 ${metricSize}px ui-sans-serif, system-ui, sans-serif`;
    while (metricSize > 34 && ctx.measureText(spec.metric).width > 440) {
      metricSize -= 2;
      ctx.font = `900 ${metricSize}px ui-sans-serif, system-ui, sans-serif`;
    }
    if (ctx.measureText(spec.metric).width > 440) {
      wrapText(ctx, spec.metric, 36, 212, 440, metricSize * 1.12, 2);
    } else {
      ctx.fillText(spec.metric, 36, 256, 440);
    }

    ctx.fillStyle = spec.accent;
    ctx.fillRect(36, 294, 140, 5);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 44px ui-sans-serif, system-ui, sans-serif';
    wrapText(ctx, spec.title, 36, 376, 440, 52, 2);

    ctx.fillStyle = 'rgba(241,245,249,0.82)';
    ctx.font = '600 24px ui-monospace, SFMono-Regular, monospace';
    wrapText(ctx, spec.sub, 36, 515, 440, 34, 2);

    ctx.fillStyle = 'rgba(255,255,255,0.58)';
    ctx.font = '600 17px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('WEEKLY LEADERBOARD · LIVE DATA', 36, 650);
    ctx.fillStyle = spec.accent;
    ctx.beginPath();
    ctx.arc(466, 643, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function buildHeroCards(data: DashboardData | null): HeroCardSpec[] {
  const cf = data?.platforms?.codeforces;
  const lc = data?.platforms?.leetcode;
  const cc = data?.platforms?.codechef;
  const ac = data?.platforms?.atcoder;
  const hr = data?.platforms?.hackerrank;
  const inactive = data?.wall_of_shame ?? [];

  return [
    {
      badge: 'CODEFORCES · CONTEST SOLVES',
      metric: cf?.most_correct?.[0] ? `${cf.most_correct[0].total_solved} contest problems solved` : `${cf?.contest_count ?? 0} contests`,
      title: cf?.most_correct?.[0]?.name || 'Codeforces',
      sub: cf?.most_correct?.[0] ? `@${cf.most_correct[0].handle} · Click to open profile` : 'Divisions 1 through 4',
      bgA: '#081826', bgB: '#122c4a', accent: '#38bdf8',
      userName: cf?.most_correct?.[0]?.name,
    },
    {
      badge: 'LEETCODE · CONTEST SOLVES',
      metric: lc?.most_correct?.[0] ? `${lc.most_correct[0].total_solved} contest problems solved` : `${lc?.contest_count ?? 0} contests`,
      title: lc?.most_correct?.[0]?.name || 'LeetCode',
      sub: lc?.most_correct?.[0] ? `@${lc.most_correct[0].handle} · Click to open profile` : 'Weekly and Biweekly',
      bgA: '#231908', bgB: '#3f2c0d', accent: '#fbbf24',
      userName: lc?.most_correct?.[0]?.name,
    },
    {
      badge: 'CODEFORCES · RATING GAIN',
      metric: cf?.max_gain?.[0] ? `${formatSigned(cf.max_gain[0].net_delta)} points` : '0 points',
      title: cf?.max_gain?.[0]?.name || 'Top Climber',
      sub: cf?.max_gain?.[0] ? `New rating ${cf.max_gain[0].latest_rating}` : 'Codeforces rating change',
      bgA: '#0d102a', bgB: '#252a63', accent: '#818cf8',
      userName: cf?.max_gain?.[0]?.name,
    },
    {
      badge: 'CODECHEF · RATING GAIN',
      metric: cc?.max_gain?.[0] ? `${formatSigned(cc.max_gain[0].net_delta)} points` : `${cc?.contest_count ?? 0} contests`,
      title: cc?.max_gain?.[0]?.name || 'CodeChef',
      sub: cc?.max_gain?.[0] ? `New rating ${cc.max_gain[0].latest_rating}` : 'Starters and Cook-Off',
      bgA: '#27120c', bgB: '#4e2214', accent: '#fb923c',
      userName: cc?.max_gain?.[0]?.name,
    },
    {
      badge: 'ATCODER · RATING GAIN',
      metric: ac?.max_gain?.[0] ? `${formatSigned(ac.max_gain[0].net_delta)} points` : `${ac?.contest_count ?? 0} contests`,
      title: ac?.max_gain?.[0]?.name || 'AtCoder',
      sub: ac?.max_gain?.[0] ? `New rating ${ac.max_gain[0].latest_rating}` : 'Beginner and Regular contests',
      bgA: '#17102c', bgB: '#322063', accent: '#a78bfa',
      userName: ac?.max_gain?.[0]?.name,
    },
    {
      badge: 'HACKERRANK · RATING GAIN',
      metric: hr?.max_gain?.[0] ? `${formatSigned(hr.max_gain[0].net_delta)} points` : `${hr?.contest_count ?? 0} events`,
      title: hr?.max_gain?.[0]?.name || 'HackerRank',
      sub: hr?.max_gain?.[0] ? `New rating ${hr.max_gain[0].latest_rating}` : 'Algorithms rating events',
      bgA: '#081c16', bgB: '#0f3a2c', accent: '#34d399',
      userName: hr?.max_gain?.[0]?.name,
    },
    {
      badge: 'CODEFORCES · FIRST DEBUT',
      metric: cf?.first_contest?.[0] ? `${cf.first_contest[0].new_rating}` : 'Waiting',
      title: cf?.first_contest?.[0]?.name || 'Rookie Watch',
      sub: cf?.first_contest?.[0]?.contest_name || 'First rated contest',
      bgA: '#0b192c', bgB: '#163858', accent: '#7dd3fc',
      userName: cf?.first_contest?.[0]?.name,
    },
    {
      badge: 'LEETCODE · FIRST DEBUT',
      metric: lc?.first_contest?.[0] ? `${Math.round(lc.first_contest[0].new_rating)}` : 'Waiting',
      title: lc?.first_contest?.[0]?.name || 'LeetCode Rookie',
      sub: lc?.first_contest?.[0]?.contest_name || 'First weekly contest',
      bgA: '#24180a', bgB: '#4a3010', accent: '#fcd34d',
      userName: lc?.first_contest?.[0]?.name,
    },
    {
      badge: 'INACTIVE WATCH',
      metric: `${inactive.length} inactive`,
      title: inactive[0]?.name || 'Everyone Active',
      sub: inactive[0] ? `${inactive[0].weeks_mia} weeks without a contest` : 'Zero inactive coders',
      bgA: '#220911', bgB: '#481322', accent: '#fb7185',
      userName: inactive[0]?.name,
    },
    {
      badge: 'CODECHEF · FIRST DEBUT',
      metric: cc?.first_contest?.[0] ? `${cc.first_contest[0].new_rating}` : 'Waiting',
      title: cc?.first_contest?.[0]?.name || 'Starters Debut',
      sub: cc?.first_contest?.[0]?.contest_name || 'First rated contest',
      bgA: '#28130a', bgB: '#532613', accent: '#fdba74',
      userName: cc?.first_contest?.[0]?.name,
    },
    {
      badge: 'ATCODER · FIRST DEBUT',
      metric: ac?.first_contest?.[0] ? `${ac.first_contest[0].new_rating}` : 'Waiting',
      title: ac?.first_contest?.[0]?.name || 'AtCoder Debut',
      sub: ac?.first_contest?.[0]?.contest_name || 'First rated contest',
      bgA: '#16112d', bgB: '#2d235e', accent: '#c4b5fd',
      userName: ac?.first_contest?.[0]?.name,
    },
    {
      badge: 'HACKERRANK · FIRST DEBUT',
      metric: hr?.first_contest?.[0] ? `${Math.round(hr.first_contest[0].new_rating)}` : 'Waiting',
      title: hr?.first_contest?.[0]?.name || 'HackerRank Debut',
      sub: hr?.first_contest?.[0]?.contest_name || 'First rated event',
      bgA: '#081b15', bgB: '#123c2f', accent: '#6ee7b7',
      userName: hr?.first_contest?.[0]?.name,
    },
    {
      badge: 'LEETCODE · RATING GAIN',
      metric: lc?.max_gain?.[0] ? `${formatSigned(lc.max_gain[0].net_delta)} points` : '0 points',
      title: lc?.max_gain?.[0]?.name || 'LeetCode Climber',
      sub: lc?.max_gain?.[0] ? `New rating ${lc.max_gain[0].latest_rating}` : 'Weekly rating change',
      bgA: '#201809', bgB: '#45310e', accent: '#f59e0b',
      userName: lc?.max_gain?.[0]?.name,
    },
    {
      badge: 'REGISTERED ACCOUNTS',
      metric: `${data?.people?.length ?? 0} people`,
      title: 'Connected Coders',
      sub: 'Click to jump to all profiles',
      bgA: '#0a0f24', bgB: '#1a2757', accent: '#6366f1',
      fallbackHash: 'sec-roster-arc',
    },
    {
      badge: 'WEEKLY CONTESTS',
      metric: `${data?.week_contests?.length ?? 0} entries`,
      title: 'Sunday to Sunday',
      sub: 'Click to jump to platform leaders',
      bgA: '#031510', bgB: '#073327', accent: '#00ffa3',
      fallbackHash: 'sec-platform-codeforces',
    },
    {
      badge: 'INACTIVE WATCH',
      metric: inactive[1] ? `${inactive[1].weeks_mia} weeks` : '0 weeks',
      title: inactive[1]?.name || 'All Caught Up',
      sub: inactive[1]?.handles || 'No long inactive streaks',
      bgA: '#1d0810', bgB: '#3c1020', accent: '#f43f5e',
      userName: inactive[1]?.name,
    },
  ];
}

/** Spatial Hero — 16 Live CanvasTexture Cards (85% focused scale) */
export function SpatialHero({
  data,
  weekLabel,
  weeksAgo,
  onWeekChange,
  onOpenRegister,
  onLookupUser,
  lookupError,
  onClearLookupError,
  peopleCount,
  contestsCount,
}: {
  data: DashboardData | null;
  weekLabel: string;
  weeksAgo: number;
  onWeekChange: (w: number) => void;
  onOpenRegister: () => void;
  onLookupUser: (name: string) => void;
  lookupError?: string;
  onClearLookupError?: () => void;
  peopleCount: number;
  contestsCount: number;
}) {
  const [lookupName, setLookupName] = useState('');
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [suggestIdx, setSuggestIdx] = useState(-1);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const outerRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef(new THREE.Vector2(0, 0));
  const scrollRef = useRef(0);
  const texturesRef = useRef<THREE.CanvasTexture[]>([]);
  const matsRef = useRef<THREE.ShaderMaterial[]>([]);
  const meshesRef = useRef<THREE.Mesh[]>([]);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const raycasterRef = useRef(new THREE.Raycaster());
  const [heroPct, setHeroPct] = useState(0);
  const [focusedLabel, setFocusedLabel] = useState('Codeforces · Contest Solves');
  const [focusedClickable, setFocusedClickable] = useState(false);
  const [webglFailed, setWebglFailed] = useState(false);

  const specs = useMemo(() => buildHeroCards(data), [data]);
  const specsRef = useRef(specs);
  specsRef.current = specs;

  const suggestions = useMemo(() => {
    const q = lookupName.trim().toLowerCase();
    const list = data?.people ?? [];
    if (!q) return [];
    const scored = [];
    for (const p of list) {
      const uid = (p.user_id || p.name || '').trim();
      const uname = (p.username || uid).trim();
      const uidL = uid.toLowerCase();
      const unameL = uname.toLowerCase();
      let score = 0;
      if (uidL === q || unameL === q) score = 100;
      else if (uidL.startsWith(q)) score = 80;
      else if (unameL.startsWith(q)) score = 70;
      else if (uidL.includes(q)) score = 50;
      else if (unameL.includes(q)) score = 40;
      if (score > 0) {
        const linked = ['codeforces', 'leetcode', 'codechef', 'atcoder', 'hackerrank'].filter(
          (k) => Boolean(p[k as keyof typeof p])
        ).length;
        scored.push({ id: p.id, uid, uname, linked, score });
      }
    }
    scored.sort((a, b) => b.score - a.score || a.uname.localeCompare(b.uname));
    return scored.slice(0, 8);
  }, [lookupName, data?.people]);

  useEffect(() => {
    setSuggestIdx(-1);
  }, [lookupName]);

  useEffect(() => {
    const onDocDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setSuggestOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocDown);
    return () => document.removeEventListener('mousedown', onDocDown);
  }, []);

  useEffect(() => {
    const idx = Math.min(15, Math.max(0, Math.round((heroPct / 100) * 15)));
    const spec = specs[idx];
    if (spec) {
      setFocusedLabel(`${spec.badge} · ${spec.title}`);
      setFocusedClickable(Boolean(spec.userName || spec.fallbackHash));
    }
  }, [specs, heroPct]);

  useEffect(() => {
    if (!matsRef.current.length) return;
    matsRef.current.forEach((mat, idx) => {
      const nextTex = paintCardTexture(specs[idx], idx);
      const prev = texturesRef.current[idx];
      texturesRef.current[idx] = nextTex;
      mat.uniforms.uTex.value = nextTex;
      prev?.dispose();
    });
  }, [specs]);

  useEffect(() => {
    const updateScroll = () => {
      const el = outerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const travel = Math.max(1, el.offsetHeight - window.innerHeight);
      const p = Math.min(1, Math.max(0, -rect.top / travel));
      scrollRef.current = p;
      setHeroPct(Math.round(p * 100));
    };
    updateScroll();
    window.addEventListener('scroll', updateScroll, { passive: true });
    window.addEventListener('resize', updateScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', updateScroll);
      window.removeEventListener('resize', updateScroll);
    };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let renderer: THREE.WebGLRenderer | null = null;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch {
      setWebglFailed(true);
      return;
    }
    const w = Math.max(1, stage.clientWidth || window.innerWidth);
    const h = Math.max(1, stage.clientHeight || window.innerHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.25));
    renderer.setSize(w, h);
    stage.appendChild(renderer.domElement);

    const onContextLost = (e: Event) => {
      e.preventDefault();
      setWebglFailed(true);
    };
    const onContextRestored = () => setWebglFailed(false);
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', onContextRestored);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    camera.position.set(0, 0.35, 9.2);

    const cardCount = 16;
    const cardGeo = new THREE.PlaneGeometry(1.65, 2.25, 18, 24);
    const cards: {
      mesh: THREE.Mesh;
      mat: THREE.ShaderMaterial;
      baseX: number;
      baseY: number;
      baseZ: number;
      baseRX: number;
      baseRY: number;
      floatOffset: number;
      floatSpeed: number;
    }[] = [];
    const createdTextures: THREE.CanvasTexture[] = [];
    const createdMats: THREE.ShaderMaterial[] = [];

    for (let i = 0; i < cardCount; i++) {
      const angle = (i / cardCount) * Math.PI * 2;
      const ring = 2.65 + (i % 3) * 1.45;
      const baseX = Math.cos(angle) * ring * 1.42;
      const baseY = Math.sin(angle) * ring * 0.72;
      const baseZ = ((i % 5) - 2) * 1.1;
      const baseRX = Math.sin(angle) * 0.22;
      const baseRY = -Math.cos(angle) * 0.30;

      const tex = paintCardTexture(specsRef.current[i], i);
      createdTextures.push(tex);
      const mat = new THREE.ShaderMaterial({
        vertexShader: CARD_VS,
        fragmentShader: CARD_FS,
        transparent: true,
        side: THREE.DoubleSide,
        uniforms: {
          uTime: { value: 0 },
          uDisplace: { value: reduced ? 0 : 0.32 },
          uMouse: { value: new THREE.Vector2(0, 0) },
          uTex: { value: tex },
          uFresnel: { value: 2.8 },
          uFocus: { value: 0 },
        },
      });
      createdMats.push(mat);
      const mesh = new THREE.Mesh(cardGeo, mat);
      mesh.position.set(baseX, baseY, baseZ);
      mesh.rotation.set(baseRX, baseRY, 0);
      mesh.userData = { cardIndex: i };
      scene.add(mesh);
      cards.push({ mesh, mat, baseX, baseY, baseZ, baseRX, baseRY, floatOffset: i * 0.55, floatSpeed: 0.52 + (i % 4) * 0.18 });
    }
    texturesRef.current = createdTextures;
    matsRef.current = createdMats;
    meshesRef.current = cards.map((c) => c.mesh);
    cameraRef.current = camera;

    let raf = 0;
    let inView = true;
    let disposed = false;
    let smoothScroll = 0;
    const smoothMouse = new THREE.Vector2(0, 0);
    const start = performance.now();

    const renderFrame = () => {
      if (disposed || !renderer) return;
      const t = reduced ? 0 : (performance.now() - start) * 0.001;
      if (reduced) {
        smoothMouse.set(0, 0);
      } else {
        smoothMouse.lerp(mouseRef.current, 0.1);
      }
      smoothScroll += (scrollRef.current - smoothScroll) * (reduced ? 1 : 0.22);

      const scrollEngage = THREE.MathUtils.smoothstep(smoothScroll, 0.0, 0.06);
      const seqNorm = THREE.MathUtils.clamp((smoothScroll - 0.06) / 0.92, 0, 1);
      const focusIdx = seqNorm * (cardCount - 1);

      // Fit the focused 3D card cleanly inside narrow portrait phones/tablets; keep desktop framing untouched.
      const aspect = Math.max(0.32, camera.aspect);
      const isPortrait = aspect < 1.0;
      const isNarrow = aspect < 1.25;
      const halfTanFov = Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5));
      const minFitDist = (1.65 / (2 * halfTanFov * aspect)) / (isPortrait ? 0.60 : 0.78);
      const focusX = isPortrait ? 0 : isNarrow ? 0.45 : 0.85;
      const focusY = isPortrait ? -0.18 : 0;
      const focusZ = isPortrait ? Math.min(5.15, camera.position.z - minFitDist) : isNarrow ? Math.min(5.15, camera.position.z - minFitDist * 0.88) : 5.15;
      const spreadX = isPortrait ? 0.52 : isNarrow ? 0.78 : 1.0;
      const focusScaleMul = isPortrait ? 0.8 : 1.0;

      for (let i = 0; i < cards.length; i++) {
        const c = cards[i];
        const d = i - focusIdx;
        const focus = scrollEngage * Math.exp(-(d * d) * 2.4);
        const centerPull = THREE.MathUtils.smoothstep(scrollEngage * Math.exp(-(d * d) * 1.4), 0.15, 0.72);

        const baseTx = c.baseX * spreadX + smoothMouse.x * 0.9 * spreadX * (1 - scrollEngage * 0.7);
        const baseTy = c.baseY + smoothMouse.y * 0.65 * (1 - scrollEngage * 0.7);
        const baseTz = c.baseZ + Math.sin(t * c.floatSpeed + c.floatOffset) * 0.4 - scrollEngage * (1 - focus) * 1.4;

        const tx = THREE.MathUtils.lerp(baseTx, focusX, centerPull);
        const ty = THREE.MathUtils.lerp(baseTy, focusY, centerPull);
        const tz = THREE.MathUtils.lerp(baseTz, focusZ - Math.abs(d) * 0.45, centerPull);
        const targetRX = THREE.MathUtils.lerp(c.baseRX + smoothMouse.y * 0.2, 0, centerPull);
        const targetRY = THREE.MathUtils.lerp(c.baseRY + smoothMouse.x * 0.2, Math.sin(t * 0.7 + i) * 0.1 * focus, centerPull);
        // 85% of previous max focused card enlargement (1.16 * 0.85 ≈ 0.986)
        const targetScale = ((1 + centerPull * 0.16) * (1 - centerPull * 0.15) - scrollEngage * (1 - centerPull) * 0.16) * (isPortrait ? THREE.MathUtils.lerp(0.82, focusScaleMul, centerPull) : 1);

        const lerpFactor = reduced ? 1 : scrollEngage > 0.05 ? 0.3 : 0.07;
        c.mesh.position.x += (tx - c.mesh.position.x) * lerpFactor;
        c.mesh.position.y += (ty - c.mesh.position.y) * lerpFactor;
        c.mesh.position.z += (tz - c.mesh.position.z) * lerpFactor;
        c.mesh.rotation.x += (targetRX - c.mesh.rotation.x) * lerpFactor;
        c.mesh.rotation.y += (targetRY - c.mesh.rotation.y) * lerpFactor;
        c.mesh.scale.setScalar(c.mesh.scale.x + (targetScale - c.mesh.scale.x) * lerpFactor);
        c.mesh.renderOrder = focus > 0.45 ? 20 : i;

        c.mat.uniforms.uTime.value = t;
        c.mat.uniforms.uDisplace.value = (reduced ? 0 : 0.32) * (1 - focus * 0.85);
        c.mat.uniforms.uMouse.value.copy(smoothMouse);
        c.mat.uniforms.uFocus.value = focus;
      }

      const camTargetX = reduced ? 0 : smoothMouse.x * 1.2 * (1 - scrollEngage * 0.75);
      const camTargetY = reduced ? 0.35 : 0.35 * (1 - scrollEngage * 0.75) + smoothMouse.y * 0.8 * (1 - scrollEngage * 0.75);
      camera.position.x += (camTargetX - camera.position.x) * (reduced ? 1 : 0.06);
      camera.position.y += (camTargetY - camera.position.y) * (reduced ? 1 : 0.06);
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
    };

    const tick = () => {
      raf = 0;
      if (disposed || !inView || document.hidden || document.body.style.overflow === 'hidden') return;
      renderFrame();
      if (!reduced) raf = requestAnimationFrame(tick);
    };

    const ensureLoop = () => {
      if (disposed || !inView || document.hidden) return;
      if (reduced) {
        renderFrame();
      } else if (!raf) {
        raf = requestAnimationFrame(tick);
      }
    };

    const onResize = () => {
      if (disposed || !stage || !renderer) return;
      const nw = Math.max(1, stage.clientWidth || window.innerWidth);
      const nh = Math.max(1, stage.clientHeight || window.innerHeight);
      camera.aspect = nw / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(nw, nh);
      ensureLoop();
    };
    const onVisibility = () => {
      if (document.hidden) {
        if (raf) { cancelAnimationFrame(raf); raf = 0; }
      } else {
        ensureLoop();
      }
    };
    const io =
      typeof IntersectionObserver !== 'undefined' && outerRef.current
        ? new IntersectionObserver(
            (entries) => {
              inView = entries[0]?.isIntersecting ?? true;
              if (!inView && raf) {
                cancelAnimationFrame(raf);
                raf = 0;
              } else if (inView) {
                ensureLoop();
              }
            },
            { threshold: 0.01 }
          )
        : null;
    if (io && outerRef.current) io.observe(outerRef.current);

    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', ensureLoop, { passive: true });
    document.addEventListener('visibilitychange', onVisibility);
    ensureLoop();

    return () => {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      io?.disconnect();
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', ensureLoop);
      document.removeEventListener('visibilitychange', onVisibility);
      renderer?.domElement.removeEventListener('webglcontextlost', onContextLost);
      renderer?.domElement.removeEventListener('webglcontextrestored', onContextRestored);
      cardGeo.dispose();
      texturesRef.current.forEach((tx) => tx.dispose());
      createdMats.forEach((m) => m.dispose());
      texturesRef.current = [];
      matsRef.current = [];
      meshesRef.current = [];
      cameraRef.current = null;
      renderer?.dispose();
      if (renderer?.domElement && stage.contains(renderer.domElement)) {
        stage.removeChild(renderer.domElement);
      }
    };
  }, []);

  const weekOptions = [
    { w: 0, label: 'This Week' },
    { w: 1, label: 'Last Week' },
    { w: 2, label: '2 Weeks Ago' },
    { w: 3, label: '3 Weeks Ago' },
    { w: 4, label: '4 Weeks Ago' },
  ];

  const hitCardSpec = (clientX: number, clientY: number, el: HTMLElement): HeroCardSpec | null => {
    const cam = cameraRef.current;
    const meshes = meshesRef.current;
    if (!cam || !meshes.length) return null;
    const r = el.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((clientX - r.left) / Math.max(1, r.width)) * 2 - 1,
      -(((clientY - r.top) / Math.max(1, r.height)) * 2 - 1)
    );
    raycasterRef.current.setFromCamera(ndc, cam);
    const hits = raycasterRef.current.intersectObjects(meshes, false);
    if (!hits.length) return null;
    hits.sort((a, b) => (b.object.renderOrder - a.object.renderOrder) || (a.distance - b.distance));
    const idx = hits[0].object.userData?.cardIndex;
    if (typeof idx !== 'number') return null;
    return specsRef.current[idx] ?? null;
  };

  return (
    <section
      ref={outerRef}
      className="relative w-full min-h-[260vh] bg-[#06070A] text-white"
      onMouseMove={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        mouseRef.current.set(
          ((e.clientX - r.left) / r.width) * 2 - 1,
          -(((e.clientY - r.top) / r.height) * 2 - 1)
        );
      }}
    >
      <div
        className="sticky top-0 h-screen min-h-[600px] w-full overflow-hidden flex flex-col justify-between"
        onMouseMove={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, input, form, a, [role="tab"]')) {
            e.currentTarget.style.cursor = '';
            return;
          }
          const spec = hitCardSpec(e.clientX, e.clientY, e.currentTarget);
          e.currentTarget.style.cursor = spec && (spec.userName || spec.fallbackHash) ? 'pointer' : '';
        }}
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.closest('button, input, form, a, [role="tab"]')) return;
          const spec = hitCardSpec(e.clientX, e.clientY, e.currentTarget);
          if (spec?.userName) {
            onLookupUser(spec.userName);
          } else if (spec?.fallbackHash) {
            document.getElementById(spec.fallbackHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }
        }}
      >
        <div ref={stageRef} className="pointer-events-none absolute inset-0 opacity-95" aria-hidden="true" />
        <div
          className="pointer-events-none absolute inset-0"
          style={{ background: 'radial-gradient(circle at 60% 50%, transparent 45%, rgba(6,7,10,0.72) 100%)' }}
          aria-hidden="true"
        />

        <div className="relative z-20 w-full bg-[#06070A]/80 backdrop-blur-sm border-b border-white/10">
          <div className="max-w-7xl w-full mx-auto pl-3 sm:pl-8 pr-14 sm:pr-[76px] min-h-[56px] sm:h-16 py-2 sm:py-0 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2 sm:gap-3 min-w-0">
              <span className="font-mono text-[10px] sm:text-[11px] font-bold uppercase tracking-[0.14em] sm:tracking-[0.2em] text-[#818cf8] truncate">
                Competitive Programming Index
              </span>
              {heroPct > 4 ? (
                focusedClickable ? (
                  <button
                    type="button"
                    onClick={() => {
                      const idx = Math.min(15, Math.max(0, Math.round((heroPct / 100) * 15)));
                      const spec = specsRef.current[idx];
                      if (spec?.userName) onLookupUser(spec.userName);
                      else if (spec?.fallbackHash) document.getElementById(spec.fallbackHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className="hidden md:inline font-mono text-[11px] text-indigo-300/85 cursor-pointer bg-transparent border-none p-0 truncate"
                  >
                    {focusedLabel}
                  </button>
                ) : (
                  <span className="hidden md:inline font-mono text-[11px] text-indigo-300/70 truncate">
                    {focusedLabel}
                  </span>
                )
              ) : (
                <span className="hidden md:inline font-mono text-[11px] text-indigo-300/80 whitespace-nowrap">
                  Scroll Depth {heroPct}%
                </span>
              )}
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2 sm:gap-2.5 w-full sm:w-auto shrink-0">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const picked = suggestIdx >= 0 && suggestions[suggestIdx] ? suggestions[suggestIdx].uid : lookupName.trim();
                  if (picked) {
                    setSuggestOpen(false);
                    onLookupUser(picked);
                  }
                }}
                className="flex items-center gap-1.5 flex-1 sm:flex-none min-w-0"
              >
                <div ref={searchBoxRef} className="relative flex-1 sm:flex-none min-w-0">
                  <Search className="w-3.5 h-3.5 text-indigo-300/80 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    value={lookupName}
                    autoComplete="off"
                    role="combobox"
                    aria-expanded={suggestOpen && suggestions.length > 0}
                    aria-autocomplete="list"
                    aria-controls="hero-search-suggestions"
                    onFocus={() => setSuggestOpen(true)}
                    onChange={(e) => {
                      setLookupName(e.target.value);
                      setSuggestOpen(true);
                      if (lookupError) onClearLookupError?.();
                    }}
                    onKeyDown={(e) => {
                      if (!suggestions.length) return;
                      if (e.key === 'ArrowDown') {
                        e.preventDefault();
                        setSuggestOpen(true);
                        setSuggestIdx((i) => (i + 1) % suggestions.length);
                      } else if (e.key === 'ArrowUp') {
                        e.preventDefault();
                        setSuggestIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
                      } else if (e.key === 'Escape') {
                        setSuggestOpen(false);
                        setSuggestIdx(-1);
                      }
                    }}
                    placeholder="Search ID or Username"
                    aria-label="Open private profile by unique ID or Username"
                    aria-describedby={lookupError ? 'hero-lookup-err' : undefined}
                    className="w-full min-w-0 sm:w-60 pl-8 pr-2 py-1.5 sm:py-2 rounded-xl bg-black/70 border border-indigo-400/35 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-[#00FFA3]"
                  />
                  {suggestOpen && lookupName.trim().length > 0 && (
                    <ul
                      id="hero-search-suggestions"
                      role="listbox"
                      className="absolute left-0 right-0 mt-1.5 z-50 rounded-xl border border-indigo-400/40 bg-[#090d1b]/96 backdrop-blur-md shadow-2xl overflow-hidden max-h-64 overflow-y-auto"
                    >
                      {suggestions.length > 0 ? (
                        suggestions.map((s, idx) => (
                          <li key={s.id} role="option" aria-selected={idx === suggestIdx}>
                            <button
                              type="button"
                              onMouseDown={(e) => e.preventDefault()}
                              onClick={() => {
                                setLookupName(s.uid);
                                setSuggestOpen(false);
                                onLookupUser(s.uid);
                              }}
                              className={`w-full px-3 py-2 flex items-center justify-between gap-2 text-left cursor-pointer border-b border-white/5 last:border-b-0 ${
                                idx === suggestIdx ? 'bg-indigo-500/30 text-white' : 'text-slate-200 hover:bg-indigo-500/20'
                              }`}
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-bold truncate text-white">{s.uname}</div>
                                <div className="font-mono text-[10px] text-indigo-300 truncate">ID: {s.uid}</div>
                              </div>
                              <span className="shrink-0 font-mono text-[10px] text-slate-400">
                                {s.linked}/5
                              </span>
                            </button>
                          </li>
                        ))
                      ) : (
                        <li className="px-3 py-2.5 text-[11px] font-mono text-slate-400">
                          No matching ID or Username
                        </li>
                      )}
                    </ul>
                  )}
                </div>
                <SpatialFluxButton type="submit" tone="ghost" className="px-2.5 sm:px-3 py-1.5 sm:py-2 text-xs">
                  Open
                </SpatialFluxButton>
              </form>
              {lookupError && (
                <span id="hero-lookup-err" role="alert" className="text-[11px] font-mono text-rose-300">
                  {lookupError}
                </span>
              )}
              <SpatialFluxButton
                tone="mercury"
                onClick={onOpenRegister}
                className="px-2.5 sm:px-4 py-1.5 sm:py-2 text-[11px] sm:text-xs shrink-0"
              >
                <Plus className="w-4 h-4 stroke-[2.75]" />
                <span>Register</span>
              </SpatialFluxButton>
            </div>
          </div>
        </div>

        {/* Front-page-only compact credit box on the right */}
        <div className="relative z-10 max-w-7xl w-full mx-auto px-3 sm:px-8 pt-2.5 flex justify-end pointer-events-none">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-[#090d1b]/88 border border-indigo-400/40 backdrop-blur-md shadow-lg">
            <span className="w-1.5 h-1.5 rounded-full bg-[#00FFA3]" aria-hidden="true" />
            <span className="font-mono text-[10px] sm:text-[11px] font-black uppercase tracking-[0.22em] text-[#e0e7ff]">
              MADE BY FESTINFO
            </span>
          </div>
        </div>

        <div className="relative z-10 max-w-7xl w-full mx-auto px-3 sm:px-8 mt-2 mb-auto lg:my-auto pointer-events-none">
          <div className="max-w-xl bg-[#06070A]/72 backdrop-blur-[3px] p-3 sm:p-5 lg:p-6 rounded-2xl border border-white/10 pointer-events-auto">
            <h1 className="text-[clamp(1.55rem,4.6vw,4rem)] font-black tracking-tight leading-[0.98] pointer-events-auto">
              <TurbulenceText intensity={22}>
                Weekly Contest <span className="text-[#818cf8]">Leaderboard</span>
              </TurbulenceText>
            </h1>
            <p className="mt-1.5 sm:mt-2.5 text-[11px] sm:text-sm lg:text-base text-slate-200 leading-snug sm:leading-relaxed">
              Scroll to bring each live card — contest problems solved, first-contest debuts, rating gains, and inactive streaks —
              to the center.
            </p>
            {webglFailed && (
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-2">
                {specs.slice(0, 6).map((s, idx) => (
                  <button
                    key={`${s.badge}-${idx}`}
                    type="button"
                    onClick={() => {
                      if (s.userName) onLookupUser(s.userName);
                      else if (s.fallbackHash) document.getElementById(s.fallbackHash)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                    className={`text-left p-2.5 rounded-xl border border-white/15 bg-black/50 ${
                      s.userName || s.fallbackHash ? 'cursor-pointer' : 'cursor-default'
                    }`}
                  >
                    <div className="font-mono text-[9px] uppercase tracking-wider" style={{ color: s.accent }}>{s.badge}</div>
                    <div className="text-xs font-bold text-white truncate">{s.title} · {s.metric}</div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="relative z-10 w-full bg-[#06070A]/78 backdrop-blur-sm border-t border-white/10">
          <div className="max-w-7xl w-full mx-auto px-3 sm:px-8 pb-4 sm:pb-6 pt-3 sm:pt-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2" role="tablist" aria-label="Select week">
              {weekOptions.map((o) => {
                const active = weeksAgo === o.w;
                return (
                  <SpatialFluxButton
                    key={o.w}
                    role="tab"
                    ariaSelected={active}
                    active={active}
                    tone={active ? 'emerald' : 'ghost'}
                    onClick={() => onWeekChange(o.w)}
                    className="px-3 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs"
                  >
                    {o.label}
                  </SpatialFluxButton>
                );
              })}
              <span className="font-mono text-xs sm:text-sm font-bold text-[#00FFA3] ml-1">{weekLabel}</span>
            </div>
            <div className="font-mono text-[11px] sm:text-xs text-slate-300">
              {peopleCount} {peopleCount === 1 ? 'Registered Person' : 'Registered People'} · {contestsCount} {contestsCount === 1 ? 'Contest Entry' : 'Contest Entries'} · Auto-updates every 5 minutes
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
