"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight, ExternalLink, SlidersHorizontal } from "lucide-react";
import type { ActivitySummary, CardView, EventDetail, Headline, PriceHistory } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatEndDate, formatRelativeTime, formatVolume } from "@/shared/format";
import { OutcomeRow } from "./OutcomeRow";
import { PriceChart } from "@/features/detail/PriceChart";

interface ArticleBodyResponse {
  url: string;
  finalUrl: string;
  domain: string;
  title: string;
  paragraphs: string[];
  readingTimeMin: number;
  blocked: boolean;
}

export function CompanionNewsPanel({
  card,
  onOpenArticle,
  onSelectEvent,
}: {
  card: CardView | null;
  onOpenArticle: (eventId: string) => void;
  onSelectEvent?: (eventId: string) => void;
}) {
  const queryClient = useQueryClient();
  const [panelTab, setPanelTab] = useState<"news" | "chart" | "rules">("news");
  const [storyIdx, setStoryIdx] = useState(0);
  const [range, setRange] = useState<PriceHistory["range"]>("1w");
  const [editingTerms, setEditingTerms] = useState(false);
  const [termsDraft, setTermsDraft] = useState("");
  const [savingTerms, setSavingTerms] = useState(false);

  const eventId = card?.eventId ?? null;

  // Reset story index when scrolling to a new card
  useEffect(() => {
    setStoryIdx(0);
    setEditingTerms(false);
  }, [eventId]);

  const newsQuery = useQuery<{ headlines: Headline[]; terms: string[]; stale: boolean }>({
    queryKey: ["news", eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId!)}/news`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { headlines: Headline[]; terms: string[]; stale: boolean };
    },
    enabled: Boolean(eventId),
  });

  const headlines = newsQuery.data?.headlines ?? [];
  const activeHeadline = headlines[storyIdx] ?? headlines[0] ?? null;

  // Fetch readable plain-text paragraphs for the active story
  const articleQuery = useQuery<ArticleBodyResponse>({
    queryKey: ["article-body", activeHeadline?.url ?? ""],
    queryFn: async () => {
      const res = await fetch(
        `/api/news/article?url=${encodeURIComponent(activeHeadline!.url)}`,
      );
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as ArticleBodyResponse;
    },
    enabled: Boolean(activeHeadline?.url) && panelTab === "news",
    staleTime: 30 * 60 * 1000,
  });

  // Record open_article signal when user reads an article
  useEffect(() => {
    if (eventId && activeHeadline && articleQuery.data && !articleQuery.data.blocked) {
      onOpenArticle(eventId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [eventId, activeHeadline?.url]);

  const detailQuery = useQuery<EventDetail>({
    queryKey: ["event", eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId!)}`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as EventDetail;
    },
    enabled: Boolean(eventId) && panelTab !== "news",
  });

  const historyQuery = useQuery<PriceHistory>({
    queryKey: ["history", eventId, range],
    queryFn: async () => {
      const res = await fetch(
        `/api/events/${encodeURIComponent(eventId!)}/history?range=${range}`,
      );
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as PriceHistory;
    },
    enabled: Boolean(eventId) && panelTab === "chart",
  });

  const activityQuery = useQuery<ActivitySummary>({
    queryKey: ["activity", eventId],
    queryFn: async () => {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId!)}/activity`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as ActivitySummary;
    },
    enabled: Boolean(eventId) && panelTab === "chart",
  });

  const saveTerms = async () => {
    if (!eventId) return;
    const nextTerms = termsDraft
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 4);
    if (nextTerms.length === 0) return;
    setSavingTerms(true);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/news-terms`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ terms: nextTerms }),
      });
      if (res.ok) {
        setEditingTerms(false);
        setStoryIdx(0);
        await queryClient.invalidateQueries({ queryKey: ["news", eventId] });
      }
    } finally {
      setSavingTerms(false);
    }
  };

  if (!card) {
    return (
      <div
        className="flex h-full flex-col items-center justify-center rounded-[20px] border p-6 text-center"
        style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
      >
        <p className="text-[14px]" style={{ color: "var(--text-3)" }}>
          Select a market to read related news.
        </p>
      </div>
    );
  }

  return (
    <aside
      aria-label="Related news and market context"
      className="flex h-full flex-col overflow-hidden rounded-[20px] border"
      style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
    >
      {/* Panel top bar: News / Chart / Rules */}
      <div
        className="flex shrink-0 items-center justify-between border-b px-5"
        style={{ borderColor: "var(--line)" }}
      >
        <div className="flex gap-5">
          {(
            [
              { id: "news", label: `News${headlines.length > 0 ? ` · ${headlines.length}` : ""}` },
              { id: "chart", label: "Chart" },
              { id: "rules", label: "Rules" },
            ] as const
          ).map((t) => {
            const active = panelTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanelTab(t.id)}
                className="py-3.5 text-[14px] font-medium transition-colors"
                style={{
                  color: active ? "var(--text)" : "var(--text-2)",
                  borderBottom: active ? "2px solid var(--text)" : "2px solid transparent",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {panelTab === "news" && (
          <button
            type="button"
            aria-label={copy.editTerms}
            title={copy.editTerms}
            onClick={() => {
              setTermsDraft((newsQuery.data?.terms ?? []).join(", "));
              setEditingTerms((v) => !v);
            }}
            className="flex h-9 w-9 items-center justify-center rounded-full"
            style={{ color: editingTerms ? "var(--text)" : "var(--text-2)" }}
          >
            <SlidersHorizontal size={16} strokeWidth={1.6} />
          </button>
        )}
      </div>

      {/* Inline search terms editor */}
      {panelTab === "news" && editingTerms && (
        <div
          className="shrink-0 border-b px-5 py-3"
          style={{ borderColor: "var(--line)", backgroundColor: "var(--card-2)" }}
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={termsDraft}
              onChange={(e) => setTermsDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveTerms();
              }}
              aria-label="News search terms"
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
              className="h-9 rounded-[8px] px-3.5 text-[13px] font-semibold"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Update
            </button>
          </div>
        </div>
      )}

      {/* TAB 1: Focused One-Story-at-a-Time News Reader */}
      {panelTab === "news" && (
        <>
          {/* Compact story selector strip */}
          {headlines.length > 1 && (
            <div
              className="flex shrink-0 items-center gap-1.5 overflow-x-auto border-b px-5 py-2.5"
              style={{ borderColor: "var(--line)" }}
            >
              {headlines.map((h, i) => {
                const selected = i === storyIdx;
                return (
                  <button
                    key={h.url}
                    type="button"
                    onClick={() => setStoryIdx(i)}
                    className="h-7 shrink-0 rounded-full px-3 text-[12px] font-medium transition-colors"
                    style={{
                      backgroundColor: selected ? "var(--text)" : "var(--card-2)",
                      color: selected ? "var(--bg)" : "var(--text-2)",
                    }}
                  >
                    {h.domain.split(".")[0]}
                  </button>
                );
              })}
            </div>
          )}

          {/* Scrollable single-story reading canvas (zero visible scrollbar) */}
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {newsQuery.isLoading ? (
              <div className="space-y-4">
                <div className="h-3 w-32 rounded" style={{ backgroundColor: "var(--card-2)" }} />
                <div className="h-6 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                <div className="h-6 w-4/5 rounded" style={{ backgroundColor: "var(--card-2)" }} />
                <div className="mt-6 space-y-2.5">
                  <div className="h-4 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                  <div className="h-4 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                  <div className="h-4 w-3/4 rounded" style={{ backgroundColor: "var(--card-2)" }} />
                </div>
              </div>
            ) : !activeHeadline ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 py-12 text-center">
                <p className="text-[15px]" style={{ color: "var(--text-2)" }}>
                  {copy.noHeadlines}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setTermsDraft((newsQuery.data?.terms ?? []).join(", "));
                    setEditingTerms(true);
                  }}
                  className="h-9 rounded-[8px] border px-4 text-[13px] font-medium"
                  style={{ borderColor: "var(--line)", color: "var(--text)" }}
                >
                  {copy.editTerms}
                </button>
              </div>
            ) : (
              <article>
                <p
                  className="text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  {copy.publishedAround}
                </p>

                <h2
                  className="mt-2 text-[20px] font-semibold leading-[26px] tracking-[-0.015em]"
                  style={{ color: "var(--text)", textWrap: "balance" }}
                >
                  {activeHeadline.title}
                </h2>

                <div
                  className="mt-2 flex items-center justify-between text-[13px]"
                  style={{ color: "var(--text-2)" }}
                >
                  <span>
                    {activeHeadline.domain} · {formatRelativeTime(activeHeadline.publishedAt)}
                    {articleQuery.data && !articleQuery.data.blocked
                      ? ` · ${articleQuery.data.readingTimeMin} min read`
                      : ""}
                  </span>
                  <a
                    href={articleQuery.data?.finalUrl ?? activeHeadline.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1 font-medium hover:underline"
                    style={{ color: "var(--text)" }}
                  >
                    Source <ExternalLink size={12} />
                  </a>
                </div>

                <div className="mt-5 border-t pt-5" style={{ borderColor: "var(--line)" }}>
                  {articleQuery.isLoading ? (
                    <div className="space-y-3">
                      <div className="h-4 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                      <div className="h-4 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                      <div className="h-4 w-5/6 rounded" style={{ backgroundColor: "var(--card-2)" }} />
                      <div className="h-4 w-full rounded" style={{ backgroundColor: "var(--card-2)" }} />
                    </div>
                  ) : articleQuery.data && articleQuery.data.paragraphs.length > 0 ? (
                    <div
                      className="space-y-4 text-[15px] leading-[24px]"
                      style={{ color: "var(--text)", textWrap: "pretty" }}
                    >
                      {articleQuery.data.paragraphs.map((p, i) => (
                        <p key={i}>{p}</p>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-4">
                      <p className="text-[14px] leading-[21px]" style={{ color: "var(--text-2)" }}>
                        Full text isn&apos;t available inline for this publisher.
                      </p>
                      <a
                        href={articleQuery.data?.finalUrl ?? activeHeadline.url}
                        target="_blank"
                        rel="noopener noreferrer nofollow"
                        className="inline-flex h-10 items-center gap-2 rounded-[10px] border px-4 text-[14px] font-medium"
                        style={{
                          backgroundColor: "var(--card-2)",
                          borderColor: "var(--line)",
                          color: "var(--text)",
                        }}
                      >
                        Read on {activeHeadline.domain} <ExternalLink size={14} />
                      </a>
                    </div>
                  )}
                </div>
              </article>
            )}
          </div>

          {/* Story pager footer */}
          {headlines.length > 1 && (
            <div
              className="flex shrink-0 items-center justify-between border-t px-5 py-3"
              style={{ borderColor: "var(--line)" }}
            >
              <button
                type="button"
                disabled={storyIdx === 0}
                onClick={() => setStoryIdx((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-1 text-[13px] font-medium disabled:opacity-30"
                style={{ color: "var(--text)" }}
              >
                <ChevronLeft size={16} /> Prev story
              </button>
              <span className="text-[12px] tabular-nums" style={{ color: "var(--text-2)" }}>
                {storyIdx + 1} / {headlines.length}
              </span>
              <button
                type="button"
                disabled={storyIdx >= headlines.length - 1}
                onClick={() => setStoryIdx((i) => Math.min(headlines.length - 1, i + 1))}
                className="inline-flex items-center gap-1 text-[13px] font-medium disabled:opacity-30"
                style={{ color: "var(--text)" }}
              >
                Next story <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}

      {/* TAB 2: Chart & Activity */}
      {panelTab === "chart" && (
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <PriceChart
            history={historyQuery.data}
            range={range}
            onRangeChange={setRange}
            headlines={headlines}
          />

          <div className="border-t pt-5" style={{ borderColor: "var(--line)" }}>
            <h3 className="mb-3 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Activity, 24h
            </h3>
            <div className="grid grid-cols-3 gap-4 tabular-nums">
              <div>
                <p className="text-[20px] font-semibold leading-[24px]">
                  {activityQuery.data?.trades24h ?? 0}
                </p>
                <p
                  className="mt-1 text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  Trades
                </p>
              </div>
              <div>
                <p className="text-[20px] font-semibold leading-[24px]">
                  {formatVolume(activityQuery.data?.volume24hUsd ?? card.volume24h).replace(
                    " vol",
                    "",
                  )}
                </p>
                <p
                  className="mt-1 text-[11px] font-medium uppercase tracking-[0.06em]"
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
                  className="mt-1 text-[11px] font-medium uppercase tracking-[0.06em]"
                  style={{ color: "var(--text-3)" }}
                >
                  Largest
                </p>
              </div>
            </div>
          </div>

          <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
            {copy.footer}
          </p>
        </div>
      )}

      {/* TAB 3: Rules, All Outcomes & Similar */}
      {panelTab === "rules" && (
        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5">
          <div>
            <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
              {[formatEndDate(card.endDate), "Polymarket"].filter(Boolean).join(" · ")}
            </p>
            {detailQuery.data?.description ? (
              <p
                className="mt-3 text-[14px] leading-[22px]"
                style={{ color: "var(--text)", textWrap: "pretty" }}
              >
                {detailQuery.data.description}
              </p>
            ) : (
              <p className="mt-3 text-[14px]" style={{ color: "var(--text-2)" }}>
                No rules summary provided.
              </p>
            )}
          </div>

          {detailQuery.data && detailQuery.data.allOutcomes.length > 0 && (
            <div className="border-t pt-5" style={{ borderColor: "var(--line)" }}>
              <div className="mb-2 flex items-center justify-between">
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
                {detailQuery.data.allOutcomes.map((o) => (
                  <OutcomeRow key={`${o.marketId}-${o.label}`} outcome={o} />
                ))}
              </div>
            </div>
          )}

          {detailQuery.data && detailQuery.data.similar.length > 0 && (
            <div className="border-t pt-5" style={{ borderColor: "var(--line)" }}>
              <h3 className="mb-2.5 text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
                Similar markets
              </h3>
              <div className="space-y-2">
                {detailQuery.data.similar.slice(0, 5).map((sim) => (
                  <button
                    key={sim.eventId}
                    type="button"
                    onClick={() => onSelectEvent?.(sim.eventId)}
                    className="flex w-full items-center justify-between gap-3 rounded-[10px] border px-3.5 py-2.5 text-left"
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

          <p className="text-[11px]" style={{ color: "var(--text-3)" }}>
            {copy.footer}
          </p>
        </div>
      )}
    </aside>
  );
}
