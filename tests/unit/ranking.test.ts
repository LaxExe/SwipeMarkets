import { describe, expect, it } from "vitest";
import { LocalDataStore } from "@/server/db/local";
import type { EventDoc, MarketDoc } from "@/server/db/models";
import { CATEGORIES, type Category } from "@/shared/types";
import { computeInterestScore, effectiveWeight } from "@/server/ranking/weights";
import { computeSingleScore, scoreCandidates } from "@/server/ranking/score";
import { buildFeedPageMix } from "@/server/ranking/mix";
import { recordSignal, undoSignal } from "@/server/ranking/signals";

function makeEvent(id: string, category: Category, topics: string[], volume24h = 50000, seriesId: string | null = null): EventDoc {
  const now = new Date().toISOString();
  return {
    id,
    slug: `event-${id}`,
    title: `Will event ${id} happen?`,
    description: null,
    imageUrl: null,
    category,
    topics: topics.map((t) => ({ slug: t, label: t })),
    seriesId,
    gameId: null,
    isSports: category === "Sports",
    league: null,
    gameStartAt: null,
    teams: null,
    startDate: now,
    endDate: new Date(Date.now() + 86400_000 * 30).toISOString(),
    volume24h,
    active: true,
    closed: false,
    firstSeenAt: now,
    lastSeenAt: now,
    missedSyncs: 0,
    updatedAt: now,
  };
}

function makeMarket(id: string, eventId: string, price = 0.5, change24h = 0.02): MarketDoc {
  const now = new Date().toISOString();
  return {
    id,
    eventId,
    slug: `m-${id}`,
    question: `Question ${id}?`,
    groupLabel: null,
    conditionId: null,
    tokenIds: [`tok-${id}`],
    outcomes: ["Yes", "No"],
    prices: [price, 1 - price],
    change24h,
    bestBid: null,
    bestAsk: null,
    lastTradePrice: price,
    volume24h: 10000,
    liquidity: null,
    resolutionStatus: null,
    sportsMarketType: null,
    active: true,
    closed: false,
    pricesUpdatedAt: now,
    updatedAt: now,
  };
}

describe("Ranking engine (§14)", () => {
  it("reproduces the §14.9 worked example within ±0.001", () => {
    const weights = new Map<string, number>([
      ["topic:bank-of-canada", 6],
      ["topic:canada", 2],
      ["category:Economy", 1.5],
    ]);

    const { interest } = computeInterestScore(
      ["bank-of-canada", "canada", "interest-rates"],
      "Economy",
      weights,
    );
    expect(interest).toBeCloseTo(0.597, 3);

    const movement = Math.min(1, Math.abs(0.04) / 0.15);
    const freshness = Math.exp(-10 / 7);
    const score = computeSingleScore({
      interest,
      activity: 0.8,
      movement,
      freshness,
    });
    expect(score).toBeCloseTo(0.552, 3);
  });

  it("halves unpinned weights every 14 days and keeps pinned weights constant", () => {
    const now = Date.parse("2026-11-30T00:00:00Z");
    const fourteenDaysAgo = new Date(now - 14 * 24 * 60 * 60 * 1000).toISOString();
    expect(effectiveWeight(8, fourteenDaysAgo, false, now)).toBeCloseTo(4, 5);
    expect(effectiveWeight(8, fourteenDaysAgo, true, now)).toBe(8);
  });

  it("applies signal deltas, 25% category share, clamping, exact undo, and 3rd left-swipe prompt", async () => {
    const db = new LocalDataStore(null);
    const ev = makeEvent("e1", "Economy", ["bank-of-canada", "canada"]);
    await db.upsertEvents([ev]);
    await db.upsertMarkets([makeMarket("m1", "e1")]);

    const deviceId = "dev-1";
    const sessionId = "sess-1";

    // Push weight near +20 clamp
    await db.upsertInterests([
      {
        deviceId,
        key: "topic:bank-of-canada",
        label: "Bank of Canada",
        weight: 19,
        pinned: false,
        hidden: false,
        updatedAt: new Date().toISOString(),
      },
    ]);

    const r1 = await recordSignal(db, deviceId, {
      eventId: "e1",
      type: "swipe_right",
      sessionId,
    });
    expect(r1).not.toBeNull();
    // Clamped from 19 + 2 -> 20, so actual delta stored is 1
    expect(r1!.applied.topics["bank-of-canada"]).toBe(1);
    expect(r1!.applied.topics["canada"]).toBe(2);
    expect(r1!.applied.categories["Economy"]).toBe(0.5);

    // Undo restores exact pre-swipe weight (19, not 18!)
    const undone = await undoSignal(db, deviceId, r1!.swipeId);
    expect(undone).toBe(true);
    const afterUndo = await db.listInterests(deviceId);
    expect(afterUndo.find((i) => i.key === "topic:bank-of-canada")?.weight).toBeCloseTo(19, 3);

    // 3rd swipe_left on same topic triggers show_less prompt
    const e2 = makeEvent("e2", "Economy", ["bank-of-canada"]);
    const e3 = makeEvent("e3", "Economy", ["bank-of-canada"]);
    await db.upsertEvents([e2, e3]);
    await recordSignal(db, deviceId, { eventId: "e1", type: "swipe_left", sessionId });
    await recordSignal(db, deviceId, { eventId: "e2", type: "swipe_left", sessionId });
    const third = await recordSignal(db, deviceId, {
      eventId: "e3",
      type: "swipe_left",
      sessionId,
    });
    expect(third?.prompt?.kind).toBe("show_less");

    // Save + reset keeps saved, clears interests/hidden/swipes
    await recordSignal(db, deviceId, { eventId: "e1", type: "save", sessionId });
    await db.resetRecommendations(deviceId);
    expect((await db.listInterests(deviceId)).length).toBe(0);
    expect((await db.getSavedEventIds(deviceId)).has("e1")).toBe(true);
  });

  it("enforces diversity constraints (<=2 per series, <=3 same category in a row) across 200 random sets", () => {
    const weights = new Map<string, number>([
      ["topic:t0", 8],
      ["category:Politics", 4],
    ]);

    for (let trial = 0; trial < 200; trial += 1) {
      const pairs: Array<{ event: EventDoc; markets: MarketDoc[] }> = [];
      for (let i = 0; i < 40; i += 1) {
        const cat = CATEGORIES[(trial + i * 3) % CATEGORIES.length]!;
        const series = `s-${i % 12}`;
        const ev = makeEvent(`ev-${trial}-${i}`, cat, [`t${i % 8}`], 1000 + i * 500, series);
        pairs.push({ event: ev, markets: [makeMarket(`mk-${trial}-${i}`, ev.id)] });
      }
      const scored = scoreCandidates(pairs, weights);
      const page = buildFeedPageMix(scored, weights, { pageSize: 10 });
      expect(page).toHaveLength(10);

      // Check <= 2 per series
      const seriesCounts = new Map<string, number>();
      for (const slot of page) {
        const key = slot.candidate.event.seriesId ?? slot.candidate.event.id;
        seriesCounts.set(key, (seriesCounts.get(key) ?? 0) + 1);
        expect(seriesCounts.get(key)!).toBeLessThanOrEqual(2);
      }

      // Check <= 3 same category in a row
      let streak = 1;
      for (let i = 1; i < page.length; i += 1) {
        if (page[i]!.candidate.event.category === page[i - 1]!.candidate.event.category) {
          streak += 1;
        } else {
          streak = 1;
        }
        expect(streak).toBeLessThanOrEqual(3);
      }
    }
  });
});
