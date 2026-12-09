'use client';

import { useRef, useState } from 'react';

interface SpotlightCardProps {
  id?: string;
  children: React.ReactNode;
  className?: string;
  as?: 'div' | 'article';
}

/**
 * Zero-dependency React Bits SpotlightCard adaptation scoped to CSS custom property
 * --spotlight-fill so interactive surfaces respond subtly to pointer movement.
 */
export function SpotlightCard({
  id,
  children,
  className = '',
  as: Tag = 'div',
}: SpotlightCardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = useState({ x: 0, y: 0 });
  const [hovered, setHovered] = useState(false);

  function handleMouseMove(event: React.MouseEvent<HTMLElement>) {
    const el = containerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setCoords({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }

  return (
    <Tag
      id={id}
      ref={containerRef as React.RefObject<HTMLDivElement>}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`card card--interactive relative overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{
          opacity: hovered ? 1 : 0,
          background: `radial-gradient(420px circle at ${coords.x}px ${coords.y}px, var(--spotlight-fill), transparent 72%)`,
        }}
      />
      <div className="relative z-10 flex h-full flex-col">{children}</div>
    </Tag>
  );
}
