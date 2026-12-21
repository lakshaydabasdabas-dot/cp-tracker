import React, { useEffect, useId, useRef, useState } from 'react';
import { useReducedMotion } from '../motion/useReducedMotion';

/**
 * Isolated SVG feTurbulence + feDisplacementMap text distortion effect
 * applied only to text on hover.
 */
export function TurbulenceText({
  children,
  className = '',
  intensity = 18,
  as: Tag = 'span',
}: {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
  as?: 'span' | 'h1' | 'h2' | 'h3' | 'a' | 'div';
}) {
  const filterId = `turb-${useId().replace(/:/g, '')}`;
  const dispRef = useRef<SVGFEDisplacementMapElement>(null);
  const turbRef = useRef<SVGFETurbulenceElement>(null);
  const [hovered, setHovered] = useState(false);
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced) {
      if (dispRef.current) dispRef.current.setAttribute('scale', '0');
      return;
    }
    let raf = 0;
    let current = 0;
    let phase = 0;
    const target = hovered ? intensity : 0;

    const tick = () => {
      current += (target - current) * (hovered ? 0.22 : 0.14);
      phase += 0.04;
      if (dispRef.current) dispRef.current.setAttribute('scale', current.toFixed(2));
      if (turbRef.current && hovered) {
        const fx = 0.018 + Math.sin(phase) * 0.004;
        const fy = 0.024 + Math.cos(phase * 0.8) * 0.005;
        turbRef.current.setAttribute('baseFrequency', `${fx.toFixed(4)} ${fy.toFixed(4)}`);
      }
      if (Math.abs(target - current) > 0.12 || hovered) {
        raf = requestAnimationFrame(tick);
      } else if (dispRef.current) {
        dispRef.current.setAttribute('scale', '0');
      }
    };

    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hovered, intensity, reduced]);

  return (
    <>
      <svg className="pointer-events-none absolute w-0 h-0 overflow-hidden" aria-hidden="true">
        <defs>
          <filter id={filterId} x="-15%" y="-15%" width="130%" height="130%">
            <feTurbulence
              ref={turbRef}
              type="turbulence"
              baseFrequency="0.018 0.024"
              numOctaves={2}
              result="noise"
            />
            <feDisplacementMap
              ref={dispRef}
              in="SourceGraphic"
              in2="noise"
              scale={0}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </defs>
      </svg>
      <Tag
        className={`inline-block transition-transform duration-200 ${className}`}
        style={{ filter: `url(#${filterId})` }}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
      >
        {children}
      </Tag>
    </>
  );
}
