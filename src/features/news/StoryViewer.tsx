"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Pause, Play, X } from "lucide-react";
import { STORY_FRAME_SECONDS } from "@/shared/constants";
import { copy } from "@/shared/copy";
import { formatChange24h, formatPricePct, formatRelativeTime } from "@/shared/format";
import type { MoverRing } from "@/server/matching/stories";

export function StoryViewer({
  rings,
  initialRingId,
  onClose,
  onViewMarket,
  onRingComplete,
}: {
  rings: MoverRing[];
  initialRingId: string;
  onClose: () => void;
  onViewMarket: (eventId: string) => void;
  onRingComplete: (ringId: string) => void;
}) {
  const initialIdx = Math.max(
    0,
    rings.findIndex((r) => r.id === initialRingId),
  );
  const [ringIdx, setRingIdx] = useState(initialIdx);
  const [frameIdx, setFrameIdx] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);

  const ring = rings[ringIdx];
  const frame = ring?.frames[frameIdx];

  useEffect(() => {
    if (typeof window !== "undefined") {
      setReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    }
  }, []);

  const goNext = () => {
    if (!ring) return;
    if (frameIdx + 1 < ring.frames.length) {
      setFrameIdx((f) => f + 1);
    } else {
      onRingComplete(ring.id);
      if (ringIdx + 1 < rings.length) {
        setRingIdx((r) => r + 1);
        setFrameIdx(0);
      } else {
        onClose();
      }
    }
  };

  const goPrev = () => {
    if (frameIdx > 0) {
      setFrameIdx((f) => f - 1);
    } else if (ringIdx > 0) {
      const prevRing = rings[ringIdx - 1]!;
      setRingIdx((r) => r - 1);
      setFrameIdx(Math.max(0, prevRing.frames.length - 1));
    }
  };

  // Auto-advance every 6s unless paused or reduced motion
  useEffect(() => {
    if (paused || reducedMotion || !frame) return;
    const timer = setTimeout(() => {
      goNext();
    }, STORY_FRAME_SECONDS * 1000);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringIdx, frameIdx, paused, reducedMotion]);

  // Keyboard navigation (§6.1)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") goNext();
      else if (e.key === "ArrowLeft") goPrev();
      else if (e.key === " ") {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ringIdx, frameIdx]);

  if (!ring || !frame) return null;

  const change = formatChange24h(frame.change24h);
  const changeColor =
    change.direction === "up"
      ? "var(--up)"
      : change.direction === "down"
        ? "var(--down)"
        : "var(--text-2)";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${ring.label} movers`}
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ backgroundColor: "var(--scrim)" }}
    >
      <div
        className="relative flex h-[100dvh] w-full max-w-[430px] flex-col justify-between px-5 pt-4 pb-8"
        style={{ backgroundColor: "var(--bg)" }}
        onPointerDown={() => setPaused(true)}
        onPointerUp={() => setPaused(false)}
        onPointerCancel={() => setPaused(false)}
      >
        {/* Top progress segments + close */}
        <div>
          <div className="flex items-center gap-1">
            {ring.frames.map((f, i) => (
              <div
                key={f.eventId}
                className="h-0.5 flex-1 overflow-hidden rounded-full"
                style={{ backgroundColor: "var(--card-2)" }}
              >
                <div
                  className="h-full"
                  style={{
                    backgroundColor: "var(--text)",
                    width: i < frameIdx ? "100%" : i === frameIdx ? "100%" : "0%",
                    opacity: i <= frameIdx ? 1 : 0,
                  }}
                />
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between">
            <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
              {frame.category} · {formatRelativeTime(frame.pricesAsOf)}
            </p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                aria-label={paused ? "Resume" : "Pause"}
                onClick={(e) => {
                  e.stopPropagation();
                  setPaused((p) => !p);
                }}
                className="flex h-10 w-10 items-center justify-center"
                style={{ color: "var(--text-2)" }}
              >
                {paused ? <Play size={18} /> : <Pause size={18} />}
              </button>
              <button
                type="button"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="flex h-10 w-10 items-center justify-center"
                style={{ color: "var(--text)" }}
              >
                <X size={20} />
              </button>
            </div>
          </div>
        </div>

        {/* Tap zones (left third = prev, right two-thirds = next) */}
        <div
          className="relative flex flex-1 flex-col justify-center py-6"
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const relX = (e.clientX - rect.left) / rect.width;
            if (relX < 0.33) goPrev();
            else goNext();
          }}
        >
          <h2
            className="text-[24px] font-semibold leading-[30px] tracking-[-0.018em]"
            style={{ color: "var(--text)", textWrap: "balance" }}
          >
            {frame.question}
          </h2>

          <div className="mt-8">
            <p
              className="text-[11px] font-medium uppercase tracking-[0.06em]"
              style={{ color: "var(--text-3)" }}
            >
              {copy.marketPrice}, {copy.change24h}
            </p>
            <p
              className="mt-2 text-[40px] font-semibold leading-[44px] tabular-nums"
              style={{ color: "var(--text)" }}
            >
              {formatPricePct(frame.previousPrice)} → {formatPricePct(frame.leadingOutcome.price)}
            </p>
            <p className="mt-1 text-[17px] font-semibold tabular-nums" style={{ color: changeColor }}>
              {change.text}
            </p>
          </div>

          {frame.headline && (
            <div className="mt-8" onClick={(e) => e.stopPropagation()}>
              <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
                {copy.publishedAround}
              </p>
              <a
                href={frame.headline.url}
                target="_blank"
                rel="noopener noreferrer nofollow"
                className="mt-1 line-clamp-2 block text-[15px] font-medium leading-[21px] hover:underline"
                style={{ color: "var(--text)" }}
              >
                {frame.headline.title}
              </a>
              <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
                {frame.headline.domain} · {formatRelativeTime(frame.headline.publishedAt)}
              </p>
            </div>
          )}
        </div>

        {/* Bottom controls */}
        <div className="flex flex-col gap-3">
          {reducedMotion && (
            <div className="flex justify-between">
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex h-10 items-center gap-1 text-[14px]"
                style={{ color: "var(--text-2)" }}
              >
                <ChevronLeft size={16} /> Previous
              </button>
              <button
                type="button"
                onClick={goNext}
                className="inline-flex h-10 items-center gap-1 text-[14px]"
                style={{ color: "var(--text-2)" }}
              >
                Next <ChevronRight size={16} />
              </button>
            </div>
          )}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onViewMarket(frame.eventId);
            }}
            className="h-12 w-full rounded-[10px] border text-[15px] font-medium"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--line)",
              color: "var(--text)",
            }}
          >
            View market
          </button>
        </div>
      </div>
    </div>
  );
}
