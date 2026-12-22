import {
  useRef,
  useEffect,
  useState,
  useCallback,
} from 'react';
import * as THREE from 'three';
import { useInteractionMode, useScrollProgress } from '../lib/interaction/modeContext';

const VERTEX_SHADER = `
  varying vec2 vUv;
  varying vec3 vPosition;
  varying float vElevation;
  varying float vRidge;
  varying float vShock;
  uniform float uTime;
  uniform float uNoiseAmp;
  uniform vec2 uMouse;
  uniform float uState;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise2d(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float amp = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += amp * noise2d(p);
      p = rot * p * 2.05 + vec2(13.7, 29.3);
      amp *= 0.5;
    }
    return v;
  }

  float ridgedFbm(vec2 p) {
    float v = 0.0;
    float amp = 0.55;
    mat2 rot = mat2(0.75, -0.66, 0.66, 0.75);
    for (int i = 0; i < 4; i++) {
      float n = 1.0 - abs(noise2d(p) * 2.0 - 1.0);
      v += amp * n * n;
      p = rot * p * 2.12 + vec2(7.3, 19.1);
      amp *= 0.5;
    }
    return v;
  }

  void main() {
    vUv = uv;
    vec3 pos = position;
    vec2 flow = vec2(uTime * 0.22, -uTime * 0.16);
    float base = fbm(pos.xz * 0.18 + flow);
    float ridge = ridgedFbm(pos.xz * 0.15 - flow * 0.75 + uState * 0.45);
    float terraces = floor(base * 9.0) / 9.0;

    float tNorm = clamp(uState / 3.0, 0.0, 1.0);
    float morph = mix(mix(base, terraces, smoothstep(0.3, 1.2, uState)), ridge * 1.15, smoothstep(1.2, 2.7, uState));
    float heightScale = mix(2.1, 5.1, tNorm);
    float radial = length(pos.xz);
    float bowl = 1.0 - smoothstep(10.0, 19.5, radial);

    float shockPhase = fract(uTime * 0.28 + tNorm * 0.9) * 22.0;
    float shock = exp(-pow(radial - shockPhase, 2.0) * 0.26) * (1.0 - shockPhase / 26.0);
    float wave = sin(pos.x * 0.38 + uTime * 1.35) * cos(pos.z * 0.34 - uTime * 1.1) * (0.45 + tNorm * 0.4);

    pos.y += ((morph - 0.32) * heightScale + wave + shock * 1.85) * uNoiseAmp * (0.35 + 0.65 * bowl);

    float dist = length(pos.xz - uMouse * 8.5);
    float mousePulse = exp(-dist * 0.24) * 1.65 * uNoiseAmp * (0.6 + 0.4 * sin(uTime * 3.0 - dist * 1.2));
    pos.y += mousePulse;

    // Subtle dramatic uplift toward the far horizon for depth
    pos.y += smoothstep(4.0, 17.0, -pos.z) * 1.35 * tNorm;

    vPosition = pos;
    vElevation = pos.y;
    vRidge = clamp(ridge, 0.0, 1.0);
    vShock = clamp(shock + mousePulse * 0.45, 0.0, 1.0);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
  }
`;

const FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying vec3 vPosition;
  varying float vElevation;
  varying float vRidge;
  varying float vShock;
  uniform float uTime;
  uniform float uState;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  uniform vec3 uAccent;
  uniform vec3 uAccentHot;

  void main() {
    float tNorm = clamp(uState / 3.0, 0.0, 1.0);
    float elevFactor = clamp(vElevation * 0.26 + 0.38, 0.0, 1.0);
    vec3 col = mix(uColorA, uColorB, smoothstep(0.08, 0.92, elevFactor));

    // Dual-frequency laser grid (major + crisp minor subdivisions)
    vec2 gMinor = abs(fract(vUv * 48.0 - 0.5) - 0.5);
    float minor = 1.0 - smoothstep(0.025, 0.065, min(gMinor.x, gMinor.y));
    vec2 gMajor = abs(fract(vUv * 12.0 - 0.5) - 0.5);
    float major = 1.0 - smoothstep(0.015, 0.055, min(gMajor.x, gMajor.y));

    // Sharp glowing topographic contour rings
    float c1 = smoothstep(0.84, 0.99, abs(sin(vElevation * 5.2 - uTime * 0.65)));
    float c2 = smoothstep(0.92, 0.998, abs(sin(vElevation * 11.5)));

    // Sweeping radar scanline band across terrain depth
    float scanPos = mod(uTime * 7.0 + tNorm * 14.0, 38.0) - 19.0;
    float scan = exp(-pow(vPosition.z - scanPos, 2.0) * 0.45);
    float scan2 = exp(-pow(vPosition.x + scanPos * 0.8, 2.0) * 0.16) * 0.45;

    // Hot emissive energy along high peaks, ridges, and shockwave rings
    float peakGlow = smoothstep(0.55, 1.0, elevFactor) * (0.45 + vRidge * 0.75);
    col += uAccent * (minor * 0.34 + major * 0.82 + c1 * 0.68);
    col += mix(uAccent, uAccentHot, 0.65) * (c2 * 0.55 + peakGlow * 0.72 + (scan + scan2) * 0.85 + vShock * 1.15);

    // Distance & edge atmospheric fog falloff
    float radialFade = 1.0 - smoothstep(0.30, 0.50, length(vUv - vec2(0.5)));
    float alpha = clamp(radialFade * (0.72 + elevFactor * 0.28 + major * 0.18 + scan * 0.22), 0.0, 0.98);
    gl_FragColor = vec4(col, alpha);
  }
`;

const WIRE_FRAGMENT_SHADER = `
  varying vec2 vUv;
  varying float vElevation;
  varying float vShock;
  uniform vec3 uAccent;
  uniform vec3 uAccentHot;
  uniform float uTime;

  void main() {
    float elev = clamp(vElevation * 0.25 + 0.38, 0.0, 1.0);
    float pulse = 0.55 + 0.45 * sin(vElevation * 2.2 - uTime * 2.4);
    float radialFade = 1.0 - smoothstep(0.26, 0.49, length(vUv - vec2(0.5)));
    vec3 col = mix(uAccent, uAccentHot, smoothstep(0.5, 1.0, elev) * 0.7 + vShock * 0.5);
    float alpha = radialFade * (0.18 + elev * 0.42 * pulse + vShock * 0.38);
    gl_FragColor = vec4(col, alpha);
  }
