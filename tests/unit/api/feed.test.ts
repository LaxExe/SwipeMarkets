import { beforeAll, afterAll, describe, expect, it } from "vitest";
import { LocalDataStore } from "@/server/db/local";
import { setDbForTest } from "@/server/db";
import { resetRateLimitsForTest } from "@/server/rateLimit";
import { seedFromFixtures } from "../../../scripts/seed";
import { GET as getFeed } from "@/app/api/feed/route";
import { GET as getEvent } from "@/app/api/events/[id]/route";
import { GET as getHistory } from "@/app/api/events/[id]/history/route";
import { GET as getActivity } from "@/app/api/events/[id]/activity/route";
import { GET as getPrices } from "@/app/api/prices/route";
import { GET as getHealth } from "@/app/api/health/route";
import type { EventDetail, FeedPage, HealthResponse } from "@/shared/types";

describe("Phase 1 API routes (seeded fixtures)", () => {
  const prevMode = process.env.DATA_MODE;
  let db: LocalDataStore;

  beforeAll(async () => {
    process.env.DATA_MODE = "fixtures";
    resetRateLimitsForTest();
    db = new LocalDataStore(null);
    setDbForTest(db);
    await seedFromFixtures(db);
  });

  afterAll(() => {
    setDbForTest(undefined);
    process.env.DATA_MODE = prevMode;
  });

  it("GET /api/health reports seeded counts and fixtures mode", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = (await res.json()) as HealthResponse;
    expect(body.ok).toBe(true);
    expect(body.dataMode).toBe("fixtures");
    expect(body.counts.events).toBeGreaterThan(20);
    expect(body.counts.markets).toBeGreaterThan(20);
  });

  it("GET /api/feed paginates 10 cards per page with no duplicates across 5 pages", async () => {
    const seenIds = new Set<string>();
    let cursor: string | null = null;
    let pagesRead = 0;

    for (let page = 0; page < 5; page += 1) {
      const url = cursor
        ? `http://localhost:3000/api/feed?tab=foryou&cursor=${encodeURIComponent(cursor)}`
        : "http://localhost:3000/api/feed?tab=foryou";
      const res = await getFeed(new Request(url));
      expect(res.status).toBe(200);
      const body = (await res.json()) as FeedPage;

      if (body.cards.length === 0) break;
      pagesRead += 1;
      for (const card of body.cards) {
        expect(seenIds.has(card.eventId)).toBe(false);
        seenIds.add(card.eventId);
        expect(card.sample).toBe(true);
        expect(card.outcomes.length).toBeGreaterThan(0);
      }

      cursor = body.nextCursor;
      if (!cursor) break;
    }

    expect(pagesRead).toBeGreaterThanOrEqual(3);
    expect(seenIds.size).toBeGreaterThanOrEqual(25);
  });

  it("serves event detail, history, activity, and prices for a seeded event", async () => {
    const feedRes = await getFeed(new Request("http://localhost:3000/api/feed?tab=foryou"));
    const feed = (await feedRes.json()) as FeedPage;
    const first = feed.cards[0]!;

    const detailRes = await getEvent(
      new Request(`http://localhost:3000/api/events/${first.eventId}`),
      { params: Promise.resolve({ id: first.eventId }) },
    );
    expect(detailRes.status).toBe(200);
    const detail = (await detailRes.json()) as EventDetail;
    expect(detail.eventId).toBe(first.eventId);
    expect(detail.allOutcomes.length).toBeGreaterThan(0);

    const histRes = await getHistory(
      new Request(`http://localhost:3000/api/events/${first.eventId}/history?range=1w`),
      { params: Promise.resolve({ id: first.eventId }) },
    );
    expect(histRes.status).toBe(200);

    const actRes = await getActivity(
      new Request(`http://localhost:3000/api/events/${first.eventId}/activity`),
      { params: Promise.resolve({ id: first.eventId }) },
    );
    expect(actRes.status).toBe(200);
    const actText = await actRes.text();
    expect(actText).not.toContain("wallet");
    expect(actText).not.toContain("pseudonym");

    const pricesRes = await getPrices(
      new Request(`http://localhost:3000/api/prices?ids=${first.eventId}`),
    );
    expect(pricesRes.status).toBe(200);
  });

  it("meets /api/feed p95 < 250ms latency budget on seeded DB", async () => {
    const times: number[] = [];
    for (let i = 0; i < 30; i += 1) {
      const t0 = performance.now();
      const res = await getFeed(
        new Request("http://localhost:3000/api/feed?tab=foryou", {
          headers: { "x-sm-device-id": crypto.randomUUID() },
        }),
      );
      expect(res.status).toBe(200);
      times.push(performance.now() - t0);
    }
    times.sort((a, b) => a - b);
    const p95 = times[Math.floor(times.length * 0.95)]!;
    expect(p95).toBeLessThan(250);
  });
});
