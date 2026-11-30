"use client";

import type { OutcomeView } from "@/shared/types";
import { formatChange24h, formatPricePct } from "@/shared/format";

export function OutcomeRow({ outcome }: { outcome: OutcomeView }) {
  const pctStr = formatPricePct(outcome.price);
  const hasPctSign = pctStr.endsWith("%");
  const numPart = hasPctSign ? pctStr.slice(0, -1) : pctStr;
  const change = formatChange24h(outcome.change24h);
  const widthPct = Math.max(0, Math.min(100, Math.round(outcome.price * 100)));

  const changeColor =
    change.direction === "up"
      ? "var(--up)"
      : change.direction === "down"
        ? "var(--down)"
        : "var(--text-3)";

  const srChange =
    change.direction === "up"
      ? `, up ${change.text.slice(1)} points in 24 hours`
      : change.direction === "down"
        ? `, down ${change.text.slice(1)} points in 24 hours`
        : "";

  return (
    <div
      className="py-1"
      aria-label={`${outcome.label}, market price ${pctStr}${srChange}`}
    >
      <div className="flex items-baseline justify-between gap-3">
        <span
          className="min-w-0 flex-1 truncate text-[15px] leading-[21px]"
          style={{ color: "var(--text)" }}
        >
          {outcome.label}
        </span>
        <div className="flex shrink-0 items-baseline gap-3 tabular-nums">
          <span
            className="w-[46px] text-right text-[17px] font-semibold leading-[22px]"
            style={{ color: "var(--text)" }}
          >
            {numPart}
            {hasPctSign && <span className="text-[0.8em]">%</span>}
          </span>
          <span
            className="w-[34px] text-right text-[13px] font-medium leading-[18px]"
            style={{ color: changeColor }}
          >
            {change.text}
          </span>
        </div>
      </div>
      <div
        className="mt-1.5 h-1 w-full overflow-hidden rounded-[2px]"
        style={{ backgroundColor: "var(--card-2)" }}
      >
        <div
          className="h-full rounded-[2px] transition-[width] duration-200 ease-out"
          style={{
            width: `${widthPct}%`,
            backgroundColor: "var(--text)",
          }}
        />
      </div>
    </div>
  );
}
