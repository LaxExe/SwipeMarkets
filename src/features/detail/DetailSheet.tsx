"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, ChevronLeft, Plus, Share2, X } from "lucide-react";
import { DWELL_SECONDS } from "@/shared/constants";
import type { ActivitySummary, EventDetail, Headline, PriceHistory } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatEndDate, formatPricePct, formatVolume } from "@/shared/format";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { OutcomeRow } from "@/features/feed/OutcomeRow";
import { PriceChart } from "./PriceChart";
import { HeadlinesSection } from "./HeadlinesSection";

export function DetailSheet({
  eventId,
  sessionId,
  onClose,
  onToggleSave,
  onPass,
  onShare,
  onSignal,
}: {
  eventId: string | null;
  sessionId: string;
  onClose: () => void;
  onToggleSave: (eventId: string, currentlySaved: boolean) => void;
  onPass: (eventId: string) => void;
  onShare: (slug: string, question: string) => void;
  onSignal: (payload: {
    eventId: string;
    type: "dwell" | "open_article" | "add_interest";
    topics?: string[];
  }) => void;
}) {
  const queryClient = useQueryClient();
  const [stack, setStack] = useState<string[]>([]);
  const [range, setRange] = useState<PriceHistory["range"]>("1w");
  const [expandRules, setExpandRules] = useState(false);
  const [followOpen, setFollowOpen] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<string[]>([]);

  const currentId = stack[stack.length - 1] ?? eventId;

  useEffect(() => {
    setStack([]);
    setRange("1w");
    setExpandRules(false);
    setFollowOpen(false);
  }, [eventId]);

  // Dwell signal (>= 8s) once per event per open
  useEffect(() => {
    if (!currentId) return;
    const timer = setTimeout(() => {
      onSignal({ eventId: currentId, type: "dwell" });
    }, DWELL_SECONDS * 1000);
    return () => clearTimeout(timer);
  }, [currentId, sessionId, onSignal]);

  const detailQuery = useQuery<EventDetail>({
    queryKey: ["event", currentId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(currentId!)}`);
      if (!res.ok) throw new Error("Failed to load event");
      return (await res.json()) as EventDetail;
    },
    enabled: Boolean(currentId),
  });

  const historyQuery = useQuery<PriceHistory>({
    queryKey: ["history", currentId, range],
    queryFn: async () => {
      const res = await fetch(
        `/api/events/${encodeURIComponent(currentId!)}/history?range=${range}`,
      );
      if (!res.ok) throw new Error("Failed to load history");
      return (await res.json()) as PriceHistory;
    },
    enabled: Boolean(currentId),
  });

  const activityQuery = useQuery<ActivitySummary>({
    queryKey: ["activity", currentId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(currentId!)}/activity`);
      if (!res.ok) throw new Error("Failed to load activity");
      return (await res.json()) as ActivitySummary;
    },
    enabled: Boolean(currentId),
  });

  const newsQuery = useQuery<{ headlines: Headline[]; terms: string[]; stale: boolean }>({
    queryKey: ["news", currentId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(currentId!)}/news`);
      if (!res.ok) throw new Error("Failed to load news");
      return (await res.json()) as { headlines: Headline[]; terms: string[]; stale: boolean };
    },
    enabled: Boolean(currentId),
  });

  const detail = detailQuery.data;

  const openFollowPicker = () => {
    if (!detail) return;
    setSelectedTopics(detail.topics.map((t) => t.slug));
    setFollowOpen(true);
  };

  const commitFollow = () => {
    if (!detail) return;
    onSignal({ eventId: detail.eventId, type: "add_interest", topics: selectedTopics });
    setFollowOpen(false);
  };

  return (
    <BottomSheet
      open={Boolean(eventId)}
      onClose={onClose}
      footer={
        detail ? (
          <div className="flex items-center justify-around">
            <button
              type="button"
              onClick={openFollowPicker}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 px-3 text-[11px]"
              style={{ color: "var(--text)" }}
            >
              <Plus size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>{copy.follow}</span>
            </button>
            <button
              type="button"
              onClick={() => onToggleSave(detail.eventId, detail.saved)}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 px-3 text-[11px]"
              style={{ color: "var(--text)" }}
            >
              <Bookmark
                size={20}
                strokeWidth={1.5}
                fill={detail.saved ? "currentColor" : "none"}
                aria-hidden="true"
              />
              <span>{copy.save}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onPass(detail.eventId);
                onClose();
              }}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 px-3 text-[11px]"
              style={{ color: "var(--text)" }}
            >
              <X size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>{copy.pass}</span>
            </button>
            <button
              type="button"
              onClick={() => onShare(detail.slug, detail.question)}
              className="flex min-h-[44px] flex-col items-center justify-center gap-1 px-3 text-[11px]"
              style={{ color: "var(--text)" }}
            >
              <Share2 size={20} strokeWidth={1.5} aria-hidden="true" />
              <span>{copy.share}</span>
            </button>
          </div>
        ) : undefined
      }
    >
      {stack.length > 0 && (
        <button
          type="button"
          onClick={() => setStack((s) => s.slice(0, -1))}
          className="mb-2 inline-flex items-center gap-1 text-[13px]"
          style={{ color: "var(--text-2)" }}
        >
          <ChevronLeft size={16} /> Back
        </button>
      )}

      {detailQuery.isLoading || !detail ? (
        <div className="space-y-4 py-4">
          <div className="h-6 w-3/4 rounded" style={{ backgroundColor: "var(--card-2)" }} />
          <div className="h-24 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
        </div>
      ) : followOpen ? (
        <div className="py-2">
          <h3 className="text-[17px] font-semibold" style={{ color: "var(--text)" }}>
            Follow topics
          </h3>
          <div className="mt-3 divide-y" style={{ borderColor: "var(--line)" }}>
            {detail.topics.map((t) => {
              const checked = selectedTopics.includes(t.slug);
              return (
                <label
                  key={t.slug}
                  className="flex h-12 cursor-pointer items-center justify-between text-[15px]"
                  style={{ borderColor: "var(--line)" }}
                >
                  <span>{t.label}</span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setSelectedTopics((prev) =>
                        checked ? prev.filter((x) => x !== t.slug) : [...prev, t.slug],
                      )
                    }
                  />
                </label>
              );
            })}
          </div>
          <div className="mt-4 flex gap-3">
            <button
              type="button"
              onClick={commitFollow}
              className="h-12 flex-1 rounded-[10px] text-[15px] font-semibold"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Done
            </button>
            <button
              type="button"
              onClick={() => setFollowOpen(false)}
              className="h-12 flex-1 rounded-[10px] border text-[15px]"
              style={{ borderColor: "var(--line)", color: "var(--text)" }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* 1. Header */}
          <div>
            <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
              {detail.category}
              {detail.topics[0] ? ` · ${detail.topics[0].label}` : ""}
            </p>
            <h2
              className="mt-1 text-[22px] font-semibold leading-[28px] tracking-[-0.015em]"
              style={{ color: "var(--text)", textWrap: "balance" }}
            >
              {detail.question}
            </h2>
            <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
              {[formatEndDate(detail.endDate), "Polymarket"].filter(Boolean).join(" · ")}
            </p>
          </div>

          {/* 2. All Outcomes */}
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span
                className="text-[11px] font-medium uppercase tracking-[0.06em]"
                style={{ color: "var(--text-3)" }}
              >
                {copy.marketPrice}
              </span>
              <span
                className="text-[11px] font-medium uppercase tracking-[0.06em]"
                style={{ color: "var(--text-3)" }}
              >
                {copy.change24h}
              </span>
            </div>
            <div className="space-y-2">
              {detail.allOutcomes.map((o) => (
                <OutcomeRow key={`${o.marketId}-${o.label}`} outcome={o} />
              ))}
            </div>
          </div>

          {/* 3. Chart */}
          <PriceChart
            history={historyQuery.data}
            range={range}
            onRangeChange={setRange}
            headlines={newsQuery.data?.headlines ?? []}
          />

          {/* 4. Rules */}
          {detail.description && (
            <div>
              <h3 className="mb-1.5 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
                Rules
              </h3>
              <p className="text-[15px] leading-[21px]" style={{ color: "var(--text)" }}>
                {expandRules || detail.description.length <= 280
                  ? detail.description
                  : `${detail.description.slice(0, 280)}…`}
              </p>
              {detail.description.length > 280 && (
                <button
                  type="button"
                  onClick={() => setExpandRules((v) => !v)}
                  className="mt-1 text-[13px] font-medium"
                  style={{ color: "var(--text-2)" }}
                >
                  {expandRules ? "Less" : "More"}
                </button>
              )}
            </div>
          )}

          {/* 5. News (Phase 3b) */}
          <HeadlinesSection
            eventId={detail.eventId}
            headlines={newsQuery.data?.headlines ?? []}
            terms={newsQuery.data?.terms ?? []}
            loading={newsQuery.isLoading}
            stale={newsQuery.data?.stale}
            onOpenArticle={() => onSignal({ eventId: detail.eventId, type: "open_article" })}
            onTermsUpdated={() => {
              void queryClient.invalidateQueries({ queryKey: ["news", detail.eventId] });
            }}
          />

          {/* 6. Activity, 24h (totals only, R7) */}
          <div>
            <h3 className="mb-2 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Activity, 24h
            </h3>
            <div className="grid grid-cols-3 gap-3 tabular-nums">
              <div>
                <p className="text-[20px] font-semibold leading-[24px]">
                  {activityQuery.data?.trades24h ?? 0}
                </p>
                <p
                  className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  Trades
                </p>
              </div>
              <div>
                <p className="text-[20px] font-semibold leading-[24px]">
                  {formatVolume(activityQuery.data?.volume24hUsd ?? detail.volume24h).replace(
                    " vol",
                    "",
                  )}
                </p>
                <p
                  className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  Volume
                </p>
              </div>
              <div>
                <p className="text-[20px] font-semibold leading-[24px]">
                  {activityQuery.data?.largestTradeUsd
                    ? formatVolume(activityQuery.data.largestTradeUsd).replace(" vol", "")
                    : "—"}
                </p>
                <p
                  className="mt-0.5 text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  Largest
                </p>
              </div>
            </div>
          </div>

          {/* 7. Similar */}
          {detail.similar.length > 0 && (
            <div>
              <h3 className="mb-2 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
                Similar
              </h3>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {detail.similar.map((sim) => (
                  <button
                    key={sim.eventId}
                    type="button"
                    onClick={() => setStack((s) => [...s, sim.eventId])}
                    className="w-[156px] shrink-0 rounded-[14px] border p-3 text-left"
                    style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
                  >
                    <p
                      className="line-clamp-2 text-[13px] font-medium leading-[18px]"
                      style={{ color: "var(--text)" }}
                    >
                      {sim.question}
                    </p>
                    {sim.outcomes[0] && (
                      <p
                        className="mt-2 text-[13px] font-semibold tabular-nums"
                        style={{ color: "var(--text-2)" }}
                      >
                        {sim.outcomes[0].label} {formatPricePct(sim.outcomes[0].price)}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* 9. Legal footer */}
          <p className="pb-2 text-[11px] leading-[14px]" style={{ color: "var(--text-3)" }}>
            {copy.footer}
          </p>
        </div>
      )}
    </BottomSheet>
  );
}
