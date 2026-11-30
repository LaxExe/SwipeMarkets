import { describe, expect, it } from "vitest";
import { LocalDataStore } from "@/server/db/local";
import type { ArticleDoc, EventDoc } from "@/server/db/models";
import { extractKeyTerms } from "@/server/matching/keywords";
import {
  canonicalizeUrl,
  filterAndRankHeadlines,
  normalizeTitleKey,
  serializeHeadline,
} from "@/server/matching/headlines";
import { clusterAndMatchStories } from "@/server/matching/stories";
import { GdeltNewsQueue } from "@/server/providers/news/gdelt";

describe("News matching engine (§15)", () => {
  it("extracts key terms prioritizing topic labels and proper nouns", () => {
    const terms = extractKeyTerms({
      title: "Will the Bank of Canada cut interest rates in December 2026?",
      topics: [{ slug: "bank-of-canada", label: "Bank of Canada" }],
      category: "Economy",
    });
    expect(terms[0]).toBe("Bank of Canada");
    expect(terms.length).toBeGreaterThanOrEqual(2);
  });

  it("canonicalizes URLs safely and blocks javascript: and IP hosts (R8)", () => {
    expect(canonicalizeUrl("javascript:alert(1)")).toBeNull();
    expect(canonicalizeUrl("https://127.0.0.1/news")).toBeNull();
    const ok = canonicalizeUrl("http://www.reuters.com/world/story?utm_source=x&id=1#top");
    expect(ok).toEqual({
      url: "https://www.reuters.com/world/story?id=1",
      domain: "reuters.com",
    });
  });

  it("serializes only url, title, domain, publishedAt (R6)", () => {
    const h = serializeHeadline({
      url: "https://reuters.com/a",
      title: "Bank of Canada holds rates",
      domain: "reuters.com",
      publishedAt: "2026-11-30T00:00:00Z",
      ...({ body: "should not leak", socialimage: "https://img" } as Record<string, unknown>),
    });
    expect(Object.keys(h).sort()).toEqual(["domain", "publishedAt", "title", "url"]);
  });

  it("deduplicates near-identical titles and drops stories without qualifying markets", () => {
    const now = Date.parse("2026-11-30T00:00:00Z");
    const ranked = filterAndRankHeadlines(
      [
        {
          url: "https://reuters.com/1",
          title: "Bank of Canada signals rate cut in December",
          domain: "reuters.com",
          publishedAt: "2026-11-29T20:00:00Z",
        },
        {
          url: "https://bloomberg.com/2",
          title: "Bank of Canada signals rate cut in December!",
          domain: "bloomberg.com",
          publishedAt: "2026-11-29T21:00:00Z",
        },
      ],
      ["Bank of Canada"],
      ["Bank of Canada"],
      now,
    );
    expect(ranked).toHaveLength(1);

    const ev: EventDoc = {
      id: "e1",
      slug: "boc",
      title: "Bank of Canada December decision",
      description: null,
      imageUrl: null,
      category: "Economy",
      topics: [{ slug: "bank-of-canada", label: "Bank of Canada" }],
      seriesId: null,
      gameId: null,
      isSports: false,
      league: null,
      gameStartAt: null,
      teams: null,
      startDate: null,
      endDate: null,
      volume24h: 500000,
      active: true,
      closed: false,
      firstSeenAt: "2026-11-29T00:00:00Z",
      lastSeenAt: "2026-11-30T00:00:00Z",
      missedSyncs: 0,
      updatedAt: "2026-11-30T00:00:00Z",
    };

    const articles: ArticleDoc[] = [
      {
        url: "https://reuters.com/unrelated",
        title: "Local bakery opens second location downtown",
        domain: "reuters.com",
        language: "English",
        sourceCountry: "CA",
        publishedAt: "2026-11-29T22:00:00Z",
        fetchedAt: "2026-11-30T00:00:00Z",
        titleKey: normalizeTitleKey("Local bakery opens second location downtown"),
      },
      {
        url: "https://reuters.com/boc",
        title: "Bank of Canada weighs December rate cut",
        domain: "reuters.com",
        language: "English",
        sourceCountry: "CA",
        publishedAt: "2026-11-29T23:00:00Z",
        fetchedAt: "2026-11-30T00:00:00Z",
        titleKey: normalizeTitleKey("Bank of Canada weighs December rate cut"),
      },
    ];

    const stories = clusterAndMatchStories(articles, [ev], "Economy");
    expect(stories).toHaveLength(1);
    expect(stories[0]!.leadUrl).toBe("https://reuters.com/boc");
  });

  it("enforces >= 5s interval between GDELT requests and coalesces identical queries", async () => {
    let now = 1_000_000;
    const callTimes: number[] = [];
    const db = new LocalDataStore(null);

    const mockFetch: typeof fetch = async () => {
      callTimes.push(now);
      return new Response(JSON.stringify({ articles: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };

    const queue = new GdeltNewsQueue(
      5000,
      () => now,
      async (ms) => {
        now += ms;
      },
      mockFetch,
      () => db,
    );

    // Two identical queries should coalesce into 1 network call; third distinct query waits >= 5s
    await Promise.all([
      queue.enqueue({ terms: ["Bank of Canada"], timespan: "7d", max: 10, priority: "high" }),
      queue.enqueue({ terms: ["Bank of Canada"], timespan: "7d", max: 10, priority: "high" }),
      queue.enqueue({ terms: ["Federal Reserve"], timespan: "7d", max: 10, priority: "low" }),
    ]);

    expect(callTimes).toHaveLength(2);
    expect(callTimes[1]! - callTimes[0]!).toBeGreaterThanOrEqual(5000);
  });
});
