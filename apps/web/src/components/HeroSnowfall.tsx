"use client";

import { useMemo, type CSSProperties } from "react";

type Flake = {
  id: number;
  left: string;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  opacity: number;
  blur: number;
  gold: boolean;
};

function buildFlakes(count: number): Flake[] {
  const flakes: Flake[] = [];
  for (let i = 0; i < count; i++) {
    const size = 2.8 + ((i * 17) % 5) * 0.85;
    flakes.push({
      id: i,
      left: `${((i * 37) % 100) + (i % 7) * 0.3}%`,
      size,
      duration: 11 + ((i * 13) % 16),
      delay: -((i * 11) % 18),
      drift: -28 + ((i * 23) % 56),
      opacity: 0.28 + ((i * 7) % 45) / 100,
      blur: size > 4.5 ? 0.35 : 0,
      gold: i % 11 === 0,
    });
  }
  return flakes;
}

/**
 * Soft winter snowfall for the landing hero only.
 * pointer-events none — booking UI stays fully clickable.
 */
export default function HeroSnowfall() {
  const flakes = useMemo(() => buildFlakes(48), []);

  return (
    <div
      className="hero-snowfall pointer-events-none absolute inset-0 z-[5] overflow-hidden"
      aria-hidden
    >
      {flakes.map((f) => {
        const style = {
          left: f.left,
          width: f.size,
          height: f.size,
          filter: f.blur ? `blur(${f.blur}px)` : undefined,
          animationDuration: `${f.duration}s`,
          animationDelay: `${f.delay}s`,
          ["--drift"]: `${f.drift}px`,
          ["--flake-opacity"]: String(f.opacity),
          background: f.gold
            ? "radial-gradient(circle, rgba(232,205,150,0.95) 0%, rgba(201,160,99,0.35) 70%, transparent 100%)"
            : "radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(255,255,255,0.35) 70%, transparent 100%)",
          boxShadow: f.gold
            ? "0 0 6px rgba(201,160,99,0.35)"
            : "0 0 4px rgba(255,255,255,0.25)",
        } as CSSProperties;

        return <span key={f.id} className="hero-snowflake" style={style} />;
      })}
    </div>
  );
}
