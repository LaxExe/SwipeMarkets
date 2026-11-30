"use client";

import type { PricePoint } from "@/shared/types";

export function Sparkline({
  points,
  fallbackPrice,
  height = 56,
}: {
  points: PricePoint[];
  fallbackPrice?: number;
  height?: number;
}) {
  const width = 320;
  const padY = 6;
  const usableH = height - padY * 2;

  const series: PricePoint[] =
    points.length >= 2
      ? points
      : fallbackPrice !== undefined
        ? [
            { t: 0, p: fallbackPrice },
            { t: 1, p: fallbackPrice },
          ]
        : [];

  if (series.length < 2) {
    return <div style={{ height }} aria-hidden="true" />;
  }

  const minP = Math.min(...series.map((pt) => pt.p));
  const maxP = Math.max(...series.map((pt) => pt.p));
  const span = Math.max(0.08, maxP - minP);
  const low = Math.max(0, minP - span * 0.15);
  const high = Math.min(1, maxP + span * 0.15);
  const denom = Math.max(0.01, high - low);

  const coords = series.map((pt, i) => {
    const x = (i / (series.length - 1)) * (width - 8) + 2;
    const y = padY + (1 - (pt.p - low) / denom) * usableH;
    return { x, y };
  });

  const d = coords
    .map((c, i) => `${i === 0 ? "M" : "L"}${c.x.toFixed(1)},${c.y.toFixed(1)}`)
    .join(" ");
  const last = coords[coords.length - 1]!;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="w-full overflow-visible"
      style={{ height }}
      aria-hidden="true"
    >
      <path
        d={d}
        fill="none"
        stroke="var(--text-2)"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last.x} cy={last.y} r="3" fill="var(--text)" />
    </svg>
  );
}