`;

const PALETTES = [
  { accent: '#60a5fa', hot: '#7dd3fc', colorA: 0x050a18, colorB: 0x1d4ed8, accentHex: 0x60a5fa, hotHex: 0x38f9ff },
  { accent: '#2dd4bf', hot: '#5eead4', colorA: 0x031918, colorB: 0x0d9488, accentHex: 0x2dd4bf, hotHex: 0x5eead4 },
  { accent: '#a78bfa', hot: '#f0abfc', colorA: 0x110524, colorB: 0x7c3aed, accentHex: 0xa78bfa, hotHex: 0xe879f9 },
  { accent: '#f472b6', hot: '#fde047', colorA: 0x1c0416, colorB: 0xdb2777, accentHex: 0xf472b6, hotHex: 0xfb7185 },
] as const;

export interface LeaderScene376 {
  id: string;
  label: string;
  stat: string;
  detail: string;
}

const DEFAULT_SCENES: LeaderScene376[] = [
  { id: '01', label: 'Weekly Rank 1', stat: 'No contests yet', detail: 'Waiting for rated contest entries this week.' },
];

export default function COMP376GlobalLeaders({
  className = '',
  heading = 'Global Top 3',
  subtitle = 'Top 3 overall coders ranked by combined weekly rating gain across all rated contests.',
  scenes,
  onSelectScene,
  eyebrow,
  statsSlot,
  overlaySlot,
}: {
  className?: string;
  heading?: string;
  subtitle?: string;
  scenes?: LeaderScene376[];
  onSelectScene?: (idx: number) => void;
  eyebrow?: string;
  statsSlot?: React.ReactNode;
  overlaySlot?: React.ReactNode;
} = {}) {
  const activeScenes = scenes?.length ? scenes : DEFAULT_SCENES;
  const interactionMode = useInteractionMode();
  const isScrollMode = interactionMode === 'scroll';
  const scrollWrapRef = useRef<HTMLDivElement>(null);
  const scrollProgress = useScrollProgress(scrollWrapRef, isScrollMode);

  const containerRef = useRef<HTMLElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rafRef = useRef<number>(0);
  const targetMouse = useRef({ x: 0, y: 0 });
  const smoothMouse = useRef({ x: 0, y: 0 });

  const [state, setState] = useState(0);
  const [error, setError] = useState(false);

  const stateRef = useRef(0);
  const smoothStateRef = useRef(0);
  const reducedRef = useRef(false);
  const isScrollRef = useRef(isScrollMode);
  const scrollProgressRef = useRef(0);
  const scenesLenRef = useRef(activeScenes.length);
  const kickFrameRef = useRef<() => void>(() => {});

  isScrollRef.current = isScrollMode;
  scrollProgressRef.current = scrollProgress;
  scenesLenRef.current = activeScenes.length;

  useEffect(() => {
    kickFrameRef.current();
  }, [scrollProgress, state]);

  useEffect(() => {
    if (!isScrollMode) return;
    // Complete all 4 state transitions by 78% scroll so the final color stays visible before exiting
    const paced = Math.min(1, scrollProgress / 0.78);
    const idx = Math.min(activeScenes.length - 1, Math.floor(paced * activeScenes.length));
    setState((prev) => (prev === idx ? prev : idx));
  }, [isScrollMode, scrollProgress, activeScenes.length]);

  useEffect(() => {
    stateRef.current = Math.min(state, activeScenes.length - 1);
  }, [state, activeScenes.length]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => {
      reducedRef.current = mq.matches;
      kickFrameRef.current();
    };
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    setError(false);

    let disposed = false;
    let scene: THREE.Scene | null = null;
    let camera: THREE.PerspectiveCamera | null = null;
    let renderer: THREE.WebGLRenderer | null = null;
    let ro: ResizeObserver | null = null;

    try {
      const width = container.clientWidth || 960;
      const height = container.clientHeight || 680;

      scene = new THREE.Scene();
      scene.fog = new THREE.FogExp2(0x03050a, 0.022);

      camera = new THREE.PerspectiveCamera(44, width / height, 0.1, 140);
      camera.position.set(0, 7.6, 15.2);
      camera.lookAt(0, 0, 0);

      renderer = new THREE.WebGLRenderer({
        canvas,
        antialias: true,
        alpha: true,
        powerPreference: 'high-performance',
      });
      renderer.setSize(width, height, false);
      renderer.setPixelRatio(1);
      renderer.setClearColor(0x03050a, 1);

      const group = new THREE.Group();
      const geometry = new THREE.PlaneGeometry(34, 34, 108, 108);
      geometry.rotateX(-Math.PI / 2);

      const targetColorA = new THREE.Color(PALETTES[0].colorA);
      const targetColorB = new THREE.Color(PALETTES[0].colorB);
      const targetAccent = new THREE.Color(PALETTES[0].accentHex);
      const targetHot = new THREE.Color(PALETTES[0].hotHex);
      const tmpColorA = new THREE.Color();
      const tmpColorB = new THREE.Color();
      const tmpAccent = new THREE.Color();
      const tmpHot = new THREE.Color();

      const uniforms: Record<string, THREE.IUniform> = {
        uTime: { value: 0 },
        uNoiseAmp: { value: reducedRef.current ? 0.5 : 1.55 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uState: { value: 0 },
        uColorA: { value: targetColorA.clone() },
        uColorB: { value: targetColorB.clone() },
        uAccent: { value: targetAccent.clone() },
        uAccentHot: { value: targetHot.clone() },
      };

      const material = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
      });

      const mesh = new THREE.Mesh(geometry, material);
      mesh.position.y = -1.6;
      group.add(mesh);

      // Synced additive emissive wireframe hugging every peak, ridge & shockwave
      const wireGeo = new THREE.PlaneGeometry(34, 34, 48, 48);
      wireGeo.rotateX(-Math.PI / 2);
      const wireMat = new THREE.ShaderMaterial({
        uniforms,
        vertexShader: VERTEX_SHADER,
        fragmentShader: WIRE_FRAGMENT_SHADER,
        wireframe: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const wireMesh = new THREE.Mesh(wireGeo, wireMat);
      wireMesh.position.y = -1.52;
      group.add(wireMesh);

      // Monumental counter-rotating orbital horizon rings
      const ringGeoA = new THREE.TorusGeometry(11.8, 0.08, 12, 128);
      const ringMatA = new THREE.MeshBasicMaterial({
        color: targetAccent.clone(),
        transparent: true,
        opacity: 0.62,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringA = new THREE.Mesh(ringGeoA, ringMatA);
      ringA.rotation.x = Math.PI / 2.25;
      ringA.position.y = 1.6;
      group.add(ringA);

      const ringGeoB = new THREE.TorusGeometry(15.2, 0.055, 10, 128);
      const ringMatB = new THREE.MeshBasicMaterial({
        color: targetHot.clone(),
        transparent: true,
        opacity: 0.42,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const ringB = new THREE.Mesh(ringGeoB, ringMatB);
      ringB.rotation.x = -Math.PI / 2.6;
      ringB.rotation.z = 0.25;
      ringB.position.y = 2.4;
      group.add(ringB);

      // Perimeter vertical luminous energy pillars
      const pillarCount = 20;
      const pillarGeo = new THREE.BoxGeometry(0.14, 1, 0.14);
      const pillarMat = new THREE.MeshBasicMaterial({
        color: targetAccent.clone(),
        transparent: true,
        opacity: 0.36,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const pillars: Array<{ mesh: THREE.Mesh; phase: number; baseH: number }> = [];
      for (let i = 0; i < pillarCount; i++) {
        const angle = (i / pillarCount) * Math.PI * 2;
        const radius = 12.2 + (i % 3) * 1.4;
        const pm = new THREE.Mesh(pillarGeo, pillarMat);
        pm.position.set(Math.cos(angle) * radius, 0.5, Math.sin(angle) * radius);
        const baseH = 2.2 + (i % 4) * 1.25;
        group.add(pm);
        pillars.push({ mesh: pm, phase: i * 0.63, baseH });
      }

      // Layered storm of additive star-dust & rising sparks
      const pCount = 2800;
      const pGeo = new THREE.BufferGeometry();
      const positions = new Float32Array(pCount * 3);
      const colors = new Float32Array(pCount * 3);
      for (let i = 0; i < pCount; i++) {
        const spread = i < 1800 ? 38 : 22;
        positions[i * 3] = (Math.random() - 0.5) * spread;
        positions[i * 3 + 1] = Math.random() * 11.5 - 2.0;
        positions[i * 3 + 2] = (Math.random() - 0.5) * spread;
        const bright = i < 1800 ? 0.55 : 0.9;
        colors[i * 3] = bright + Math.random() * 0.35;
        colors[i * 3 + 1] = 0.72 + Math.random() * 0.28;
        colors[i * 3 + 2] = 0.95;
      }
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      pGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      const pMat = new THREE.PointsMaterial({
        size: 0.13,
        vertexColors: true,
        transparent: true,
        opacity: 0.88,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
      });
      const particles = new THREE.Points(pGeo, pMat);
      group.add(particles);

      scene.add(group);

      const handleResize = () => {
        if (!container || !camera || !renderer || disposed) return;
        const w = container.clientWidth;
        const h = container.clientHeight;
        if (w <= 0 || h <= 0) return;
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h, false);
        kickFrameRef.current();
      };

      ro = new ResizeObserver(handleResize);
      ro.observe(container);

      const start = performance.now();
      const animate = () => {
        rafRef.current = 0;
        if (disposed || !renderer || !scene || !camera) return;
        if (renderer.getContext().isContextLost()) {
          setError(true);
          return;
        }
        if (!reducedRef.current) {
          rafRef.current = requestAnimationFrame(animate);
        }

        const elapsed = reducedRef.current ? 0 : (performance.now() - start) * 0.001;
        const maxState = Math.max(1, scenesLenRef.current - 1);
        const pacedSp = isScrollRef.current ? Math.min(1, scrollProgressRef.current / 0.78) : 0;
        const targetState = isScrollRef.current ? pacedSp * maxState : stateRef.current;
        smoothStateRef.current += (targetState - smoothStateRef.current) * 0.24;

        // Continuous crossfade across all 4 palettes with zero round-step lag
        const pPos = (smoothStateRef.current / maxState) * (PALETTES.length - 1);
        const p0Idx = Math.min(PALETTES.length - 1, Math.max(0, Math.floor(pPos)));
        const p1Idx = Math.min(PALETTES.length - 1, p0Idx + 1);
        const pFrac = pPos - p0Idx;
        const p0 = PALETTES[p0Idx];
        const p1 = PALETTES[p1Idx];

        smoothMouse.current.x += (targetMouse.current.x - smoothMouse.current.x) * 0.14;
        smoothMouse.current.y += (targetMouse.current.y - smoothMouse.current.y) * 0.14;

        targetColorA.setHex(p0.colorA).lerp(tmpColorA.setHex(p1.colorA), pFrac);
        targetColorB.setHex(p0.colorB).lerp(tmpColorB.setHex(p1.colorB), pFrac);
        targetAccent.setHex(p0.accentHex).lerp(tmpAccent.setHex(p1.accentHex), pFrac);
        targetHot.setHex(p0.hotHex).lerp(tmpHot.setHex(p1.hotHex), pFrac);

        (uniforms.uColorA.value as THREE.Color).lerp(targetColorA, 0.32);
        (uniforms.uColorB.value as THREE.Color).lerp(targetColorB, 0.32);
        (uniforms.uAccent.value as THREE.Color).lerp(targetAccent, 0.34);
        (uniforms.uAccentHot.value as THREE.Color).lerp(targetHot, 0.34);
        ringMatA.color.lerp(targetAccent, 0.34);
        ringMatB.color.lerp(targetHot, 0.34);
        pillarMat.color.lerp(targetAccent, 0.34);
        pMat.color.lerp(targetHot, 0.28);

        uniforms.uTime.value = elapsed;
        uniforms.uState.value = smoothStateRef.current;
        uniforms.uNoiseAmp.value = reducedRef.current ? 0.5 : 1.55;
        (uniforms.uMouse.value as THREE.Vector2).set(smoothMouse.current.x, smoothMouse.current.y);

        if (!reducedRef.current) {
          const sp = isScrollRef.current ? scrollProgressRef.current : 0;
          const sNorm = Math.min(1, smoothStateRef.current / maxState);

          // Counter-rotating kinetic orbital rings
          ringA.rotation.z = elapsed * 0.22 + sp * Math.PI * 1.4;
          ringA.rotation.x = Math.PI / 2.25 + Math.sin(elapsed * 0.45) * 0.14 + sNorm * 0.35;
          ringA.position.y = 1.4 + Math.sin(sp * Math.PI) * 1.6;
          ringB.rotation.z = -elapsed * 0.16 - sp * Math.PI * 1.1;
          ringB.rotation.y = elapsed * 0.09 + sp * 1.2;
          ringB.position.y = 2.2 + Math.cos(sp * Math.PI * 2) * 1.1;

          // Pulsing perimeter energy beacons
          for (let i = 0; i < pillars.length; i++) {
            const pl = pillars[i];
            const h = pl.baseH * (0.55 + 0.55 * Math.sin(elapsed * 2.4 + pl.phase + sp * 8.0) + sNorm * 0.65);
            pl.mesh.scale.y = h;
            pl.mesh.position.y = h * 0.5 - 1.4;
          }

          // Layered vortex particle drift
          particles.rotation.y = elapsed * 0.06 + sp * 2.6;
          particles.rotation.x = Math.sin(elapsed * 0.15) * 0.08 + sNorm * 0.12;

          // Heavy orbital camera flight, dive & banking
          group.rotation.y = isScrollRef.current
            ? (sp - 0.5) * 1.65 + smoothMouse.current.x * 0.24
            : Math.sin(elapsed * 0.18) * 0.25 + smoothMouse.current.x * 0.28;
          group.rotation.x = isScrollRef.current
            ? 0.1 + Math.sin(sp * Math.PI) * 0.24
            : 0.08 + smoothMouse.current.y * 0.14;
          camera.position.x = isScrollRef.current
            ? Math.sin((sp - 0.5) * Math.PI) * 5.2 + smoothMouse.current.x * 1.2
            : Math.sin(elapsed * 0.22) * 2.1 + smoothMouse.current.x * 1.1;
          camera.position.y = isScrollRef.current
            ? 8.2 - Math.sin(sp * Math.PI) * 2.9 + smoothMouse.current.y * 0.8
            : 7.4 + Math.cos(elapsed * 0.25) * 0.7;
          camera.position.z = isScrollRef.current
            ? 15.8 - sp * 5.6
            : 14.8 + Math.cos(elapsed * 0.2) * 1.1;

          const targetFov = 44 + Math.sin(sp * Math.PI) * 10 + Math.abs(smoothMouse.current.x) * 2.5;
          if (Math.abs(camera.fov - targetFov) > 0.05) {
            camera.fov += (targetFov - camera.fov) * 0.08;
            camera.updateProjectionMatrix();
          }
          camera.lookAt(0, -0.15 + sNorm * 0.8, 0);
        }

        renderer.render(scene, camera);
      };
      kickFrameRef.current = () => {
        if (disposed || rafRef.current) return;
        rafRef.current = requestAnimationFrame(animate);
      };
      animate();
    } catch {
      setError(true);
    }

    return () => {
      disposed = true;
      kickFrameRef.current = () => {};
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
      ro?.disconnect();
      scene?.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh || (obj as THREE.Points).isPoints) {
          const renderable = obj as THREE.Mesh | THREE.Points;
          renderable.geometry?.dispose();
          const mat = renderable.material;
          if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
          else mat?.dispose();
        }
      });
      renderer?.dispose();
    };
  }, []);

  const handlePointerMove = useCallback((e: MouseEvent | TouchEvent) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const touch = 'touches' in e ? e.touches[0] : null;
    if ('touches' in e && !touch) return;
    const clientX = touch ? touch.clientX : (e as MouseEvent).clientX;
    const clientY = touch ? touch.clientY : (e as MouseEvent).clientY;
    targetMouse.current.x = ((clientX - rect.left) / rect.width - 0.5) * 2;
    targetMouse.current.y = (0.5 - (clientY - rect.top) / rect.height) * 2;
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    container.addEventListener('mousemove', handlePointerMove, { passive: true });
    container.addEventListener('touchmove', handlePointerMove, { passive: true });
    return () => {
      container.removeEventListener('mousemove', handlePointerMove);
      container.removeEventListener('touchmove', handlePointerMove);
    };
  }, [handlePointerMove]);

  const safeIdx = Math.min(state, activeScenes.length - 1);
  const active = activeScenes[safeIdx];
  const palette = PALETTES[safeIdx % PALETTES.length];
  const canOpen = Boolean(onSelectScene && scenes?.length);

  return (
    <div
      ref={scrollWrapRef}
      className={isScrollMode ? 'relative w-full lg:min-h-[380vh] overflow-x-clip bg-[#06080d]' : 'relative w-full'}
    >
      <section
        ref={containerRef}
        aria-label={heading}
        className={`${
          isScrollMode
            ? 'relative min-h-screen lg:sticky lg:top-0 lg:h-screen lg:min-h-[600px] w-full bg-[#06080d] text-white overflow-x-clip lg:overflow-hidden select-none'
            : 'relative w-full min-h-screen bg-[#06080d] text-white overflow-x-clip select-none'
        } ${className}`}
      >
        <canvas
          ref={canvasRef}
          className="absolute inset-0 z-0 w-full h-full block pointer-events-none"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 z-[1] pointer-events-none transition-all duration-200"
          style={{
            background: `radial-gradient(ellipse 72% 58% at 50% 52%, ${palette.accent}24 0%, transparent 62%), radial-gradient(ellipse 90% 35% at 50% 100%, ${palette.hot}26 0%, transparent 72%)`,
          }}
        />

        {error && (
          <div className="relative z-20 m-8 inline-block rounded-lg border border-sky-400/30 bg-[#0b0e14]/90 px-5 py-3 text-xs font-mono text-sky-200">
            Graphics view unavailable — displaying standings list
          </div>
        )}

        <div className="relative z-10 flex h-full min-h-screen flex-col justify-between p-5 sm:p-8 lg:p-10 pointer-events-none">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-xl">
              <div className="mb-3 h-px w-20 bg-sky-400/60" />
              <p className="text-[11px] font-mono font-bold uppercase tracking-[0.26em] text-sky-300">
                {eyebrow ?? `${heading} · Rank ${String(safeIdx + 1).padStart(2, '0')} of ${String(activeScenes.length).padStart(2, '0')}`}
              </p>
              {overlaySlot ? (
                <>
                  <h2 className="mt-1.5 text-3xl sm:text-5xl font-black tracking-tight text-white leading-none">
                    {heading}
                  </h2>
                  <p className="mt-2 text-xs sm:text-sm text-slate-200 max-w-lg leading-relaxed">
                    {subtitle}
                  </p>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!canOpen}
                    onClick={() => canOpen && onSelectScene?.(safeIdx)}
                    className={`pointer-events-auto mt-2 text-left bg-transparent border-none p-0 ${canOpen ? 'cursor-pointer' : 'cursor-default'}`}
                  >
                    <span className="block text-3xl sm:text-5xl md:text-6xl font-black tracking-tight uppercase text-white leading-none">
                      {active.label}
                    </span>
                    <span
                      className="mt-2.5 block text-lg sm:text-2xl font-mono font-bold"
                      style={{ color: palette.accent }}
                    >
                      {active.stat}
                    </span>
                  </button>
                  <p className="mt-3 text-xs sm:text-sm font-mono text-slate-200/85 leading-relaxed">
                    {active.detail}
                  </p>
                  <p className="mt-2 text-xs text-slate-300 max-w-md">
                    {subtitle}
                  </p>
                  {canOpen && (
                    <button
                      type="button"
                      onClick={() => onSelectScene?.(safeIdx)}
                      className="pointer-events-auto mt-5 inline-flex items-center gap-2 rounded-full border border-white/25 bg-[#0b101b]/80 px-5 py-2.5 text-xs font-mono font-bold uppercase tracking-widest text-white hover:bg-white/15 cursor-pointer"
                    >
                      <span>Open full profile</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  )}
                </>
              )}
            </div>

            <div className="pointer-events-auto flex flex-col sm:items-end gap-2">
              {statsSlot}
              {!overlaySlot && activeScenes.map((s, idx) => {
                const isSelected = idx === safeIdx;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      setState(idx);
                      if (canOpen) onSelectScene?.(idx);
                    }}
                    aria-pressed={isSelected}
                    className={`rounded-full border px-4 py-2 text-xs font-mono uppercase tracking-wider transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400 cursor-pointer ${
                      isSelected
                        ? 'border-white/60 bg-white/15 text-white'
                        : 'border-white/20 bg-[#0b101b]/75 text-slate-300 hover:border-white/40 hover:text-white'
                    }`}
                  >
                    {String(idx + 1).padStart(2, '0')} · {s.label} ({s.stat})
                  </button>
                );
              })}
            </div>
          </div>

          {overlaySlot && (
            <div className="relative z-20 w-full max-w-7xl mx-auto my-auto py-3 pointer-events-auto">
              {overlaySlot}
            </div>
          )}

          <div className="flex flex-wrap items-end justify-between gap-4">
            <span className="text-[11px] font-mono uppercase tracking-[0.2em] text-slate-300">
              {overlaySlot ? 'Scroll slowly to sweep across all 4 terrain states · Click any user to open profile' : `Scroll to step through the top ${activeScenes.length} coders`}
            </span>
            <div className="pointer-events-auto flex items-center gap-2">
              {overlaySlot && (
                <div className="flex items-center gap-1">
                  {activeScenes.map((s, idx) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setState(idx);
                        const wrap = scrollWrapRef.current;
                        if (wrap && isScrollMode) {
                          const travel = Math.max(1, wrap.offsetHeight - window.innerHeight);
                          const top = window.scrollY + wrap.getBoundingClientRect().top + (idx / Math.max(1, activeScenes.length - 1)) * travel;
                          window.scrollTo({ top, behavior: reducedRef.current ? 'auto' : 'smooth' });
                        }
                      }}
                      className="px-2 py-1 rounded border font-mono text-[10px] font-bold cursor-pointer"
                      style={{
                        borderColor: idx === safeIdx ? palette.accent : 'rgba(255,255,255,0.22)',
                        backgroundColor: idx === safeIdx ? palette.accent : 'rgba(11,16,27,0.9)',
                        color: idx === safeIdx ? '#06080d' : '#e2e8f0',
                      }}
                    >
                      {String(idx + 1).padStart(2, '0')}
                    </button>
                  ))}
                </div>
              )}
              <div className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-[#0b101b]/85 px-3.5 py-1.5 text-[11px] font-mono font-bold uppercase tracking-widest text-white">
                <span className="h-2 w-2 rounded-full" style={{ backgroundColor: palette.accent }} />
                {overlaySlot ? `${active.label} · ${Math.round(scrollProgress * 100)}%` : `Rank ${safeIdx + 1} of ${activeScenes.length}`}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
