import React, { useEffect, useRef, useState } from 'react';

/**
 * Mounts heavy WebGL/Three.js children only while near the viewport so Chromium
 * never exceeds its concurrent WebGL context limit (zero CONTEXT_LOST_WEBGL).
 * Locks the last measured height when unmounting so scroll positions never jump.
 */
export function LazyViewportMount({
  children,
  minHeight = 620,
  reserveHeight,
  reserveClassName = '',
  bg = '#06070A',
  label,
}: {
  children: React.ReactNode;
  minHeight?: number;
  reserveHeight?: string;
  reserveClassName?: string;
  bg?: string;
  label?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const measuredHeightRef = useRef<number>(0);
  const lastWidthRef = useRef<number>(typeof window !== 'undefined' ? window.innerWidth : 0);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth === lastWidthRef.current) return;
      lastWidthRef.current = window.innerWidth;
      measuredHeightRef.current = 0;
      const el = ref.current;
      if (visible && el && el.offsetHeight > 0) {
        measuredHeightRef.current = el.offsetHeight;
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [visible]);

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        const next = entries[0]?.isIntersecting ?? false;
        if (!next && el.offsetHeight > 0) {
          measuredHeightRef.current = el.offsetHeight;
        }
        setVisible(next);
      },
      { rootMargin: '220px 0px 220px 0px', threshold: 0.01 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible) return;
    const el = ref.current;
    if (!el) return;
    const record = () => {
      if (el.offsetHeight > 0) measuredHeightRef.current = el.offsetHeight;
    };
    record();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(record) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, [visible]);

  const useClass = !measuredHeightRef.current && Boolean(reserveClassName);
  const fallbackHeight = measuredHeightRef.current
    ? `${measuredHeightRef.current}px`
    : useClass
      ? undefined
      : reserveHeight || `max(100vh, ${minHeight}px)`;

  return (
    <div
      ref={ref}
      style={{ minHeight: visible ? undefined : fallbackHeight, backgroundColor: bg }}
      className={`relative w-full min-h-screen ${!visible && useClass ? reserveClassName : ''}`}
    >
      {visible ? (
        children
      ) : (
        <div
          className={`flex items-center justify-center font-mono text-xs tracking-[0.2em] uppercase text-white/35 min-h-screen ${useClass ? reserveClassName : ''}`}
          style={{ minHeight: fallbackHeight }}
        >
          {label || 'SCROLL TO ACTIVATE STAGE'}
        </div>
      )}
    </div>
  );
}
