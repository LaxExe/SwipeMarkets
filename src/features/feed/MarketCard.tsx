"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion, type PanInfo } from "motion/react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  MoreHorizontal,
  Share2,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
} from "lucide-react";
import type { ActivitySummary, CardView, EventDetail, Headline, PriceHistory } from "@/shared/types";
import { copy } from "@/shared/copy";
import {
  formatChange24h,
  formatEndDate,
  formatPricePct,
  formatRelativeTime,
  formatVolume,
} from "@/shared/format";
import { OutcomeRow } from "./OutcomeRow";
import { Sparkline } from "./Sparkline";
import { PriceChart } from "@/features/detail/PriceChart";

type HeadlineWithImage = Headline & { imageUrl?: string };

const SLIDES = ["Market", "Headlines", "Chart", "Rules"] as const;

interface MarketCardProps {
  card: CardView;
  index: number;
  total: number;
  isActive: boolean;
  externalSlideSignal?: { seq: number; delta: number } | null;
  onLike: (card: CardView) => void;
  onDislike: (card: CardView) => void;
  onToggleSave: (card: CardView) => void;
  onShare: (card: CardView) => void;
  onOpenMenu: (card: CardView) => void;
  onOpenArticle: (eventId: string) => void;
  onSelectEvent?: (eventId: string) => void;
}

