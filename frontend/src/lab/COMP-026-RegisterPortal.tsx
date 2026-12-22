import React, { useEffect, useRef, useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck, Undo2, UserPlus, UserCheck } from 'lucide-react';
import { SpatialFluxButton } from '../components/SpatialFluxButton';

export interface COMP026RegisterPortalProps {
  initialTab?: 'new' | 'old';
  onClose: () => void;
  onSuccess: (message: string, updatedUserId?: string) => void;
}

interface StrandNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
  pinned: boolean;
  phase: number;
  radius: number;
}

interface Spore {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

const PLATFORMS = [
  { key: 'codeforces', label: 'Codeforces', placeholder: 'Codeforces handle' },
  { key: 'leetcode', label: 'LeetCode', placeholder: 'LeetCode handle' },
  { key: 'codechef', label: 'CodeChef', placeholder: 'CodeChef handle' },
  { key: 'atcoder', label: 'AtCoder', placeholder: 'AtCoder handle' },
  { key: 'hackerrank', label: 'HackerRank', placeholder: 'HackerRank handle' },
] as const;

type PlatKey = (typeof PLATFORMS)[number]['key'];

interface LoadedAccount {
  id: number;
  user_id: string;
  username: string;
  college: string;
  linkedin: string;
  bio: string;
  codeforces: string;
  leetcode: string;
  codechef: string;
  atcoder: string;
  hackerrank: string;
}

async function safeJson(res: Response): Promise<Record<string, unknown> | null> {
  const txt = await res.text();
  if (!txt) return null;
  try {
    const j = JSON.parse(txt);
    return j && typeof j === 'object' ? (j as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * COMP-026 — Organic Fluid Registration & Profile Edit Portal
 *
 * Adapted from COMP-026-OrganicFluidNav (Canvas 2D Verlet botanical strands,
 * luminescent spores, pointer repulsion, Deep Forest / Verdant Mint palette).
 * Two dedicated tabs: New User (create ID + Username + optional College /
 * LinkedIn / Bio + handles + 8-digit PIN) and Old User (ID + PIN auth then
 * full edit access for every field).
 */
export function COMP_026_RegisterPortal({
  initialTab = 'new',
  onClose,
  onSuccess,
}: COMP026RegisterPortalProps) {
  const [tab, setTab] = useState<'new' | 'old'>(initialTab);
  const [status, setStatus] = useState<{ text: string; err?: boolean; ok?: boolean }>({ text: '' });
  const [submitting, setSubmitting] = useState(false);

  // New User live PIN confirmation state
  const [newPin, setNewPin] = useState('');
  const [newPinConfirm, setNewPinConfirm] = useState('');

  // Old User auth + loaded editable state
  const [authId, setAuthId] = useState('');
  const [authPin, setAuthPin] = useState('');
  const [loaded, setLoaded] = useState<LoadedAccount | null>(null);
  const [editUsername, setEditUsername] = useState('');
  const [editCollege, setEditCollege] = useState('');
  const [editLinkedin, setEditLinkedin] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editHandles, setEditHandles] = useState<Record<PlatKey, string>>({
    codeforces: '',
    leetcode: '',
    codechef: '',
    atcoder: '',
    hackerrank: '',
  });

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const mouseRef = useRef({ x: -1000, y: -1000 });

  useEffect(() => {
    setTab(initialTab);
    setStatus({ text: '' });
  }, [initialTab]);

  // Body scroll lock while open
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // COMP-026 Verlet botanical strands + spores background
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let disposed = false;
    let raf = 0;
    let width = 0;
    let height = 0;
    let cachedGlow: CanvasGradient | null = null;
    const strands: Array<{ nodes: StrandNode[]; segLen: number }> = [];
    const spores: Spore[] = [];

    const buildField = (w: number, h: number) => {
      strands.length = 0;
      spores.length = 0;
      const count = Math.max(8, Math.min(14, Math.floor(w / 100)));
      const segs = 10;
      for (let s = 0; s < count; s++) {
        const nodes: StrandNode[] = [];
        const baseX = w * (0.06 + (s / Math.max(1, count - 1)) * 0.88);
        const topAnchored = s % 2 === 0;
        const span = h * (0.4 + ((s * 37) % 40) / 100);
        for (let i = 0; i < segs; i++) {
          const t = i / (segs - 1);
          const y = topAnchored ? t * span : h - t * span;
          const x = baseX + Math.sin(s * 1.1 + t * 2.5) * 32;
          nodes.push({ x, y, oldX: x, oldY: y, pinned: i === 0, phase: s * 0.7 + i * 0.35, radius: i === segs - 1 ? 3.8 : 2 });
        }
        strands.push({ nodes, segLen: span / (segs - 1) });
      }
      for (let i = 0; i < 34; i++) {
        spores.push({
          x: Math.random() * w,
          y: Math.random() * h,
          vx: (Math.random() - 0.5) * 0.35,
          vy: -0.15 - Math.random() * 0.35,
          r: 1.4 + Math.random() * 2.2,
          alpha: 0.22 + Math.random() * 0.45,
          phase: Math.random() * Math.PI * 2,
        });
      }
    };

    const resize = () => {
      if (disposed) return;
      width = Math.max(300, Math.floor(window.innerWidth));
      height = Math.max(400, Math.floor(window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const glow = ctx.createRadialGradient(width * 0.72, height * 0.4, 20, width * 0.72, height * 0.4, Math.max(width, height) * 0.6);
      glow.addColorStop(0, 'rgba(30, 88, 56, 0.46)');
      glow.addColorStop(1, 'rgba(11, 23, 18, 0)');
      cachedGlow = glow;
      buildField(width, height);
    };
    resize();
    window.addEventListener('resize', resize);
    const onMove = (e: PointerEvent) => {
      mouseRef.current = { x: e.clientX, y: e.clientY };
    };
    const onLeave = () => {
      mouseRef.current = { x: -1000, y: -1000 };
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerleave', onLeave);

    const draw = (t: number) => {
      ctx.clearRect(0, 0, width, height);
      if (cachedGlow) {
        ctx.fillStyle = cachedGlow;
        ctx.fillRect(0, 0, width, height);
      }
      for (let s = 0; s < strands.length; s++) {
        const { nodes } = strands[s];
        ctx.beginPath();
        ctx.moveTo(nodes[0].x, nodes[0].y);
        for (let i = 1; i < nodes.length - 1; i++) {
          ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, (nodes[i].x + nodes[i + 1].x) * 0.5, (nodes[i].y + nodes[i + 1].y) * 0.5);
        }
        const last = nodes[nodes.length - 1];
        ctx.lineTo(last.x, last.y);
        ctx.strokeStyle = s % 3 === 0 ? 'rgba(143, 214, 148, 0.46)' : 'rgba(92, 168, 114, 0.28)';
        ctx.lineWidth = s % 3 === 0 ? 2.1 : 1.3;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(last.x, last.y, last.radius, 0, Math.PI * 2);
        ctx.fillStyle = '#8FD694';
        ctx.fill();
      }
      for (const sp of spores) {
        const tw = 0.55 + 0.45 * Math.sin(t * 2.2 + sp.phase);
        ctx.beginPath();
        ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(143, 214, 148, ${(sp.alpha * tw).toFixed(3)})`;
        ctx.fill();
      }
    };

    if (reduced) {
      draw(0);
    } else {
      const animate = (now: number) => {
        if (disposed) return;
        const t = now * 0.001;
        const mx = mouseRef.current.x;
        const my = mouseRef.current.y;
        const repelR = Math.min(width, height) * 0.24;
        for (let s = 0; s < strands.length; s++) {
          const { nodes, segLen } = strands[s];
          const topA = s % 2 === 0;
          for (const p of nodes) {
            if (p.pinned) continue;
            const vx = (p.x - p.oldX) * 0.92;
            const vy = (p.y - p.oldY) * 0.92;
            p.oldX = p.x;
            p.oldY = p.y;
            p.x += vx + Math.sin(t * 1.4 + p.phase) * 0.4;
            p.y += vy + (topA ? 0.08 : -0.08);
            const dx = p.x - mx;
            const dy = p.y - my;
            const dist = Math.hypot(dx, dy);
            if (dist < repelR && dist > 0.01) {
              const f = ((repelR - dist) / repelR) * 2.4;
              p.x += (dx / dist) * f;
              p.y += (dy / dist) * f;
            }
          }
          for (let iter = 0; iter < 5; iter++) {
            for (let i = 0; i < nodes.length - 1; i++) {
              const a = nodes[i];
              const b = nodes[i + 1];
              const dx = b.x - a.x;
              const dy = b.y - a.y;
              const d = Math.hypot(dx, dy) || 0.001;
              const diff = (d - segLen) / d;
              if (!a.pinned) { a.x += dx * diff * 0.5; a.y += dy * diff * 0.5; }
              if (!b.pinned) { b.x -= dx * diff * 0.5; b.y -= dy * diff * 0.5; }
            }
          }
        }
        for (const sp of spores) {
          sp.x += sp.vx + Math.sin(t + sp.phase) * 0.22;
          sp.y += sp.vy;
          if (sp.y < -10) sp.y = height + 10;
          if (sp.x < -10) sp.x = width + 10;
          if (sp.x > width + 10) sp.x = -10;
        }
        draw(t);
        raf = requestAnimationFrame(animate);
      };
      raf = requestAnimationFrame(animate);
    }

    return () => {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', resize);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerleave', onLeave);
    };
  }, []);

  const handleNewSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const raw = new FormData(form);
    const body: Record<string, string> = {};
    for (const [k, v] of raw.entries()) {
      body[k] = typeof v === 'string' ? v.trim() : '';
    }
    if (!body.user_id) {
      setStatus({ text: 'Unique ID is required.', err: true });
      return;
    }
    if (!body.username) {
      setStatus({ text: 'Username is required.', err: true });
      return;
    }
    if (!/^\d{8}$/.test(body.pin || '')) {
      setStatus({ text: 'Enter an 8-digit numeric PIN (0-9 only).', err: true });
      return;
    }
    if (body.pin !== body.pin_confirm) {
      setStatus({ text: 'PIN and Retype PIN do not match. Please check both boxes.', err: true });
      return;
    }
    if (!PLATFORMS.some((p) => body[p.key])) {
      setStatus({ text: 'Enter at least one coding platform handle.', err: true });
      return;
    }
    body.name = body.user_id;
    setSubmitting(true);
    setStatus({ text: 'Verifying handles against live platforms...' });
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const out = await safeJson(res);
      if (!res.ok) {
        setStatus({ text: (typeof out?.error === 'string' && out.error) || `Registration rejected (${res.status}).`, err: true });
        return;
      }
      form.reset();
      setNewPin('');
      setNewPinConfirm('');
      onSuccess(`Registered ${body.username} (ID: ${body.user_id}). Syncing leaderboard...`, body.user_id);
    } catch {
      setStatus({ text: 'Network error while verifying handles. Please try again.', err: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLoadOldUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const uid = authId.trim();
    const pin = authPin.trim();
    if (!uid) {
      setStatus({ text: 'Enter your registered ID.', err: true });
      return;
    }
    if (!/^\d{8}$/.test(pin)) {
      setStatus({ text: 'Enter your 8-digit numeric PIN.', err: true });
      return;
    }
    setSubmitting(true);
    setStatus({ text: 'Verifying ID and PIN...' });
    try {
      const res = await fetch('/api/profile/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: uid, pin }),
      });
      const out = await safeJson(res);
      if (!res.ok || !out?.person || typeof out.person !== 'object') {
        setStatus({ text: (typeof out?.error === 'string' && out.error) || `Unable to load profile (${res.status}).`, err: true });
        return;
      }
      const p = out.person as unknown as LoadedAccount;
      setLoaded(p);
      setEditUsername(p.username || p.user_id || '');
      setEditCollege(p.college || '');
      setEditLinkedin(p.linkedin || '');
      setEditBio(p.bio || '');
      setEditHandles({
        codeforces: p.codeforces || '',
        leetcode: p.leetcode || '',
        codechef: p.codechef || '',
        atcoder: p.atcoder || '',
        hackerrank: p.hackerrank || '',
      });
      setStatus({ text: `Profile loaded for ID "${p.user_id}". Edit any field below and save.`, ok: true });
    } catch {
      setStatus({ text: 'Network error while verifying credentials.', err: true });
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveOldUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || !loaded) return;
    const uName = editUsername.trim();
    if (!uName) {
      setStatus({ text: 'Username cannot be empty.', err: true });
      return;
    }
    if (!PLATFORMS.some((p) => editHandles[p.key].trim())) {
      setStatus({ text: 'Keep at least one platform handle linked.', err: true });
      return;
    }
    setSubmitting(true);
    setStatus({ text: 'Saving changes and verifying updated handles...' });
    try {
      const res = await fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          user_id: loaded.user_id,
          pin: authPin.trim(),
          username: uName,
          college: editCollege.trim(),
          linkedin: editLinkedin.trim(),
          bio: editBio.trim(),
          codeforces: editHandles.codeforces.trim(),
          leetcode: editHandles.leetcode.trim(),
          codechef: editHandles.codechef.trim(),
          atcoder: editHandles.atcoder.trim(),
          hackerrank: editHandles.hackerrank.trim(),
        }),
      });
      const out = await safeJson(res);
      if (!res.ok) {
        setStatus({ text: (typeof out?.error === 'string' && out.error) || `Update failed (${res.status}).`, err: true });
        return;
      }
      onSuccess(`Updated profile for ${uName} (ID: ${loaded.user_id}).`, loaded.user_id);
    } catch {
      setStatus({ text: 'Network error while saving profile.', err: true });
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full px-3.5 py-2.5 rounded-xl bg-[#07110d]/85 border border-[#8FD694]/28 text-sm text-[#F5F5F0] placeholder:text-[#98B4A0]/65 focus:outline-none focus:border-[#8FD694]';
  const labelCls = 'block font-mono text-[10px] uppercase tracking-[0.18em] text-[#8FD694] mb-1';

  return (
    <div
      ref={containerRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="reg-portal-title"
      className="fixed inset-0 z-50 overflow-y-auto overflow-x-clip bg-[#0B1712] text-[#F5F5F0]"
    >
      <canvas ref={canvasRef} className="fixed inset-0 w-full h-full z-0 pointer-events-none" aria-hidden="true" />

      <div className="relative z-10 min-h-screen w-full px-4 sm:px-8 lg:px-12 py-5 sm:py-8 flex flex-col">
        {/* Top bar with Red Undo Arrow */}
        <header className="w-full max-w-5xl mx-auto flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#8FD694]/20">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Go back to leaderboard"
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-full bg-[#07110d]/85 border border-red-500/65 text-white text-xs sm:text-sm font-mono font-bold cursor-pointer disabled:opacity-50"
          >
            <Undo2 className="w-4 h-4 text-[#ef4444] stroke-[2.6]" />
            <span>Back</span>
          </button>

          <div className="text-right">
            <span className="font-mono text-[10px] uppercase tracking-[0.26em] text-[#8FD694]">
              Account Portal
            </span>
            <h2 id="reg-portal-title" className="text-xl sm:text-2xl font-serif italic font-light text-[#F5F5F0]">
              Register &amp; Manage Profile
            </h2>
          </div>
        </header>

        {/* Main 2-tab Spacious Registration / Profile Editor */}
        <div className="w-full max-w-5xl mx-auto my-auto py-6 sm:py-10 grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-start">
          {/* Left editorial column */}
          <aside className="lg:col-span-4 space-y-5">
            <div className="bg-[#12231B]/82 backdrop-blur-md border border-[#8FD694]/25 rounded-2xl p-5 sm:p-6">
              <div className="font-mono text-[10px] uppercase tracking-[0.22em] text-[#8FD694] mb-2">
                Choose Action
              </div>
              <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5" role="tablist" aria-label="Registration mode">
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'new'}
                  onClick={() => { setTab('new'); setStatus({ text: '' }); }}
                  className={`flex items-center gap-2.5 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    tab === 'new'
                      ? 'bg-[#8FD694] text-[#0B1712] border-[#8FD694] font-bold'
                      : 'bg-[#07110d]/70 text-[#DCE8DF] border-[#8FD694]/25 hover:border-[#8FD694]/60'
                  }`}
                >
                  <UserPlus className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-tight">New User</div>
                    <div className={`text-[10px] font-mono truncate ${tab === 'new' ? 'text-[#0B1712]/80' : 'text-[#8FD694]/80'}`}>
                      Create ID &amp; link handles
                    </div>
                  </div>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'old'}
                  onClick={() => { setTab('old'); setStatus({ text: '' }); }}
                  className={`flex items-center gap-2.5 px-4 py-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                    tab === 'old'
                      ? 'bg-[#8FD694] text-[#0B1712] border-[#8FD694] font-bold'
                      : 'bg-[#07110d]/70 text-[#DCE8DF] border-[#8FD694]/25 hover:border-[#8FD694]/60'
                  }`}
                >
                  <UserCheck className="w-4 h-4 shrink-0" />
                  <div className="min-w-0">
                    <div className="text-sm font-bold leading-tight">Old User</div>
                    <div className={`text-[10px] font-mono truncate ${tab === 'old' ? 'text-[#0B1712]/80' : 'text-[#8FD694]/80'}`}>
                      Sign in with ID + PIN to edit
                    </div>
                  </div>
                </button>
              </div>
              <p className="mt-4 text-xs text-[#BFCFC7] leading-relaxed">
                Your <strong>ID</strong> is unique and searchable from the top bar. Your <strong>Username</strong> is your display name shown across leaderboards. Keep your 8-digit PIN safe to edit your profile anytime.
              </p>
            </div>
          </aside>

          {/* Right large interactive form panel */}
          <section className="lg:col-span-8 bg-[#12231B]/86 backdrop-blur-md border border-[#8FD694]/28 rounded-2xl p-5 sm:p-8 shadow-2xl">
            {tab === 'new' ? (
              <form onSubmit={handleNewSubmit} className="space-y-5">
                <div className="border-b border-[#8FD694]/20 pb-3">
                  <h3 className="text-2xl sm:text-3xl font-serif italic text-[#F5F5F0]">Create New Account</h3>
                  <p className="text-xs text-[#BFCFC7] mt-1">
                    Pick a unique <strong>ID</strong>, your required <strong>Username</strong>, an 8-digit PIN, and at least one coding handle.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="new-user-id" className={labelCls}>ID (Unique, Required) *</label>
                    <input id="new-user-id" name="user_id" required maxLength={80} placeholder="e.g. lakshay or coder101" className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="new-username" className={labelCls}>Username (Required) *</label>
                    <input id="new-username" name="username" required maxLength={80} placeholder="e.g. Lakshay Dabas" className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="new-pin" className={labelCls}>8-Digit PIN (Required) *</label>
                    <input
                      id="new-pin"
                      name="pin"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{8}"
                      minLength={8}
                      maxLength={8}
                      required
                      autoComplete="new-password"
                      value={newPin}
                      placeholder="8 digits (0-9)"
                      onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      className={`${inputCls} font-mono tracking-[0.2em]`}
                    />
                  </div>
                  <div>
                    <label htmlFor="new-pin-confirm" className={labelCls}>Retype 8-Digit PIN (Required) *</label>
                    <input
                      id="new-pin-confirm"
                      name="pin_confirm"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{8}"
                      minLength={8}
                      maxLength={8}
                      required
                      autoComplete="new-password"
                      value={newPinConfirm}
                      placeholder="Retype same 8 digits"
                      onChange={(e) => setNewPinConfirm(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      className={`${inputCls} font-mono tracking-[0.2em]`}
                    />
                    {newPinConfirm.length > 0 && (
                      <p className={`mt-1 text-[11px] font-mono ${newPin === newPinConfirm && newPin.length === 8 ? 'text-[#8FD694]' : 'text-rose-300'}`}>
                        {newPin === newPinConfirm && newPin.length === 8 ? 'PINs match' : 'PINs do not match'}
                      </p>
                    )}
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="new-college" className={labelCls}>College Name (Optional)</label>
                    <input id="new-college" name="college" maxLength={100} placeholder="College Name (optional)" className={inputCls} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="new-linkedin" className={labelCls}>LinkedIn ID (Optional)</label>
                    <input id="new-linkedin" name="linkedin" maxLength={120} placeholder="LinkedIn ID or profile URL (optional)" className={inputCls} />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="new-bio" className={labelCls}>Bio (Optional)</label>
                    <textarea id="new-bio" name="bio" maxLength={400} rows={3} placeholder="Short bio, interests, or achievements (optional)" className={`${inputCls} resize-y`} />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#8FD694]/20">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#8FD694] mb-3">
                    Platform Handles (Link at least one)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {PLATFORMS.map((p) => (
                      <div key={p.key}>
                        <label htmlFor={`new-${p.key}`} className={labelCls}>{p.label}</label>
                        <input id={`new-${p.key}`} name={p.key} maxLength={60} placeholder={p.placeholder} className={inputCls} />
                      </div>
                    ))}
                  </div>
                </div>

                {status.text && (
                  <div
                    role={status.err ? 'alert' : 'status'}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono ${
                      status.err
                        ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                        : 'bg-[#07110d]/70 border-[#8FD694]/40 text-[#8FD694]'
                    }`}
                  >
                    {status.text}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-3 pt-2">
                  <SpatialFluxButton tone="ghost" disabled={submitting} onClick={onClose} className="px-4 py-2.5 text-xs">
                    Cancel
                  </SpatialFluxButton>
                  <SpatialFluxButton type="submit" tone="emerald" disabled={submitting} className="px-6 py-2.5 text-xs">
                    {submitting ? 'Verifying...' : 'Create Account & Sync'}
                  </SpatialFluxButton>
                </div>
              </form>
            ) : !loaded ? (
              <form onSubmit={handleLoadOldUser} className="space-y-5">
                <div className="border-b border-[#8FD694]/20 pb-3">
                  <h3 className="text-2xl sm:text-3xl font-serif italic text-[#F5F5F0]">Old User · Load &amp; Edit</h3>
                  <p className="text-xs text-[#BFCFC7] mt-1">
                    Enter your registered <strong>ID</strong> and 8-digit <strong>PIN</strong> to view and edit all of your saved details and platform handles.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="old-user-id" className={labelCls}>ID *</label>
                    <input
                      id="old-user-id"
                      value={authId}
                      onChange={(e) => setAuthId(e.target.value)}
                      required
                      maxLength={80}
                      placeholder="Enter your registered ID"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="old-pin" className={labelCls}>8-Digit PIN *</label>
                    <input
                      id="old-pin"
                      type="password"
                      inputMode="numeric"
                      pattern="[0-9]{8}"
                      minLength={8}
                      maxLength={8}
                      required
                      value={authPin}
                      onChange={(e) => setAuthPin(e.target.value.replace(/\D/g, '').slice(0, 8))}
                      placeholder="8 digits (0-9)"
                      className={`${inputCls} font-mono tracking-[0.2em]`}
                    />
                  </div>
                </div>

                {status.text && (
                  <div
                    role={status.err ? 'alert' : 'status'}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono ${
                      status.err
                        ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                        : 'bg-[#07110d]/70 border-[#8FD694]/40 text-[#8FD694]'
                    }`}
                  >
                    {status.text}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="inline-flex items-center gap-1.5 text-[11px] font-mono text-[#98B4A0]">
                    <ShieldCheck className="w-3.5 h-3.5 text-[#8FD694]" /> PIN verified securely on server
                  </span>
                  <SpatialFluxButton type="submit" tone="emerald" disabled={submitting} className="px-6 py-2.5 text-xs">
                    {submitting ? 'Checking...' : 'Load My Profile'}
                  </SpatialFluxButton>
                </div>
              </form>
            ) : (
              <form onSubmit={handleSaveOldUser} className="space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#8FD694]/20 pb-3">
                  <div>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-[#8FD694]">
                      <CheckCircle2 className="w-3.5 h-3.5" /> Authenticated · ID: {loaded.user_id}
                    </span>
                    <h3 className="text-2xl sm:text-3xl font-serif italic text-[#F5F5F0] mt-1">Edit Your Data</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLoaded(null);
                      setAuthPin('');
                      setStatus({ text: '' });
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#8FD694]/35 text-xs font-mono text-[#8FD694] cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" /> Switch ID
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className={labelCls}>ID (Locked)</label>
                    <input value={loaded.user_id} disabled className={`${inputCls} opacity-65 cursor-not-allowed`} />
                  </div>
                  <div>
                    <label htmlFor="edit-username" className={labelCls}>Username *</label>
                    <input
                      id="edit-username"
                      value={editUsername}
                      onChange={(e) => setEditUsername(e.target.value)}
                      required
                      maxLength={80}
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-college" className={labelCls}>College Name (Optional)</label>
                    <input
                      id="edit-college"
                      value={editCollege}
                      onChange={(e) => setEditCollege(e.target.value)}
                      maxLength={100}
                      placeholder="College Name (optional)"
                      className={inputCls}
                    />
                  </div>
                  <div>
                    <label htmlFor="edit-linkedin" className={labelCls}>LinkedIn ID (Optional)</label>
                    <input
                      id="edit-linkedin"
                      value={editLinkedin}
                      onChange={(e) => setEditLinkedin(e.target.value)}
                      maxLength={120}
                      placeholder="LinkedIn ID or URL (optional)"
                      className={inputCls}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label htmlFor="edit-bio" className={labelCls}>Bio (Optional)</label>
                    <textarea
                      id="edit-bio"
                      rows={3}
                      maxLength={400}
                      value={editBio}
                      onChange={(e) => setEditBio(e.target.value)}
                      placeholder="Short bio (optional)"
                      className={`${inputCls} resize-y`}
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-[#8FD694]/20">
                  <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#8FD694] mb-3">
                    Platform Handles (Add, change, or clear — keep at least one)
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                    {PLATFORMS.map((p) => (
                      <div key={p.key}>
                        <label htmlFor={`edit-${p.key}`} className={labelCls}>{p.label}</label>
                        <input
                          id={`edit-${p.key}`}
                          maxLength={60}
                          value={editHandles[p.key]}
                          onChange={(e) => setEditHandles((prev) => ({ ...prev, [p.key]: e.target.value }))}
                          placeholder={p.placeholder}
                          className={inputCls}
                        />
                      </div>
                    ))}
                  </div>
                </div>

                {status.text && (
                  <div
                    role={status.err ? 'alert' : 'status'}
                    className={`px-3.5 py-2.5 rounded-xl border text-xs font-mono ${
                      status.err
                        ? 'bg-rose-950/60 border-rose-400/50 text-rose-200'
                        : 'bg-[#07110d]/70 border-[#8FD694]/40 text-[#8FD694]'
                    }`}
                  >
                    {status.text}
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-3 pt-2">
                  <SpatialFluxButton tone="ghost" disabled={submitting} onClick={onClose} className="px-4 py-2.5 text-xs">
                    Cancel
                  </SpatialFluxButton>
                  <SpatialFluxButton type="submit" tone="emerald" disabled={submitting} className="px-6 py-2.5 text-xs">
                    {submitting ? 'Saving...' : 'Save All Changes & Sync'}
                  </SpatialFluxButton>
                </div>
              </form>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default COMP_026_RegisterPortal;
