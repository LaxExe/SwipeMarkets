"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Search, X } from "lucide-react";
import type { CardView, NewsStoryView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatPricePct, formatRelativeTime } from "@/shared/format";
import { useSession } from "@/stores/session";

const RECENT_KEY = "sm.recentSearches.v1";

export function ExploreView({ initialQuery = "" }: { initialQuery?: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useSession((s) => s.showToast);

  const [input, setInput] = useState(initialQuery);
  const [debounced, setDebounced] = useState(initialQuery.trim());
  const [focused, setFocused] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);

  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(RECENT_KEY);
      if (raw) setRecent(JSON.parse(raw) as string[]);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      const trimmed = input.trim();
      setDebounced(trimmed);
      if (trimmed.length >= 2) {
        setRecent((prev) => {
          const next = [trimmed, ...prev.filter((x) => x.toLowerCase() !== trimmed.toLowerCase())].slice(0, 8);
          try {
            window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
          } catch {
            // ignore
          }
          return next;
        });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [input]);

  const trendingQuery = useQuery<{ topics: Array<{ slug: string; label: string }> }>({
    queryKey: ["trending"],
    queryFn: async () => {
      const res = await fetch("/api/trending");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { topics: Array<{ slug: string; label: string }> };
    },
  });

  const exploreQuery = useQuery<{ cards: CardView[]; nextCursor: string | null }>({
    queryKey: ["explore"],
    queryFn: async () => {
      const res = await fetch("/api/explore");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { cards: CardView[]; nextCursor: string | null };
    },
    enabled: debounced.length < 2,
  });

  const searchQuery = useQuery<{
    topics: Array<{ slug: string; label: string }>;
    markets: CardView[];
  }>({
    queryKey: ["search", debounced],
    queryFn: async () => {
      const res = await fetch(`/api/search?q=${encodeURIComponent(debounced)}&type=all`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as {
        topics: Array<{ slug: string; label: string }>;
        markets: CardView[];
      };
    },
    enabled: debounced.length >= 2,
  });

  const topicNewsQuery = useQuery<{ stories: NewsStoryView[] }>({
    queryKey: ["topic-news", debounced],
    queryFn: async () => {
      const res = await fetch(`/api/news?topic=${encodeURIComponent(debounced)}`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { stories: NewsStoryView[] };
    },
    enabled: debounced.length >= 2,
  });

  const isSearching = debounced.length >= 2;
  const gridCards = isSearching ? (searchQuery.data?.markets ?? []) : (exploreQuery.data?.cards ?? []);
  const topics = isSearching ? (searchQuery.data?.topics ?? []) : (trendingQuery.data?.topics ?? []);
  const topicStories = topicNewsQuery.data?.stories ?? [];

  const handleSaveAsFeed = async () => {
    if (!debounced) return;
    const res = await fetch("/api/feeds", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name: debounced.slice(0, 40),
        include: [debounced],
        exclude: [],
      }),
    });
    if (res.ok) {
      showToast({ message: copy.saved });
      void queryClient.invalidateQueries({ queryKey: ["custom-feeds"] });
    }
  };

  const removeRecent = (term: string) => {
    setRecent((prev) => {
      const next = prev.filter((x) => x !== term);
      try {
        window.localStorage.setItem(RECENT_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <div className="mx-auto w-full max-w-[920px] px-5 pt-4 pb-8 lg:px-8 lg:pt-6">
      {/* Search field (40px, pill/10px radius, --card) */}
      <div className="relative flex items-center">
        <Search
          size={16}
          strokeWidth={1.75}
          className="pointer-events-none absolute left-3.5"
          style={{ color: "var(--text-2)" }}
          aria-hidden="true"
        />
        <input
          type="search"
          value={input}
          onFocus={() => setFocused(true)}
          onBlur={() => setTimeout(() => setFocused(false), 150)}
          onChange={(e) => setInput(e.target.value)}
          placeholder="Search"
          aria-label="Search markets and topics"
          className="h-10 w-full rounded-full pl-9 pr-9 text-[15px]"
          style={{
            backgroundColor: "var(--card)",
            color: "var(--text)",
            border: "1px solid var(--line)",
          }}
        />
        {input && (
          <button
            type="button"
            aria-label="Clear search"
            onClick={() => {
              setInput("");
              setDebounced("");
            }}
            className="absolute right-2 flex h-7 w-7 items-center justify-center"
            style={{ color: "var(--text-2)" }}
          >
            <X size={15} />
          </button>
        )}
      </div>

      {/* Recent searches when focused & empty */}
      {focused && !input && recent.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {recent.map((term) => (
            <span
              key={term}
              className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px]"
              style={{ backgroundColor: "var(--card-2)", color: "var(--text)" }}
            >
              <button type="button" onClick={() => setInput(term)}>
                {term}
              </button>
              <button
                type="button"
                aria-label={`Remove ${term}`}
                onClick={() => removeRecent(term)}
                style={{ color: "var(--text-2)" }}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      {/* Trending / matching topic chips */}
      {(topics.length > 0 || (isSearching && gridCards.length > 0)) && (
        <div className="mt-3 flex items-center gap-2 overflow-x-auto pb-1">
          {topics.map((t) => (
            <button
              key={t.slug}
              type="button"
              onClick={() => setInput(t.label)}
              className="h-8 shrink-0 rounded-full px-3 text-[13px]"
              style={{ backgroundColor: "var(--card-2)", color: "var(--text)" }}
            >
              {t.label}
            </button>
          ))}
          {isSearching && gridCards.length > 0 && (
            <button
              type="button"
              onClick={() => void handleSaveAsFeed()}
              className="h-8 shrink-0 px-2 text-[13px] font-medium"
              style={{ color: "var(--text-2)" }}
            >
              {copy.saveAsFeed}
            </button>
          )}
        </div>
      )}

      {/* Topic news when a topic is tapped or searched */}
      {isSearching && (topicNewsQuery.isLoading || topicStories.length > 0) && (
        <div className="mt-4">
          <div className="mb-2 flex items-center justify-between">
            <span
              className="text-[11px] font-medium uppercase tracking-[0.06em]"
              style={{ color: "var(--text-3)" }}
            >
              {copy.tabNews}
            </span>
            <button
              type="button"
              onClick={() => router.push(`/news?topic=${encodeURIComponent(debounced)}`)}
              className="text-[12px]"
              style={{ color: "var(--text-2)" }}
            >
              More
            </button>
          </div>
          {topicNewsQuery.isLoading ? (
            <div className="space-y-2">
              <div className="h-12 rounded-[10px]" style={{ backgroundColor: "var(--card)" }} />
              <div className="h-12 rounded-[10px]" style={{ backgroundColor: "var(--card)" }} />
            </div>
          ) : (
            <div
              className="divide-y rounded-[14px] border px-3.5"
              style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
            >
              {topicStories.slice(0, 4).map((s) => (
                <a
                  key={s.id}
                  href={s.lead.url}
                  target="_blank"
                  rel="noopener noreferrer nofollow"
                  className="block py-3"
                  style={{ borderColor: "var(--line)" }}
                >
                  <p className="line-clamp-2 text-[14px] font-medium leading-[19px]" style={{ color: "var(--text)" }}>
                    {s.lead.title}
                  </p>
                  <p className="mt-0.5 text-[12px]" style={{ color: "var(--text-2)" }}>
                    {s.lead.domain} · {formatRelativeTime(s.lead.publishedAt)}
                  </p>
                </a>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Grid-level MARKET PRICE caption (R4) */}
      <div className="mt-4 mb-2 flex items-center justify-between">
        <span
          className="text-[11px] font-medium uppercase tracking-[0.06em]"
          style={{ color: "var(--text-3)" }}
        >
          {copy.marketPrice}
        </span>
      </div>

      {/* 2-column natural masonry grid */}
      {(isSearching ? searchQuery.isLoading : exploreQuery.isLoading) ? (
        <div className="grid grid-cols-2 gap-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-32 rounded-[14px]"
              style={{ backgroundColor: "var(--card)" }}
            />
          ))}
        </div>
      ) : gridCards.length === 0 ? (
        <p className="py-12 text-center text-[15px]" style={{ color: "var(--text-2)" }}>
          {copy.noMatches}
        </p>
      ) : (
        <div className="columns-2 gap-3 space-y-3 md:columns-3">
          {gridCards.map((card) => (
            <button
              key={card.eventId}
              type="button"
              onClick={() =>
                router.push(
                  `/explore/reel?start=${encodeURIComponent(card.eventId)}${debounced ? `&q=${encodeURIComponent(debounced)}` : ""}`,
                )
              }
              className="mb-2 block w-full break-inside-avoid rounded-[14px] border p-3.5 text-left transition-transform active:scale-[0.98]"
              style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
            >
              <p className="text-[11px]" style={{ color: "var(--text-2)" }}>
                {card.category}
              </p>
              <p
                className="mt-1 line-clamp-3 text-[15px] leading-[20px]"
                style={{ color: "var(--text)" }}
              >
                {card.question}
              </p>
              {card.outcomes[0] && (
                <p
                  className="mt-2.5 text-[15px] font-semibold tabular-nums"
                  style={{ color: "var(--text)" }}
                >
                  {card.outcomes[0].label} {formatPricePct(card.outcomes[0].price)}
                </p>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