export function MarketCard({
  card,
  index,
  total,
  isActive,
  externalSlideSignal,
  onLike,
  onDislike,
  onToggleSave,
  onShare,
  onOpenMenu,
  onOpenArticle,
  onSelectEvent,
}: MarketCardProps) {
  const queryClient = useQueryClient();
  const [slide, setSlide] = useState(0);
  const [slideDir, setSlideDir] = useState(1);
  const [range, setRange] = useState<PriceHistory["range"]>("1w");
  const [editingTerms, setEditingTerms] = useState(false);
  const [termsDraft, setTermsDraft] = useState("");
  const [savingTerms, setSavingTerms] = useState(false);

  // Reset to Market slide when card changes
  useEffect(() => {
    setSlide(0);
    setEditingTerms(false);
  }, [card.eventId]);

  // Keyboard slide stepping from parent ReelsView
  useEffect(() => {
    if (!isActive || !externalSlideSignal) return;
    setSlide((prev) => {
      const next = Math.max(0, Math.min(SLIDES.length - 1, prev + externalSlideSignal.delta));
      setSlideDir(externalSlideSignal.delta >= 0 ? 1 : -1);
      return next;
    });
  }, [isActive, externalSlideSignal]);

  const goToSlide = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SLIDES.length - 1, nextIdx));
    if (clamped === slide) return;
    setSlideDir(clamped > slide ? 1 : -1);
    setSlide(clamped);
  };

  // Fetch headlines (top reputable + recent, each with its own real editorial imageUrl)
  const newsQuery = useQuery<{
    headlines: HeadlineWithImage[];
    recent?: HeadlineWithImage[];
    top?: HeadlineWithImage[];
    terms: string[];
    stale: boolean;
  }>({
    queryKey: ["news", card.eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(card.eventId)}/news`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as {
        headlines: HeadlineWithImage[];
        recent?: HeadlineWithImage[];
        top?: HeadlineWithImage[];
        terms: string[];
        stale: boolean;
      };
    },
    enabled: isActive || slide >= 1,
  });

  const historyQuery = useQuery<PriceHistory>({
    queryKey: ["history", card.eventId, range],
    queryFn: async () => {
      const res = await fetch(
        `/api/events/${encodeURIComponent(card.eventId)}/history?range=${range}`,
      );
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as PriceHistory;
    },
    enabled: isActive && slide === 2,
  });

  const activityQuery = useQuery<ActivitySummary>({
    queryKey: ["activity", card.eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(card.eventId)}/activity`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as ActivitySummary;
    },
    enabled: isActive && slide === 2,
  });

  const detailQuery = useQuery<EventDetail>({
    queryKey: ["event", card.eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(card.eventId)}`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as EventDetail;
    },
    enabled: isActive && (slide === 2 || slide === 3),
  });

  const handleDragEnd = (_: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    const dx = info.offset.x;
    const vx = info.velocity.x;
    // Swipe right -> advance to next slide (Market -> Headlines -> Chart -> Rules)
    if (dx > 45 || vx > 350) {
      if (slide < SLIDES.length - 1) {
        goToSlide(slide + 1);
      }
    } else if (dx < -45 || vx < -350) {
      if (slide > 0) {
        goToSlide(slide - 1);
      }
    }
  };

  const saveTerms = async () => {
    const nextTerms = termsDraft
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 4);
    if (nextTerms.length === 0) return;
    setSavingTerms(true);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(card.eventId)}/news-terms`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ terms: nextTerms }),
      });
      if (res.ok) {
        setEditingTerms(false);
        await queryClient.invalidateQueries({ queryKey: ["news", card.eventId] });
      }
    } finally {
      setSavingTerms(false);
    }
  };

  const topTopic = card.topics[0]?.label;
  const leading = card.outcomes[0];
  const leadingPct = leading ? formatPricePct(leading.price) : "—";
  const leadingChange = leading ? formatChange24h(leading.change24h) : null;
  const leadingChangeColor =
    leadingChange?.direction === "up"
      ? "var(--up)"
      : leadingChange?.direction === "down"
        ? "var(--down)"
        : "var(--text-3)";
  const endStr = formatEndDate(card.endDate);
  const metaBottom = [formatVolume(card.volume24h), endStr].filter(Boolean).join(" · ");
  const longQuestion = card.question.length > 85;
  const extraCount = Math.max(0, card.outcomeCount - card.outcomes.length);
  const topHeadlines = newsQuery.data?.top ?? [];
  const topUrls = new Set(topHeadlines.map((h) => h.url));
  const recentHeadlines = (newsQuery.data?.recent ?? newsQuery.data?.headlines ?? []).filter(
    (h) => !topUrls.has(h.url),
  );
  const headlines = [...topHeadlines, ...recentHeadlines];

  const srSummary = [
    card.question,
    ...card.outcomes.map((o) => `${o.label} market price ${formatPricePct(o.price)}`),
    metaBottom,
  ].join(". ");

  return (
    <article
      role="article"
      aria-posinset={index + 1}
      aria-setsize={total}
      aria-labelledby={`q-${card.eventId}`}
      aria-describedby={`desc-${card.eventId}`}
      className="relative flex h-full w-full shrink-0 snap-start snap-always flex-col overflow-hidden"
    >
      <span id={`desc-${card.eventId}`} className="sr-only">
        {srSummary}
      </span>

      <div
        className="flex h-full w-full flex-col justify-between overflow-hidden px-5 py-4 lg:rounded-[22px] lg:border lg:px-6 lg:py-5"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
      >
        {/* Top carousel slide indicator bar */}
        <div className="shrink-0">
          <div className="flex items-center gap-1.5">
            {SLIDES.map((label, i) => {
              const active = i === slide;
              return (
                <button
                  key={label}
                  type="button"
                  onClick={() => goToSlide(i)}
                  className="flex flex-1 flex-col items-center gap-1.5 py-1"
                >
                  <span
                    className="h-[3px] w-full rounded-full transition-colors"
                    style={{
                      backgroundColor: active ? "var(--text)" : "var(--card-2)",
                    }}
                  />
                  <span
                    className="text-[11px] font-medium transition-colors"
                    style={{ color: active ? "var(--text)" : "var(--text-3)" }}
                  >
                    {label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Horizontal swipeable slide viewport */}
        <motion.div
          drag="x"
          dragDirectionLock
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.22}
          onDragEnd={handleDragEnd}
          style={{ touchAction: "pan-y" }}
          className="relative min-h-0 flex-1 overflow-hidden"
        >
          <AnimatePresence mode="wait" initial={false} custom={slideDir}>
            {/* SLIDE 0: MARKET */}
            {slide === 0 && (
              <motion.div
                key="slide-market"
                custom={slideDir}
                initial={{ x: slideDir > 0 ? 48 : -48, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: slideDir > 0 ? -48 : 48, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                className="flex h-full flex-col justify-between py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="truncate text-[13px]" style={{ color: "var(--text-2)" }}>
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
                          style={{ color: "var(--text)" }}
                        >
                          {topTopic}
                        </Link>
                      </>
                    ) : null}
                  </p>
                  <span className="text-[12px] tabular-nums" style={{ color: "var(--text-3)" }}>
                    {index + 1} / {total}
                  </span>
                </div>

                <div className="my-auto py-2">
                  <div className="flex items-start gap-3.5">
                    {card.imageUrl && (
                      <div
                        className="mt-0.5 h-12 w-12 shrink-0 overflow-hidden rounded-[12px] border"
                        style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
                      >
                        {/* Polymarket event image streamed via /api/img (never saved) */}
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/img?url=${encodeURIComponent(card.imageUrl)}`}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                      </div>
                    )}
                    <h2
                      id={`q-${card.eventId}`}
                      className={
                        longQuestion
                          ? "flex-1 text-[23px] font-semibold leading-[28px] tracking-[-0.02em]"
                          : "flex-1 text-[26px] font-semibold leading-[31px] tracking-[-0.022em]"
                      }
                      style={{ color: "var(--text)", textWrap: "balance" }}
                    >
                      {card.question}
                    </h2>
                  </div>

                  {leading && (
                    <div
                      className="mt-5 flex items-end justify-between border-b pb-4"
                      style={{ borderColor: "var(--line)" }}
                    >
                      <div>
                        <p
                          className="text-[11px] font-medium uppercase tracking-[0.06em]"
                          style={{ color: "var(--text-3)" }}
                        >
                          {copy.marketPrice} · {leading.label}
                        </p>
                        <div className="mt-1 flex items-baseline gap-2.5 tabular-nums">
                          <span
                            className="text-[42px] font-semibold leading-[44px] tracking-[-0.03em]"
                            style={{ color: "var(--text)" }}
                          >
                            {leadingPct}
                          </span>
                          {leadingChange && leadingChange.direction !== "flat" && (
                            <span
                              className="text-[16px] font-semibold"
                              style={{ color: leadingChangeColor }}
                            >
                              {leadingChange.text}
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="w-[120px] pb-1">
                        <Sparkline points={card.sparkline} fallbackPrice={leading.price} height={40} />
                      </div>
                    </div>
                  )}

                  <div className="mt-4">
                    <div className="mb-1 flex items-center justify-between">
                      <span
                        className="text-[11px] font-medium uppercase tracking-[0.06em]"
                        style={{ color: "var(--text-3)" }}
                      >
                        Outcomes
                      </span>
                      <span
                        className="text-[11px] font-medium uppercase tracking-[0.06em]"
                        style={{ color: "var(--text-3)" }}
                      >
                        {copy.change24h}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {card.outcomes.map((o) => (
                        <OutcomeRow key={`${o.marketId}-${o.label}`} outcome={o} />
                      ))}
                    </div>
                    {extraCount > 0 && (
                      <p className="mt-1.5 text-[12px]" style={{ color: "var(--text-2)" }}>
                        +{extraCount} more outcomes
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between text-[13px]">
                  <span className="tabular-nums" style={{ color: "var(--text-2)" }}>
                    {metaBottom}
                  </span>
                  <button
                    type="button"
                    onClick={() => goToSlide(1)}
                    className="inline-flex items-center gap-0.5 font-medium"
                    style={{ color: "var(--text-2)" }}
                  >
                    Headlines <ChevronRight size={15} />
                  </button>
                </div>
              </motion.div>
            )}

            {/* SLIDE 1: HEADLINES — TOP SOURCES FIRST, THEN RECENT UNDERNEATH */}
            {slide === 1 && (
              <motion.div
                key="slide-headlines"
                custom={slideDir}
                initial={{ x: slideDir > 0 ? 48 : -48, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: slideDir > 0 ? -48 : 48, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                className="flex h-full flex-col py-2"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div>
                    <p
                      className="text-[11px] font-medium uppercase tracking-[0.06em]"
                      style={{ color: "var(--text-3)" }}
                    >
                      {copy.publishedAround}
                    </p>
                    <p className="mt-0.5 line-clamp-1 text-[13px]" style={{ color: "var(--text-2)" }}>
                      {card.question}
                    </p>
                  </div>
                  <button
                    type="button"
                    aria-label={copy.editTerms}
                    onClick={() => {
                      setTermsDraft((newsQuery.data?.terms ?? []).join(", "));
                      setEditingTerms((v) => !v);
                    }}
                    className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
                    style={{ color: "var(--text-2)" }}
                  >
                    <SlidersHorizontal size={15} />
                  </button>
                </div>

                {editingTerms && (
                  <div className="mb-3 flex gap-2">
                    <input
                      type="text"
                      value={termsDraft}
                      onChange={(e) => setTermsDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void saveTerms();
                      }}
                      placeholder="Comma-separated topics"
                      className="h-9 flex-1 rounded-[8px] border px-3 text-[13px]"
                      style={{
                        backgroundColor: "var(--bg)",
                        borderColor: "var(--line)",
                        color: "var(--text)",
                      }}
                    />
                    <button
                      type="button"
                      disabled={savingTerms}
                      onClick={() => void saveTerms()}
                      className="h-9 rounded-[8px] px-3 text-[13px] font-semibold"
                      style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
                    >
                      Save
                    </button>
                  </div>
                )}

                <div className="flex-1 space-y-4 overflow-y-auto pr-0.5">
                  {newsQuery.isLoading ? (
                    Array.from({ length: 3 }).map((_, i) => (
                      <div
                        key={i}
                        className="h-24 rounded-[14px]"
                        style={{ backgroundColor: "var(--card-2)" }}
                      />
                    ))
                  ) : headlines.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                      <p className="text-[14px]" style={{ color: "var(--text-2)" }}>
                        {copy.noHeadlines}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setTermsDraft((newsQuery.data?.terms ?? []).join(", "));
                          setEditingTerms(true);
                        }}
                        className="h-9 rounded-[8px] border px-3.5 text-[13px]"
                        style={{ borderColor: "var(--line)", color: "var(--text)" }}
                      >
                        {copy.editTerms}
                      </button>
                    </div>
                  ) : (
                    <>
                      {/* 1. Top sources first */}
                      {topHeadlines.length > 0 && (
                        <div>
                          <p
                            className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em]"
                            style={{ color: "var(--text-2)" }}
                          >
                            Top sources
                          </p>
                          <div className="space-y-2">
                            {topHeadlines.map((h) => (
                              <a
                                key={h.url}
                                href={h.url}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                onClick={() => onOpenArticle(card.eventId)}
                                className="flex items-stretch gap-3 overflow-hidden rounded-[14px] border p-3 transition-colors"
                                style={{
                                  backgroundColor: "var(--card-2)",
                                  borderColor: "var(--line)",
                                }}
                              >
                                {h.imageUrl && (
                                  <div
                                    className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[10px]"
                                    style={{ backgroundColor: "var(--bg)" }}
                                  >
                                    {/* Real per-article thumbnail streamed via /api/img (never saved) */}
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={`/api/img?url=${encodeURIComponent(h.imageUrl)}`}
                                      alt=""
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                      }}
                                    />
                                  </div>
                                )}
                                <div className="flex min-w-0 flex-1 flex-col justify-between">
                                  <p
                                    className="line-clamp-2 text-[14px] font-medium leading-[19px]"
                                    style={{ color: "var(--text)" }}
                                  >
                                    {h.title}
                                  </p>
                                  <div
                                    className="mt-1.5 flex items-center justify-between text-[12px]"
                                    style={{ color: "var(--text-2)" }}
                                  >
                                    <span className="truncate">
                                      {h.domain} · {formatRelativeTime(h.publishedAt)}
                                    </span>
                                    <ExternalLink size={12} className="shrink-0" />
                                  </div>
                                </div>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* 2. Recent articles underneath */}
                      {recentHeadlines.length > 0 && (
                        <div>
                          <p
                            className="mb-2 text-[11px] font-semibold uppercase tracking-[0.06em]"
                            style={{ color: "var(--text-3)" }}
                          >
                            Recent
                          </p>
                          <div className="space-y-2">
                            {recentHeadlines.map((h) => (
                              <a
                                key={h.url}
                                href={h.url}
                                target="_blank"
                                rel="noopener noreferrer nofollow"
                                onClick={() => onOpenArticle(card.eventId)}
                                className="flex items-stretch gap-3 overflow-hidden rounded-[14px] border p-3 transition-colors"
                                style={{
                                  backgroundColor: "var(--card-2)",
                                  borderColor: "var(--line)",
                                }}
                              >
                                {h.imageUrl && (
                                  <div
                                    className="h-[72px] w-[72px] shrink-0 overflow-hidden rounded-[10px]"
                                    style={{ backgroundColor: "var(--bg)" }}
                                  >
                                    {/* eslint-disable-next-line @next/next/no-img-element */}
                                    <img
                                      src={`/api/img?url=${encodeURIComponent(h.imageUrl)}`}
                                      alt=""
                                      loading="lazy"
                                      className="h-full w-full object-cover"
                                      onError={(e) => {
                                        e.currentTarget.style.display = "none";
                                      }}
                                    />
                                  </div>
                                )}
                                <div className="flex min-w-0 flex-1 flex-col justify-between">
                                  <p
                                    className="line-clamp-2 text-[14px] font-medium leading-[19px]"
                                    style={{ color: "var(--text)" }}
                                  >
                                    {h.title}
                                  </p>
                                  <div
                                    className="mt-1.5 flex items-center justify-between text-[12px]"
                                    style={{ color: "var(--text-2)" }}
                                  >
                                    <span className="truncate">
                                      {h.domain} · {formatRelativeTime(h.publishedAt)}
                                    </span>
                                    <ExternalLink size={12} className="shrink-0" />
                                  </div>
                                </div>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </motion.div>
            )}

            {/* SLIDE 2: CHART & ACTIVITY */}
            {slide === 2 && (
              <motion.div
                key="slide-chart"
                custom={slideDir}
                initial={{ x: slideDir > 0 ? 48 : -48, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: slideDir > 0 ? -48 : 48, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                className="flex h-full flex-col justify-between py-2"
              >
                <div className="space-y-5 overflow-y-auto">
                  <p className="line-clamp-2 text-[15px] font-semibold" style={{ color: "var(--text)" }}>
                    {card.question}
                  </p>
                  <PriceChart
                    history={historyQuery.data}
                    range={range}
                    onRangeChange={setRange}
                    headlines={headlines}
                  />
                  <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                    <h3 className="mb-2.5 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
                      Activity, 24h
                    </h3>
                    <div className="grid grid-cols-3 gap-3 tabular-nums">
                      <div>
                        <p className="text-[20px] font-semibold">
                          {activityQuery.data?.trades24h ?? 0}
                        </p>
                        <p
                          className="text-[11px] font-medium uppercase tracking-[0.06em]"
                          style={{ color: "var(--text-3)" }}
                        >
                          Trades
                        </p>
                      </div>
                      <div>
                        <p className="text-[20px] font-semibold">
                          {formatVolume(activityQuery.data?.volume24hUsd ?? card.volume24h).replace(
                            " vol",
                            "",
                          )}
                        </p>
                        <p
                          className="text-[11px] font-medium uppercase tracking-[0.06em]"
                          style={{ color: "var(--text-3)" }}
                        >
                          Volume
                        </p>
                      </div>
                      <div>
                        <p className="text-[20px] font-semibold">
                          {activityQuery.data?.largestTradeUsd
                            ? formatVolume(activityQuery.data.largestTradeUsd).replace(" vol", "")
                            : "—"}
                        </p>
                        <p
                          className="text-[11px] font-medium uppercase tracking-[0.06em]"
                          style={{ color: "var(--text-3)" }}
                        >
                          Largest
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Other related bets available */}
                  {detailQuery.data && detailQuery.data.similar.length > 0 && (
                    <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                      <div className="mb-2 flex items-center justify-between">
                        <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
                          Related markets
                        </h3>
                        <span
                          className="text-[11px] font-medium uppercase tracking-[0.06em]"
                          style={{ color: "var(--text-3)" }}
                        >
                          {copy.marketPrice}
                        </span>
                      </div>
                      <div className="space-y-2">
                        {detailQuery.data.similar.slice(0, 4).map((sim) => (
                          <button
                            key={sim.eventId}
                            type="button"
                            onClick={() => onSelectEvent?.(sim.eventId)}
                            className="flex w-full items-center justify-between gap-3 rounded-[10px] border px-3 py-2.5 text-left"
                            style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
                          >
                            <span
                              className="line-clamp-1 flex-1 text-[13px]"
                              style={{ color: "var(--text)" }}
                            >
                              {sim.question}
                            </span>
                            {sim.outcomes[0] && (
                              <span
                                className="shrink-0 text-[13px] font-semibold tabular-nums"
                                style={{ color: "var(--text)" }}
                              >
                                {sim.outcomes[0].label} {formatPricePct(sim.outcomes[0].price)}
                              </span>
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <p className="pt-2 text-[11px]" style={{ color: "var(--text-3)" }}>
                  {copy.footer}
                </p>
              </motion.div>
            )}

            {/* SLIDE 3: RULES & SIMILAR */}
            {slide === 3 && (
              <motion.div
                key="slide-rules"
                custom={slideDir}
                initial={{ x: slideDir > 0 ? 48 : -48, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: slideDir > 0 ? -48 : 48, opacity: 0 }}
                transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
                className="flex h-full flex-col justify-between py-2"
              >
                <div className="space-y-5 overflow-y-auto">
                  <div>
                    <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
                      {[formatEndDate(card.endDate), "Polymarket"].filter(Boolean).join(" · ")}
                    </p>
                    <p
                      className="mt-2.5 text-[14px] leading-[22px]"
                      style={{ color: "var(--text)", textWrap: "pretty" }}
                    >
                      {detailQuery.data?.description ?? "Loading rules…"}
                    </p>
                  </div>

                  {detailQuery.data && detailQuery.data.similar.length > 0 && (
                    <div className="border-t pt-4" style={{ borderColor: "var(--line)" }}>
                      <h3
                        className="mb-2 text-[13px] font-semibold"
                        style={{ color: "var(--text-2)" }}
                      >
                        Similar markets
                      </h3>
                      <div className="space-y-2">
                        {detailQuery.data.similar.slice(0, 4).map((sim) => (
                          <button
                            key={sim.eventId}
                            type="button"
                            onClick={() => onSelectEvent?.(sim.eventId)}
                            className="flex w-full items-center justify-between gap-2 rounded-[10px] border px-3 py-2.5 text-left"
                            style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
                          >
                            <span className="line-clamp-1 text-[13px]" style={{ color: "var(--text)" }}>
                              {sim.question}
                            </span>
                            <ChevronRight size={14} style={{ color: "var(--text-3)" }} />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
                <p className="pt-2 text-[11px]" style={{ color: "var(--text-3)" }}>
                  {copy.footer}
                </p>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>

        {/* Bottom bar: Dislike / Like + slide arrows + Save / Share / More */}
        <div
          className="mt-2 flex shrink-0 items-center justify-between border-t pt-3.5"
          style={{ borderColor: "var(--line)" }}
        >
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label={copy.notInterested}
              title="Dislike"
              onClick={() => onDislike(card)}
              className="flex h-11 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--card-2)",
                borderColor: "var(--line)",
                color: "var(--down)",
              }}
            >
              <ThumbsDown size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>Dislike</span>
            </button>
            <button
              type="button"
              aria-label={copy.interested}
              title="Like"
              onClick={() => onLike(card)}
              className="flex h-11 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-transform active:scale-95"
              style={{
                backgroundColor: "var(--card-2)",
                borderColor: "var(--line)",
                color: "var(--up)",
              }}
            >
              <ThumbsUp size={17} strokeWidth={1.75} aria-hidden="true" />
              <span>Like</span>
            </button>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              type="button"
              aria-label="Previous slide"
              disabled={slide === 0}
              onClick={() => goToSlide(slide - 1)}
              className="flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-25"
              style={{ color: "var(--text-2)" }}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              aria-label="Next slide"
              disabled={slide === SLIDES.length - 1}
              onClick={() => goToSlide(slide + 1)}
              className="flex h-9 w-9 items-center justify-center rounded-full disabled:opacity-25"
              style={{ color: "var(--text-2)" }}
            >
              <ChevronRight size={18} />
            </button>

            <button
              type="button"
              aria-label={copy.save}
              aria-pressed={card.saved}
              onClick={() => onToggleSave(card)}
              className="flex h-9 w-9 items-center justify-center rounded-full active:scale-95"
              style={{ color: "var(--text)" }}
            >
              <Bookmark
                size={18}
                strokeWidth={1.6}
                fill={card.saved ? "currentColor" : "none"}
                aria-hidden="true"
              />
            </button>

            <button
              type="button"
              aria-label={copy.share}
              onClick={() => onShare(card)}
              className="flex h-9 w-9 items-center justify-center rounded-full active:scale-95"
              style={{ color: "var(--text)" }}
            >
              <Share2 size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label="More"
              onClick={() => onOpenMenu(card)}
              className="flex h-9 w-9 items-center justify-center rounded-full active:scale-95"
              style={{ color: "var(--text)" }}
            >
              <MoreHorizontal size={18} strokeWidth={1.6} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
