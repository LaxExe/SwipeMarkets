"use client";

import { useState } from "react";
import type { Headline, PriceHistory } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatPricePct } from "@/shared/format";

const RANGES: Array<{ id: PriceHistory["range"]; label: string }> = [
  { id: "1d", label: "1D" },
  { id: "1w", label: "1W" },
  { id: "1m", label: "1M" },
  { id: "max", label: "All" },
];

const LINE_STYLES = [
  { stroke: "var(--text)", dash: undefined },
  { stroke: "var(--text-2)", dash: undefined },
  { stroke: "var(--text-3)", dash: "4 3" },
];

export function PriceChart({
  history,
  range,
  onRangeChange,
  headlines,
}: {
  history: PriceHistory | undefined;
  range: PriceHistory["range"];
  onRangeChange: (r: PriceHistory["range"]) => void;
  headlines: Headline[];
}) {
  const [selectedMarker, setSelectedMarker] = useState<Headline | null>(null);
  const [scrubIdx, setScrubIdx] = useState<number | null>(null);

  const series = history?.series ?? [];
  const primary = series[0];
  const allPoints = series.flatMap((s) => s.points);
  const minT = allPoints.length > 0 ? Math.min(...allPoints.map((p) => p.t)) : 0;
  const maxT = allPoints.length > 0 ? Math.max(...allPoints.map((p) => p.t)) : 1;
  const spanT = Math.max(1, maxT - minT);

  const width = 340;
  const height = 140;
  const padTop = 10;
  const padBottom = 18;
  const usableH = height - padTop - padBottom;

  const scrubPoint =
    primary && scrubIdx !== null && primary.points[scrubIdx]
      ? primary.points[scrubIdx]
      : null;

  const markerHeadlines =
    range === "1w" && minT > 0
      ? headlines.filter((h) => {
          const t = Date.parse(h.publishedAt);
          return !Number.isNaN(t) && t >= minT && t <= maxT;
        })
      : [];

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <div className="flex gap-4">
          {RANGES.map((r) => {
            const active = r.id === range;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => {
                  setScrubIdx(null);
                  setSelectedMarker(null);
                  onRangeChange(r.id);
                }}
                className="pb-1 text-[13px] font-medium"
                style={{
                  color: active ? "var(--text)" : "var(--text-2)",
                  borderBottom: active ? "2px solid var(--text)" : "2px solid transparent",
                }}
              >
                {r.label}
              </button>
            );
          })}
        </div>
        {scrubPoint && primary && (
          <span className="text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>
            {new Date(scrubPoint.t).toLocaleDateString("en-CA", { month: "short", day: "numeric" })}
            {" · "}
            {primary.label} {formatPricePct(scrubPoint.p)}
          </span>
        )}
      </div>

      <div className="relative">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full"
          style={{ height }}
          onPointerMove={(e) => {
            if (!primary || primary.points.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            setScrubIdx(Math.round(ratio * (primary.points.length - 1)));
          }}
          onPointerLeave={() => setScrubIdx(null)}
        >
          {/* 0 / 50 / 100% gridlines */}
          {[0, 0.5, 1].map((v) => {
            const y = padTop + (1 - v) * usableH;
            return (
              <g key={v}>
                <line x1={0} y1={y} x2={width} y2={y} stroke="var(--line)" strokeWidth="1" />
                <text
                  x={width - 2}
                  y={y - 3}
                  textAnchor="end"
                  fill="var(--text-3)"
                  fontSize="10"
                >
                  {Math.round(v * 100)}%
                </text>
              </g>
            );
          })}

          {series.slice(0, 3).map((s, sIdx) => {
            if (s.points.length < 2) return null;
            const style = LINE_STYLES[sIdx] ?? LINE_STYLES[2]!;
            const d = s.points
              .map((pt, i) => {
                const x = ((pt.t - minT) / spanT) * (width - 28);
                const y = padTop + (1 - pt.p) * usableH;
                return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
              })
              .join(" ");
            return (
              <path
                key={s.tokenId}
                d={d}
                fill="none"
                stroke={style.stroke}
                strokeWidth="1.5"
                strokeDasharray={style.dash}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            );
          })}

          {/* Headline ticks on x-axis (R5: never draw line to price move) */}
          {markerHeadlines.map((h) => {
            const t = Date.parse(h.publishedAt);
            const x = ((t - minT) / spanT) * (width - 28);
            return (
              <g
                key={h.url}
                className="cursor-pointer"
                onClick={() => setSelectedMarker(h)}
              >
                <line
                  x1={x}
                  y1={height - 14}
                  x2={x}
                  y2={height - 4}
                  stroke="var(--text-2)"
                  strokeWidth="2"
                />
              </g>
            );
          })}
        </svg>
      </div>

      {selectedMarker && (
        <div
          className="mt-2 rounded-[10px] border p-3"
          style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
        >
          <p className="text-[11px] font-medium uppercase tracking-[0.06em]" style={{ color: "var(--text-3)" }}>
            {copy.publishedAround}
          </p>
          <a
            href={selectedMarker.url}
            target="_blank"
            rel="noopener noreferrer nofollow"
            className="mt-1 block text-[14px] font-medium leading-[19px] hover:underline"
            style={{ color: "var(--text)" }}
          >
            {selectedMarker.title}
          </a>
          <p className="mt-1 text-[12px]" style={{ color: "var(--text-2)" }}>
            {selectedMarker.domain}
          </p>
        </div>
      )}
    </div>
  );
}
