"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, ChevronUp, Search } from "lucide-react";
import { PREFETCH_WHEN_REMAINING, PRICE_POLL_SECONDS, UNDO_SECONDS } from "@/shared/constants";
import type { CardView, FeedPage, SignalResponse } from "@/shared/types";
import { copy } from "@/shared/copy";
import { useSession } from "@/stores/session";
import { CardSkeleton } from "@/components/ui/CardSkeleton";
import { MarketCard } from "./MarketCard";
import { QuickMenuSheet } from "./QuickMenuSheet";
import { FeedSwitcherSheet } from "./FeedSwitcherSheet";
import { DetailSheet } from "@/features/detail/DetailSheet";
import { FeedEditorSheet } from "@/features/profile/FeedEditorSheet";

export function ReelsView({
  tab = "foryou",
  feedId,
  startAt,
  title = copy.tabForYou,
}: {
  tab?: "foryou" | "sports" | "custom" | "saved" | "explore";
  feedId?: string;
  startAt?: string;
  title?: string;
}) {
  const queryClient = useQueryClient();
  const sessionId = useSession((s) => s.sessionId);
  const showToast = useSession((s) => s.showToast);
  const widened = useSession((s) => s.widened);
  const setWidened = useSession((s) => s.setWidened);

  const containerRef = useRef<HTMLDivElement>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [removedIds, setRemovedIds] = useState<Set<string>>(() => new Set());
  const [savedOverrides, setSavedOverrides] = useState<Record<string, boolean>>({});
  const [priceOverrides, setPriceOverrides] = useState<
    Record<string, { outcomes: CardView["outcomes"]; pricesAsOf: string }>
  >({});
  const [detailEventId, setDetailEventId] = useState<string | null>(null);
  const [menuCard, setMenuCard] = useState<CardView | null>(null);
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [showHint, setShowHint] = useState(false);

  const pendingImpressionsRef = useRef<Set<string>>(new Set());

  // First-run gesture hint (§5.1)
  useEffect(() => {
    try {
      if (!window.localStorage.getItem("sm.hint.v1")) {
        setShowHint(true);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  const dismissHint = useCallback(() => {
    setShowHint(false);
    try {
      window.localStorage.setItem("sm.hint.v1", "1");
    } catch {
      // ignore
    }
  }, []);

  const feedQuery = useInfiniteQuery<FeedPage>({
    queryKey: ["feed", tab, feedId ?? "", widened ? "1" : "0", startAt ?? ""],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({ tab });
      if (feedId) params.set("feedId", feedId);
      if (typeof pageParam === "string") params.set("cursor", pageParam);
      if (startAt && !pageParam) params.set("startAt", startAt);
      if (widened) params.set("widened", "1");
      const res = await fetch(`/api/feed?${params.toString()}`);
      if (!res.ok) throw new Error("Failed to load feed");
      return (await res.json()) as FeedPage;
    },
    getNextPageParam: (lastPage) => lastPage.nextCursor,
  });

  const cards = useMemo(() => {
    const raw = feedQuery.data?.pages.flatMap((p) => p.cards) ?? [];
    const seen = new Set<string>();
    const list: CardView[] = [];
    for (const c of raw) {
      if (seen.has(c.eventId) || removedIds.has(c.eventId)) continue;
      seen.add(c.eventId);
      const pOverride = priceOverrides[c.eventId];
      list.push({
        ...c,
        saved: savedOverrides[c.eventId] ?? c.saved,
        outcomes: pOverride ? pOverride.outcomes : c.outcomes,
        pricesAsOf: pOverride ? pOverride.pricesAsOf : c.pricesAsOf,
      });
    }
    return list;
  }, [feedQuery.data, removedIds, savedOverrides, priceOverrides]);

  const currentCard = cards[currentIndex] ?? null;

  // Prefetch next page when 4 cards remain
  useEffect(() => {
    if (
      cards.length > 0 &&
      cards.length - 1 - currentIndex <= PREFETCH_WHEN_REMAINING &&
      feedQuery.hasNextPage &&
      !feedQuery.isFetchingNextPage
    ) {
      void feedQuery.fetchNextPage();
    }
  }, [cards.length, currentIndex, feedQuery]);

  // Track visible card via scroll position
  const handleScroll = () => {
    const el = containerRef.current;
    if (!el || el.clientHeight === 0) return;
    const idx = Math.round(el.scrollTop / el.clientHeight);
    if (idx !== currentIndex && idx >= 0 && idx < cards.length) {
      setCurrentIndex(idx);
      dismissHint();
    }
  };

  // Batch impressions every 5s (§14.6)
  useEffect(() => {
    if (!currentCard) return;
    const timer = setTimeout(() => {
      pendingImpressionsRef.current.add(currentCard.eventId);
    }, 1000);
    return () => clearTimeout(timer);
  }, [currentCard]);

  useEffect(() => {
    const flush = () => {
      const ids = Array.from(pendingImpressionsRef.current);
      if (ids.length === 0) return;
      pendingImpressionsRef.current.clear();
      const body = JSON.stringify({
        sessionId,
        items: ids.map((eventId) => ({ eventId, slotType: "ranked" })),
      });
      if (typeof navigator !== "undefined" && navigator.sendBeacon) {
        navigator.sendBeacon("/api/impressions", new Blob([body], { type: "application/json" }));
      } else {
        void fetch("/api/impressions", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body,
        });
      }
    };

    const interval = setInterval(flush, 5000);
    window.addEventListener("pagehide", flush);
    return () => {
      clearInterval(interval);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [sessionId]);

  // Poll visible + next 2 card prices every 30s
  useEffect(() => {
    const visibleIds = cards
      .slice(currentIndex, currentIndex + 3)
      .map((c) => c.eventId);
    if (visibleIds.length === 0) return;

    const poll = async () => {
      if (document.visibilityState === "hidden") return;
      try {
        const res = await fetch(`/api/prices?ids=${encodeURIComponent(visibleIds.join(","))}`);
        if (!res.ok) return;
        const data = (await res.json()) as {
          prices: Record<string, { outcomes: CardView["outcomes"]; pricesAsOf: string }>;
        };
        if (data.prices) {
          setPriceOverrides((prev) => ({ ...prev, ...data.prices }));
        }
      } catch {
        // silent backoff
      }
    };

    const id = setInterval(() => void poll(), PRICE_POLL_SECONDS * 1000);
    return () => clearInterval(id);
  }, [cards, currentIndex]);

  const scrollToIndex = useCallback((idx: number) => {
    const el = containerRef.current;
    if (!el) return;
    const clamped = Math.max(0, idx);
    el.scrollTo({ top: clamped * el.clientHeight, behavior: "smooth" });
    setCurrentIndex(clamped);
  }, []);

  const postSignal = useCallback(
    async (payload: {
      eventId: string;
      type:
        | "swipe_right"
        | "swipe_left"
        | "save"
        | "unsave"
        | "dwell"
        | "open_article"
        | "add_interest";
      topics?: string[];
    }): Promise<SignalResponse | null> => {
      try {
        const res = await fetch("/api/signals", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...payload, sessionId }),
        });
        if (!res.ok) return null;
        return (await res.json()) as SignalResponse;
      } catch {
        return null;
      }
    },
    [sessionId],
  );

  const handleHideTopic = useCallback(
    async (slug: string, label: string) => {
      await fetch("/api/interests", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "hide_topic", slug, label }),
      });
      showToast({ message: `Hidden ${label}` });
      void queryClient.invalidateQueries({ queryKey: ["feed"] });
    },
    [queryClient, showToast],
  );

  const handleSwipeRight = useCallback(
    async (card: CardView) => {
      dismissHint();
      const topicLabel = card.topics[0]?.label ?? card.category;
      showToast({ message: copy.moreLike(topicLabel), durationMs: 2000 });
      scrollToIndex(currentIndex + 1);
      await postSignal({ eventId: card.eventId, type: "swipe_right" });
    },
    [currentIndex, dismissHint, postSignal, scrollToIndex, showToast],
  );

  const handleSwipeLeft = useCallback(
    async (card: CardView) => {
      dismissHint();
      setRemovedIds((prev) => new Set(prev).add(card.eventId));
      const res = await postSignal({ eventId: card.eventId, type: "swipe_left" });

      if (res?.prompt?.kind === "show_less") {
        const topic = res.prompt.topic;
        const slug =
          card.topics.find((t) => t.label === topic)?.slug ??
          topic.toLowerCase().replace(/\s+/g, "-");
        showToast({
          message: copy.showLessPrompt(topic),
          actionLabel: "Yes",
          onAction: () => void handleHideTopic(slug, topic),
          secondaryLabel: "No",
          durationMs: 6000,
        });
        return;
      }

      showToast({
        message: copy.hidden,
        actionLabel: copy.undo,
        durationMs: UNDO_SECONDS * 1000,
        onAction: () => {
          setRemovedIds((prev) => {
            const next = new Set(prev);
            next.delete(card.eventId);
            return next;
          });
          if (res?.swipeId) {
            void fetch(`/api/signals/${encodeURIComponent(res.swipeId)}`, {
              method: "DELETE",
            });
          }
        },
      });
    },
    [dismissHint, handleHideTopic, postSignal, showToast],
  );

  const handleToggleSave = useCallback(
    async (card: CardView) => {
      const nextSaved = !card.saved;
      setSavedOverrides((prev) => ({ ...prev, [card.eventId]: nextSaved }));
      if (nextSaved) showToast({ message: copy.saved, durationMs: 2000 });
      await postSignal({ eventId: card.eventId, type: nextSaved ? "save" : "unsave" });
    },
    [postSignal, showToast],
  );

  const handleShare = useCallback(
    async (slug: string, question: string) => {
      const url = `${window.location.origin}/m/${slug}`;
      try {
        if (navigator.share) {
          await navigator.share({ title: question, url });
          return;
        }
      } catch {
        // user cancelled share sheet
      }
      try {
        await navigator.clipboard.writeText(url);
        showToast({ message: copy.linkCopied, durationMs: 2000 });
      } catch {
        showToast({ message: copy.linkCopied, durationMs: 2000 });
      }
    },
    [showToast],
  );

  // Keyboard shortcuts (§6.1, R10)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (detailEventId || menuCard) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (!currentCard) return;

      switch (e.key) {
        case "ArrowDown":
        case "j":
        case "J":
          e.preventDefault();
          scrollToIndex(currentIndex + 1);
          break;
        case "ArrowUp":
        case "k":
        case "K":
          e.preventDefault();
          scrollToIndex(Math.max(0, currentIndex - 1));
          break;
        case "ArrowRight":
        case "l":
        case "L":
          e.preventDefault();
          void handleSwipeRight(currentCard);
          break;
        case "ArrowLeft":
        case "h":
        case "H":
          e.preventDefault();
          void handleSwipeLeft(currentCard);
          break;
        case "s":
        case "S":
          e.preventDefault();
          void handleToggleSave(currentCard);
          break;
        case "Enter":
        case " ":
          e.preventDefault();
          setDetailEventId(currentCard.eventId);
          break;
        case "m":
        case "M":
          e.preventDefault();
          setMenuCard(currentCard);
          break;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    currentCard,
    currentIndex,
    detailEventId,
    handleSwipeLeft,
    handleSwipeRight,
    handleToggleSave,
    menuCard,
    scrollToIndex,
  ]);

  return (
    <div className="relative flex h-[calc(100dvh-56px)] flex-col">
      {/* Top bar (52px, solid --bg) */}
      <header
        className="flex h-[52px] shrink-0 items-center justify-between px-5"
        style={{ backgroundColor: "var(--bg)" }}
      >
        <button
          type="button"
          onClick={() => setSwitcherOpen(true)}
          className="flex min-h-[44px] items-center gap-1"
        >
          <h1 className="text-[18px] font-semibold tracking-[-0.01em]" style={{ color: "var(--text)" }}>
            {title}
          </h1>
          <ChevronDown size={16} strokeWidth={1.75} style={{ color: "var(--text-2)" }} aria-hidden="true" />
        </button>
        <Link
          href="/explore"
          aria-label={copy.tabExplore}
          className="flex h-11 w-11 items-center justify-end"
          style={{ color: "var(--text)" }}
        >
          <Search size={20} strokeWidth={1.5} aria-hidden="true" />
        </Link>
      </header>

      {/* Main vertical snap container */}
      {feedQuery.isLoading ? (
        <CardSkeleton />
      ) : feedQuery.isError && cards.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-4 px-5 text-center">
          <p className="text-[15px]" style={{ color: "var(--text-2)" }}>
            {copy.cantLoad}
          </p>
          <button
            type="button"
            onClick={() => void feedQuery.refetch()}
            className="h-12 rounded-[10px] px-6 text-[15px] font-semibold"
            style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
          >
            {copy.retry}
          </button>
        </div>
      ) : (
        <div
          ref={containerRef}
          role="feed"
          aria-label={title}
          onScroll={handleScroll}
          className="flex-1 snap-y snap-mandatory overflow-y-auto overscroll-contain"
        >
          {cards.map((card, i) => (
            <MarketCard
              key={card.eventId}
              card={card}
              index={i}
              total={cards.length}
              onSwipeRight={(c) => void handleSwipeRight(c)}
              onSwipeLeft={(c) => void handleSwipeLeft(c)}
              onToggleSave={(c) => void handleToggleSave(c)}
              onShare={(c) => void handleShare(c.slug, c.question)}
              onOpenDetails={(c) => setDetailEventId(c.eventId)}
              onOpenMenu={(c) => setMenuCard(c)}
            />
          ))}

          {/* End of feed */}
          {!feedQuery.hasNextPage && (
            <div className="flex h-[calc(100dvh-108px)] snap-start flex-col items-center justify-center gap-4 px-5 text-center">
              <p className="text-[15px]" style={{ color: "var(--text-2)" }}>
                {copy.caughtUp}
              </p>
              <button
                type="button"
                onClick={() => {
                  setWidened(true);
                  setRemovedIds(new Set());
                  setCurrentIndex(0);
                }}
                className="h-12 rounded-[10px] border px-5 text-[15px] font-medium"
                style={{
                  backgroundColor: "var(--card)",
                  borderColor: "var(--line)",
                  color: "var(--text)",
                }}
              >
                {copy.showMoreTopics}
              </button>
            </div>
          )}
        </div>
      )}

      {/* First-run gesture hint (§5.1) */}
      {showHint && cards.length > 0 && (
        <button
          type="button"
          onClick={dismissHint}
          className="absolute right-5 bottom-2 left-5 z-20 rounded-[10px] border px-3 py-2 text-center text-[12px]"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line)",
            color: "var(--text-2)",
          }}
        >
          ↑ Next · → More like this · ← Less like this
        </button>
      )}

      {/* Desktop prev/next arrow buttons (§4.2) */}
      <div className="fixed top-1/2 left-[calc(50%+235px)] hidden -translate-y-1/2 flex-col gap-3 md:flex">
        <button
          type="button"
          aria-label="Previous market"
          disabled={currentIndex <= 0}
          onClick={() => scrollToIndex(Math.max(0, currentIndex - 1))}
          className="flex h-11 w-11 items-center justify-center rounded-full border disabled:opacity-30"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line)",
            color: "var(--text)",
          }}
        >
          <ChevronUp size={20} />
        </button>
        <button
          type="button"
          aria-label="Next market"
          disabled={currentIndex >= cards.length - 1}
          onClick={() => scrollToIndex(currentIndex + 1)}
          className="flex h-11 w-11 items-center justify-center rounded-full border disabled:opacity-30"
          style={{
            backgroundColor: "var(--card)",
            borderColor: "var(--line)",
            color: "var(--text)",
          }}
        >
          <ChevronDown size={20} />
        </button>
      </div>

      {/* Quick menu sheet */}
      <QuickMenuSheet
        card={menuCard}
        open={Boolean(menuCard)}
        onClose={() => setMenuCard(null)}
        onNotInterested={() => {
          if (menuCard) void handleSwipeLeft(menuCard);
        }}
        onHideTopic={(slug, label) => void handleHideTopic(slug, label)}
        onFollowTopics={() => {
          if (menuCard) setDetailEventId(menuCard.eventId);
        }}
        onShare={() => {
          if (menuCard) void handleShare(menuCard.slug, menuCard.question);
        }}
      />

      {/* Feed switcher & editor */}
      <FeedSwitcherSheet
        open={switcherOpen}
        activeFeedId={feedId}
        onClose={() => setSwitcherOpen(false)}
        onNewFeed={() => setEditorOpen(true)}
      />
      <FeedEditorSheet open={editorOpen} onClose={() => setEditorOpen(false)} />

      {/* Detail sheet */}
      <DetailSheet
        eventId={detailEventId}
        sessionId={sessionId}
        onClose={() => setDetailEventId(null)}
        onToggleSave={(evId, currentlySaved) => {
          setSavedOverrides((prev) => ({ ...prev, [evId]: !currentlySaved }));
          void postSignal({ eventId: evId, type: currentlySaved ? "unsave" : "save" });
          if (!currentlySaved) showToast({ message: copy.saved, durationMs: 2000 });
        }}
        onPass={(evId) => {
          const found = cards.find((c) => c.eventId === evId);
          if (found) void handleSwipeLeft(found);
        }}
        onShare={(slug, question) => void handleShare(slug, question)}
        onSignal={(p) => void postSignal(p)}
      />
    </div>
  );
}
