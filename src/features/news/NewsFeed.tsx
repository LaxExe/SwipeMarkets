"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { RefreshCw, X } from "lucide-react";
import { CATEGORIES, type NewsStoryView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatPricePct, formatRelativeTime } from "@/shared/format";
import { CategoryIcon } from "@/components/ui/CategoryIcon";
import type { MoverRing } from "@/server/matching/stories";
import { StoryViewer } from "./StoryViewer";

const FILTER_TABS = ["All", ...CATEGORIES.filter((c) => c !== "Other")] as const;

export function NewsFeed({ initialTopic = "" }: { initialTopic?: string }) {
  const router = useRouter();
  const [sort, setSort] = useState<"latest" | "active">("latest");
  const [category, setCategory] = useState<string>("All");
  const [topic, setTopic] = useState<string>(initialTopic);
  const [activeRingId, setActiveRingId] = useState<string | null>(null);
  const [seenRings, setSeenRings] = useState<Record<string, number>>({});

  useEffect(() => {
    setTopic(initialTopic);
  }, [initialTopic]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("sm.movers.seen.v1");
      if (raw) setSeenRings(JSON.parse(raw) as Record<string, number>);
    } catch {
      // ignore
    }
  }, []);

  const markRingSeen = (ringId: string) => {
    setSeenRings((prev) => {
      const next = { ...prev, [ringId]: Date.now() };
      try {
        window.localStorage.setItem("sm.movers.seen.v1", JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const moversQuery = useQuery<{ rings: MoverRing[] }>({
    queryKey: ["movers"],
    queryFn: async () => {
      const res = await fetch("/api/movers");
      if (!res.ok) throw new Error("Failed to load movers");
      return (await res.json()) as { rings: MoverRing[] };
    },
  });

  const trendingQuery = useQuery<{ topics: Array<{ slug: string; label: string }> }>({
    queryKey: ["trending"],
    queryFn: async () => {
      const res = await fetch("/api/trending");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { topics: Array<{ slug: string; label: string }> };
    },
  });

  const newsQuery = useQuery<{ stories: NewsStoryView[]; nextCursor: string | null }>({
    queryKey: ["news-feed", sort, category, topic],
    queryFn: async () => {
      const params = new URLSearchParams({ sort });
      if (topic) params.set("topic", topic);
      else if (category !== "All") params.set("category", category);
      const res = await fetch(`/api/news?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load news");
      return (await res.json()) as { stories: NewsStoryView[]; nextCursor: string | null };
    },
  });

  const rings = moversQuery.data?.rings ?? [];
  const stories = newsQuery.data?.stories ?? [];
  const trendingTopics = trendingQuery.data?.topics ?? [];
  const twelveHoursAgo = Date.now() - 12 * 60 * 60 * 1000;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col lg:pt-4">
      {/* Top bar */}
      <header
        className="flex h-[52px] items-center justify-between px-5"
        style={{ backgroundColor: "var(--bg)" }}
      >
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabNews}
        </h1>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSort((s) => (s === "latest" ? "active" : "latest"))}
            className="text-[13px] font-medium"
            style={{ color: "var(--text-2)" }}
          >
            {sort === "latest" ? "Latest ⌄" : "Most active ⌄"}
          </button>
          <button
            type="button"
            aria-label="Refresh"
            onClick={() => {
              void moversQuery.refetch();
              void newsQuery.refetch();
            }}
            className="flex h-9 w-9 items-center justify-center"
            style={{ color: "var(--text-2)" }}
          >
            <RefreshCw size={17} strokeWidth={1.5} />
          </button>
        </div>
      </header>

      {/* Movers stories rail */}
      {rings.length > 0 && (
        <div className="flex gap-4 overflow-x-auto px-5 py-3">
          {rings.map((ring) => {
            const seenAt = seenRings[ring.id] ?? 0;
            const seen = seenAt > twelveHoursAgo;
            return (
              <button
                key={ring.id}
                type="button"
                onClick={() => setActiveRingId(ring.id)}
                className="flex shrink-0 flex-col items-center gap-1.5"
              >
                <span
                  className="flex h-[60px] w-[60px] items-center justify-center rounded-full"
                  style={{
                    backgroundColor: "var(--card)",
                    border: seen ? "1px solid var(--line)" : "2px solid var(--text)",
                    color: "var(--text)",
                  }}
                >
                  <CategoryIcon category={ring.category} size={24} />
                </span>
                <span
                  className="max-w-[64px] truncate text-[11px] font-medium"
                  style={{ color: seen ? "var(--text-2)" : "var(--text)" }}
                >
                  {ring.label}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* Category text tabs (no pill chips per §5.4) */}
      <div
        className="flex gap-5 overflow-x-auto border-b px-5"
        style={{ borderColor: "var(--line)" }}
      >
        {FILTER_TABS.map((tab) => {
          const active = !topic && tab === category;
          return (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setTopic("");
                setCategory(tab);
              }}
              className="shrink-0 py-2.5 text-[14px] font-medium"
              style={{
                color: active ? "var(--text)" : "var(--text-2)",
                borderBottom: active ? "2px solid var(--text)" : "2px solid transparent",
              }}
            >
              {tab}
            </button>
          );
        })}
      </div>

      {/* Topic chips row — tap any topic to load news for it */}
      {(trendingTopics.length > 0 || topic) && (
        <div className="flex items-center gap-2 overflow-x-auto px-5 pt-3 pb-1">
          {topic && !trendingTopics.some((t) => t.label.toLowerCase() === topic.toLowerCase()) && (
            <button
              type="button"
              onClick={() => setTopic("")}
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              {topic}
              <X size={12} />
            </button>
          )}
          {trendingTopics.slice(0, 10).map((t) => {
            const selected = topic.toLowerCase() === t.label.toLowerCase();
            return (
              <button
                key={t.slug}
                type="button"
                onClick={() => setTopic(selected ? "" : t.label)}
                className="h-8 shrink-0 rounded-full px-3 text-[13px]"
                style={{
                  backgroundColor: selected ? "var(--text)" : "var(--card-2)",
                  color: selected ? "var(--bg)" : "var(--text)",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Stories list */}
      <div className="divide-y px-5" style={{ borderColor: "var(--line)" }}>
        {newsQuery.isLoading ? (
          <div className="space-y-4 py-6">
            <div className="h-24 rounded-[14px]" style={{ backgroundColor: "var(--card)" }} />
            <div className="h-24 rounded-[14px]" style={{ backgroundColor: "var(--card)" }} />
          </div>
        ) : stories.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-[15px]" style={{ color: "var(--text-2)" }}>
              {copy.noHeadlines}
            </p>
          </div>
        ) : (
          stories.map((story) => {
            const leadWithImg = story.lead as typeof story.lead & { imageUrl?: string };
            return (
              <article key={story.id} className="py-5" style={{ borderColor: "var(--line)" }}>
                <div className="flex items-start gap-4">
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px]" style={{ color: "var(--text-2)" }}>
                      {story.lead.domain} · {formatRelativeTime(story.lead.publishedAt)}
                    </p>
                    <a
                      href={story.lead.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="mt-1.5 line-clamp-3 block text-[17px] font-semibold leading-[23px] tracking-[-0.005em] hover:underline"
                      style={{ color: "var(--text)", textWrap: "balance" }}
                    >
                      {story.lead.title}
                    </a>
                    {story.moreSources > 0 && (
                      <p className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
                        +{story.moreSources} sources
                      </p>
                    )}
                  </div>
                  {leadWithImg.imageUrl && (
                    <div
                      className="h-[80px] w-[104px] shrink-0 overflow-hidden rounded-[12px] border"
                      style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={`/api/img?url=${encodeURIComponent(leadWithImg.imageUrl)}`}
                        alt=""
                        loading="lazy"
                        className="h-full w-full object-cover"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    </div>
                  )}
                </div>

              <p
                className="mt-3 text-[11px] font-medium uppercase tracking-[0.06em]"
                style={{ color: "var(--text-3)" }}
              >
                {copy.marketPrice}
              </p>
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {story.markets.map((m) => (
                  <button
                    key={m.eventId}
                    type="button"
                    onClick={() => router.push(`/?startAt=${encodeURIComponent(m.eventId)}`)}
                    className="w-[172px] shrink-0 rounded-[14px] border p-3 text-left"
                    style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
                  >
                    <p
                      className="line-clamp-2 text-[14px] leading-[19px]"
                      style={{ color: "var(--text)" }}
                    >
                      {m.question}
                    </p>
                    {m.outcomes[0] && (
                      <p
                        className="mt-2 text-[15px] font-semibold tabular-nums"
                        style={{ color: "var(--text)" }}
                      >
                        {m.outcomes[0].label} {formatPricePct(m.outcomes[0].price)}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            </article>
            );
          })
        )}
      </div>

      {/* Full-screen Story Viewer */}
      {activeRingId && (
        <StoryViewer
          rings={rings}
          initialRingId={activeRingId}
          onClose={() => setActiveRingId(null)}
          onRingComplete={markRingSeen}
          onViewMarket={(eventId) => {
            setActiveRingId(null);
            router.push(`/?startAt=${encodeURIComponent(eventId)}`);
          }}
        />
      )}
    </div>
  );
}
