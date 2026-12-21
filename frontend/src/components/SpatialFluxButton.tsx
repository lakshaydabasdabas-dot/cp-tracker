import React, { useRef, useState } from 'react';

type FluxTone = 'mercury' | 'cyan' | 'violet' | 'emerald' | 'dark' | 'ghost';

const TONE_MAP: Record<FluxTone, { bg: string; border: string; glow: string; text: string; sheen: string }> = {
  mercury: {
    bg: 'linear-gradient(135deg, #1e1b4b 0%, #4f46e5 55%, #6366f1 100%)',
    border: 'rgba(165, 180, 252, 0.72)',
    glow: '0 10px 32px rgba(99, 102, 241, 0.45)',
    text: '#FFFFFF',
    sheen: 'rgba(199, 210, 254, 0.42)',
  },
  cyan: {
    bg: 'linear-gradient(135deg, #082f49 0%, #0284c7 60%, #38bdf8 100%)',
    border: 'rgba(125, 211, 252, 0.75)',
    glow: '0 10px 28px rgba(56, 189, 248, 0.38)',
    text: '#FFFFFF',
    sheen: 'rgba(186, 230, 253, 0.42)',
  },
  violet: {
    bg: 'linear-gradient(135deg, #2e1065 0%, #6d28d9 60%, #a855f7 100%)',
    border: 'rgba(216, 180, 254, 0.75)',
    glow: '0 10px 28px rgba(168, 85, 247, 0.40)',
    text: '#FFFFFF',
    sheen: 'rgba(233, 213, 255, 0.42)',
  },
  emerald: {
    bg: 'linear-gradient(135deg, #022c22 0%, #059669 60%, #00ffa3 100%)',
    border: 'rgba(110, 231, 183, 0.8)',
    glow: '0 8px 26px rgba(0, 255, 163, 0.38)',
    text: '#030A07',
    sheen: 'rgba(236, 253, 245, 0.48)',
  },
  dark: {
    bg: 'linear-gradient(135deg, #0a0c14 0%, #141413 100%)',
    border: 'rgba(20, 20, 19, 0.9)',
    glow: '0 8px 22px rgba(20, 20, 19, 0.25)',
    text: '#F6F3EC',
    sheen: 'rgba(246, 243, 236, 0.24)',
  },
  ghost: {
    bg: 'rgba(10, 14, 24, 0.84)',
    border: 'rgba(129, 140, 248, 0.38)',
    glow: 'none',
    text: '#E2E8F0',
    sheen: 'rgba(129, 140, 248, 0.28)',
  },
};

/**
 * GPU-composited 3D tilt, specular sheen sweep, micro-grid edge highlight,
 * and click warp ring. Reused across clickable actions without WebGL contexts.
 */
export function SpatialFluxButton({
  children,
  onClick,
  type = 'button',
  tone = 'mercury',
  active = false,
  disabled = false,
  className = '',
  ariaLabel,
  ariaSelected,
  ariaCurrent,
  role,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  type?: 'button' | 'submit' | 'reset';
  tone?: FluxTone;
  active?: boolean;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
  ariaSelected?: boolean;
  ariaCurrent?: 'step' | 'page' | boolean;
  role?: string;
}) {
  const btnRef = useRef<HTMLButtonElement>(null);
  const sheenRef = useRef<HTMLSpanElement>(null);
  const tiltRef = useRef({ rx: 0, ry: 0, sx: 50, sy: 50, pressed: false });
  const [burstKey, setBurstKey] = useState(0);

  const spec = TONE_MAP[tone];

  const applyTransform = () => {
    const el = btnRef.current;
    const { rx, ry, sx, sy, pressed } = tiltRef.current;
    if (el) {
      el.style.transform = `perspective(600px) rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) scale(${pressed ? 0.96 : 1})`;
      el.style.boxShadow = active ? spec.glow : pressed ? 'none' : spec.glow;
    }
    if (sheenRef.current) {
      sheenRef.current.style.background = `radial-gradient(120px 60px at ${sx}% ${sy}%, ${spec.sheen}, transparent 70%)`;
    }
  };

  const resetTilt = () => {
    tiltRef.current = { rx: 0, ry: 0, sx: 50, sy: 50, pressed: false };
    applyTransform();
  };

  const handleMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const el = btnRef.current;
    if (disabled || !el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const r = el.getBoundingClientRect();
    const nx = (e.clientX - r.left) / Math.max(1, r.width);
    const ny = (e.clientY - r.top) / Math.max(1, r.height);
    tiltRef.current = {
      ...tiltRef.current,
      rx: (0.5 - ny) * 14,
      ry: (nx - 0.5) * 16,
      sx: nx * 100,
      sy: ny * 100,
    };
    applyTransform();
  };

  return (
    <button
      ref={btnRef}
      type={type}
      disabled={disabled}
      role={role}
      aria-label={ariaLabel}
      aria-selected={ariaSelected}
      aria-current={ariaCurrent}
      onClick={() => {
        if (disabled) return;
        setBurstKey((k) => k + 1);
        onClick?.();
      }}
      onPointerMove={handleMove}
      onPointerDown={() => {
        if (disabled) return;
        tiltRef.current.pressed = true;
        applyTransform();
      }}
      onPointerUp={() => {
        tiltRef.current.pressed = false;
        applyTransform();
      }}
      onPointerCancel={resetTilt}
      onPointerLeave={resetTilt}
      style={{
        background: spec.bg,
        borderColor: active ? '#FFFFFF' : spec.border,
        color: spec.text,
        boxShadow: spec.glow,
        transform: 'perspective(600px) rotateX(0deg) rotateY(0deg) scale(1)',
        transition: 'transform 160ms cubic-bezier(0.22,1,0.36,1), box-shadow 180ms ease, border-color 180ms ease',
      }}
      className={`relative overflow-hidden inline-flex items-center justify-center gap-2 rounded-xl border font-bold tracking-tight select-none will-change-transform disabled:opacity-60 ${className}`}
    >
      {/* Specular sheen tracking pointer */}
      <span
        ref={sheenRef}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(120px 60px at 50% 50%, ${spec.sheen}, transparent 70%)`,
        }}
      />
      {/* Subtle spatial micro-grid texture */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(255,255,255,0.22) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.22) 1px, transparent 1px)',
          backgroundSize: '18px 18px',
        }}
      />
      {/* Click warp ring */}
      {burstKey > 0 && (
        <span
          key={burstKey}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-xl border-2 border-white/80"
          style={{ animation: 'pulseRing 480ms cubic-bezier(0.22,1,0.36,1) forwards' }}
        />
      )}
      <span className="relative z-10 inline-flex items-center gap-2">{children}</span>
    </button>
  );
}
