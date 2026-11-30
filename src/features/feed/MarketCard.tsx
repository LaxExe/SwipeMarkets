"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { motion, useMotionValue, useTransform, type PanInfo } from "motion/react";
import { Bookmark, Heart, MoreHorizontal, Share2, X } from "lucide-react";
import type { CardView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatEndDate, formatPricePct, formatVolume } from "@/shared/format";
import { OutcomeRow } from "./OutcomeRow";
import { Sparkline } from "./Sparkline";

interface MarketCardProps {
  card: CardView;
  index: number;
  total: number;
  onSwipeRight: (card: CardView) => void;
  onSwipeLeft: (card: CardView) => void;
  onToggleSave: (card: CardView) => void;
  onShare: (card: CardView) => void;
  onOpenDetails: (card: CardView) => void;
  onOpenMenu: (card: CardView) => void;
}

export function MarketCard({
  card,
  index,
  total,
  onSwipeRight,
  onSwipeLeft,
  onToggleSave,
  onShare,
  onOpenDetails,
  onOpenMenu,
}: MarketCardProps) {
  const cardRef = useRef<HTMLDivElement>(null);
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [exiting, setExiting] = useState<"left" | "right" | null>(null);

  const x = useMotionValue(0);
  const rotate = useTransform(x, [-390, 0, 390], [-6, 0, 6]);
  const rightOpacity = useTransform(x, [12, 117], [0, 1]);
  const leftOpacity = useTransform(x, [-117, -12], [1, 0]);

  const topTopic = card.topics[0]?.label;
  const endStr = formatEndDate(card.endDate);
  const metaBottom = [formatVolume(card.volume24h), endStr].filter(Boolean).join(" · ");
  const longQuestion = card.question.length > 90;
  const extraCount = Math.max(0, card.outcomeCount - card.outcomes.length);

  const srSummary = [
    card.question,
    ...card.outcomes.map((o) => `${o.label} market price ${formatPricePct(o.price)}`),
    metaBottom,
  ].join(". ");

  const triggerHaptic = (ms: number) => {
    if (typeof navigator !== "undefined" && "vibrate" in navigator) {
      const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
      if (!reduced) navigator.vibrate(ms);
    }
  };

  const commitSwipe = (dir: "left" | "right") => {
    setExiting(dir);
    triggerHaptic(10);
    setTimeout(() => {
      if (dir === "right") onSwipeRight(card);
      else onSwipeLeft(card);
    }, 180);
  };

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const width = cardRef.current?.offsetWidth ?? 390;
    const dx = info.offset.x;
    const vx = info.velocity.x; // px/s
    const threshold = width * 0.3;

    if (dx > threshold || (vx > 500 && dx > 40)) {
      commitSwipe("right");
    } else if (dx < -threshold || (vx < -500 && dx < -40)) {
      commitSwipe("left");
    }
  };

  const handleBodyPointerDown = () => {
    longPressTimerRef.current = setTimeout(() => {
      onOpenMenu(card);
    }, 450);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  const handleBodyClick = (e: React.MouseEvent) => {
    cancelLongPress();
    const now = Date.now();
    const prev = lastTapRef.current;
    if (
      prev &&
      now - prev.time < 250 &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 24
    ) {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
      lastTapRef.current = null;
      triggerHaptic(15);
      onToggleSave(card);
      return;
    }

    lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
    tapTimerRef.current = setTimeout(() => {
      onOpenDetails(card);
      lastTapRef.current = null;
    }, 250);
  };

  return (
    <article
      ref={cardRef}
      role="article"
      aria-posinset={index + 1}
      aria-setsize={total}
      aria-labelledby={`q-${card.eventId}`}
      aria-describedby={`desc-${card.eventId}`}
      className="relative flex h-[calc(100dvh-108px)] w-full shrink-0 snap-start snap-always flex-col justify-between overflow-hidden px-5 pt-3 pb-4"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <span id={`desc-${card.eventId}`} className="sr-only">
        {srSummary}
      </span>

      {/* Swipe feedback badges (§17.8) */}
      <motion.div
        style={{ opacity: rightOpacity }}
        className="pointer-events-none absolute top-1/3 left-6 z-20 flex flex-col items-center gap-1.5"
        aria-hidden="true"
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full border"
          style={{ backgroundColor: "var(--card)", borderColor: "var(--line)", color: "var(--up)" }}
        >
          <Heart size={28} strokeWidth={2} />
        </div>
        <span
          className="text-[11px] font-medium uppercase tracking-[0.06em]"
          style={{ color: "var(--up)" }}
        >
          {copy.interested}
        </span>
      </motion.div>

      <motion.div
        style={{ opacity: leftOpacity }}
        className="pointer-events-none absolute top-1/3 right-6 z-20 flex flex-col items-center gap-1.5"
        aria-hidden="true"
      >
        <div
          className="flex h-16 w-16 items-center justify-center rounded-full border"
          style={{ backgroundColor: "var(--card)", borderColor: "var(--line)", color: "var(--down)" }}
        >
          <X size={28} strokeWidth={2} />
        </div>
        <span
          className="text-[11px] font-medium uppercase tracking-[0.06em]"
          style={{ color: "var(--down)" }}
        >
          {copy.notInterested}
        </span>
      </motion.div>

      <motion.div
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.2}
        onDragStart={cancelLongPress}
        onDragEnd={handleDragEnd}
        animate={
          exiting === "right"
            ? { x: "120%", opacity: 0, transition: { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] } }
            : exiting === "left"
              ? { x: "-120%", opacity: 0, transition: { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] } }
              : { x: 0, opacity: 1 }
        }
        style={{ x, rotate, touchAction: "pan-y" }}
        className="flex flex-1 flex-col justify-between"
      >
        {/* Card body (6 items per §17.3) */}
        <div
          onPointerDown={handleBodyPointerDown}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onClick={handleBodyClick}
          className="flex flex-1 cursor-pointer flex-col justify-center pr-11"
        >
          {/* 1. Meta line (topic tappable to view news for that topic) */}
          <p className="text-[13px] leading-[18px]" style={{ color: "var(--text-2)" }}>
            <span>{card.category}</span>
            {card.matchedTerm ? (
              <span> · ⌕ {card.matchedTerm}</span>
            ) : topTopic ? (
              <>
                {" · "}
                <Link
                  href={`/news?topic=${encodeURIComponent(topTopic)}`}
                  onClick={(e) => e.stopPropagation()}
                  className="hover:underline"
                  style={{ color: "var(--text-2)" }}
                >
                  {topTopic}
                </Link>
              </>
            ) : null}
          </p>

          {/* 2. Question */}
          <h2
            id={`q-${card.eventId}`}
            className={
              longQuestion
                ? "mt-2 text-[26px] font-semibold leading-[30px] tracking-[-0.02em]"
                : "mt-2 text-[30px] font-semibold leading-[34px] tracking-[-0.022em]"
            }
            style={{ color: "var(--text)", textWrap: "balance" }}
          >
            {card.question}
          </h2>

          {/* 3. Caption row + Outcomes */}
          <div className="mt-6">
            <div className="mb-1.5 flex items-center justify-between">
              <span
                className="text-[11px] font-medium uppercase leading-[14px] tracking-[0.06em]"
                style={{ color: "var(--text-3)" }}
              >
                {copy.marketPrice}
              </span>
              <span
                className="text-[11px] font-medium uppercase leading-[14px] tracking-[0.06em]"
                style={{ color: "var(--text-3)" }}
              >
                {copy.change24h}
              </span>
            </div>
            <div className="space-y-2">
              {card.outcomes.map((o) => (
                <OutcomeRow key={`${o.marketId}-${o.label}`} outcome={o} />
              ))}
            </div>
            {extraCount > 0 && (
              <p className="mt-2 text-[13px] leading-[18px]" style={{ color: "var(--text-2)" }}>
                {extraCount} more
              </p>
            )}
          </div>

          {/* 4. 7-day sparkline */}
          <div className="mt-6">
            <Sparkline
              points={card.sparkline}
              fallbackPrice={card.outcomes[0]?.price}
              height={56}
            />
          </div>

          {/* 5. Volume & end date */}
          <p className="mt-4 text-[13px] leading-[18px] tabular-nums" style={{ color: "var(--text-2)" }}>
            {metaBottom}
          </p>
        </div>

        {/* Right-side action rail (§5.2) */}
        <div className="absolute right-3 bottom-24 z-10 flex flex-col items-center gap-3">
          <button
            type="button"
            aria-label={copy.save}
            aria-pressed={card.saved}
            onClick={(e) => {
              e.stopPropagation();
              triggerHaptic(15);
              onToggleSave(card);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full active:scale-95"
            style={{ color: "var(--text)" }}
          >
            <Bookmark
              size={24}
              strokeWidth={1.5}
              fill={card.saved ? "currentColor" : "none"}
              aria-hidden="true"
            />
          </button>

          <button
            type="button"
            aria-label={copy.share}
            onClick={(e) => {
              e.stopPropagation();
              onShare(card);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full active:scale-95"
            style={{ color: "var(--text)" }}
          >
            <Share2 size={24} strokeWidth={1.5} aria-hidden="true" />
          </button>

          <button
            type="button"
            aria-label="More"
            onClick={(e) => {
              e.stopPropagation();
              onOpenMenu(card);
            }}
            className="flex h-11 w-11 items-center justify-center rounded-full active:scale-95"
            style={{ color: "var(--text)" }}
          >
            <MoreHorizontal size={24} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {/* Bottom controls: (X) (Heart) + Details */}
        <div className="mt-4 flex flex-col items-center gap-2.5">
          <div className="flex items-center gap-8">
            <button
              type="button"
              aria-label={copy.notInterested}
              title={copy.notInterested}
              onClick={() => commitSwipe("left")}
              className="flex h-14 w-14 items-center justify-center rounded-full border transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--line)",
                color: "var(--down)",
              }}
            >
              <X size={24} strokeWidth={1.75} aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={copy.interested}
              title={copy.interested}
              onClick={() => commitSwipe("right")}
              className="flex h-14 w-14 items-center justify-center rounded-full border transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--line)",
                color: "var(--up)",
              }}
            >
              <Heart size={24} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => onOpenDetails(card)}
            className="min-h-[32px] px-4 text-[13px] font-medium"
            style={{ color: "var(--text-2)" }}
          >
            {copy.details}
          </button>
        </div>
      </motion.div>
    </article>
  );
}
