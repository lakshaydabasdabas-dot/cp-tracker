import { createContext, useContext, useEffect, useState, type RefObject } from 'react';
import type { InteractionMode } from '../../registry/schema';

export const InteractionModeContext = createContext<InteractionMode>('cursor');

export function useInteractionMode(): InteractionMode {
  return useContext(InteractionModeContext);
}

/** Measures normalized 0..1 scroll progress relative to the component's own vertical runway. */
export function useScrollProgress(ref: RefObject<HTMLElement | null>, enabled = true): number {
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!enabled || typeof window === 'undefined') {
      setProgress(0);
      return;
    }
    let raf = 0;
    const measure = () => {
      raf = 0;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight || 800;
      if (rect.height > vh + 24) {
        const travel = Math.max(1, rect.height - vh);
        setProgress(Math.max(0, Math.min(1, -rect.top / travel)));
      } else {
        const total = vh + Math.max(1, rect.height);
        setProgress(Math.max(0, Math.min(1, (vh - rect.top) / total)));
      }
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [ref, enabled]);

  return progress;
}
