import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { LocalDataStore } from "@/server/db/local";
import type { EventDoc, MarketDoc } from "@/server/db/models";
import { classifySportsWhen } from "@/server/search/search";
import { matchCustomFeed } from "@/server/search/customFeeds";

function makeEvent(id: string, title: string, topics: string[], volume24h = 10000): EventDoc {
  const now = new Date().toISOString();
  return {
    id,
    slug: id,
    title,
    description: null,
    imageUrl: null,
    category: "Economy",
    topics: topics.map((t) => ({ slug: t.toLowerCase().replace(/\s+/g, "-"), label: t })),
    seriesId: null,
    gameId: null,
    isSports: false,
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

function makeMarket(id: string, eventId: string): MarketDoc {
  const now = new Date().toISOString();
  return {
    id,
    eventId,
    slug: id,
    question: "Yes or no?",
    groupLabel: null,
    conditionId: null,
    tokenIds: ["t1"],
    outcomes: ["Yes", "No"],
    prices: [0.6, 0.4],
    change24h: 0.02,
    bestBid: null,
    bestAsk: null,
    lastTradePrice: 0.6,
    volume24h: 5000,
    liquidity: null,
    resolutionStatus: null,
    sportsMarketType: null,
    active: true,
    closed: false,
    pricesUpdatedAt: now,
    updatedAt: now,
  };
}

describe("Phase 5 Sports timezone classification", () => {
  it("classifies Live, Today, and Upcoming across America/Toronto and Asia/Tokyo", () => {
    // 2026-11-30 22:00 UTC = 17:00 America/Toronto (Nov 30), 07:00 Asia/Tokyo (Dec 1)
    const nowMs = Date.parse("2026-11-30T22:00:00Z");

    // Started 1h ago -> Live everywhere
    expect(
      classifySportsWhen(
        { gameStartAt: "2026-11-30T21:00:00Z", active: true, closed: false },
        nowMs,
        "America/Toronto",
      ),
    ).toBe("live");

    // Starts at 2026-12-01T01:00:00Z = 20:00 Nov 30 Toronto (Today), 10:00 Dec 1 Tokyo (Today)
    expect(
      classifySportsWhen(
        { gameStartAt: "2026-12-01T01:00:00Z", active: true, closed: false },
        nowMs,
        "America/Toronto",
      ),
    ).toBe("today");

    // Starts at 2026-12-01T06:00:00Z = 01:00 Dec 1 Toronto (Upcoming), 15:00 Dec 1 Tokyo (Today!)
    expect(
      classifySportsWhen(
        { gameStartAt: "2026-12-01T06:00:00Z", active: true, closed: false },
        nowMs,
        "America/Toronto",
      ),
    ).toBe("upcoming");
    expect(
      classifySportsWhen(
        { gameStartAt: "2026-12-01T06:00:00Z", active: true, closed: false },
        nowMs,
        "Asia/Tokyo",
      ),
    ).toBe("today");

    // Missing gameStartAt -> always Upcoming (never Live)
    expect(
      classifySportsWhen({ gameStartAt: null, active: true, closed: false }, nowMs, "UTC"),
    ).toBe("upcoming");
  });
});

describe("Phase 6 Custom feeds & device deletion", () => {
  it("matches include/exclude terms, tracks matchedTerm, and interleaves round-robin", () => {
    const events = [
      makeEvent("e1", "Will Formula 1 add a new team?", ["Formula 1"], 100000),
      makeEvent("e2", "Formula 1 race winner in Abu Dhabi", ["Formula 1"], 90000),
      makeEvent("e3", "Bank of Canada December rate cut", ["Bank of Canada"], 80000),
      makeEvent("e4", "Bank of Canada crypto regulation", ["Bank of Canada", "Crypto"], 95000),
    ];
    const marketsMap = new Map(events.map((e) => [e.id, [makeMarket(`m-${e.id}`, e.id)]]));

    const res = matchCustomFeed({
      openEvents: events,
      marketsMap,
      include: ["Formula 1", "Bank of Canada"],
      exclude: ["crypto"],
    });

    // e4 excluded by "crypto"
    expect(res.map((r) => r.event.id)).toEqual(["e1", "e3", "e2"]);
    expect(res[0]!.matchedTerm).toBe("Formula 1");
    expect(res[1]!.matchedTerm).toBe("Bank of Canada");
  });

  it("deleteAllDeviceData removes all rows for the device", async () => {
    const db = new LocalDataStore(null);
    const now = new Date().toISOString();
    await db.saveEvent("dev-clear", "e1", now);
    await db.addHidden({ deviceId: "dev-clear", targetType: "event", targetId: "e2", createdAt: now });
    await db.upsertCustomFeed({
      id: "cf1",
      deviceId: "dev-clear",
      name: "My feed",
      include: ["AI"],
      exclude: [],
      position: 0,
      createdAt: now,
      updatedAt: now,
    });

    await db.deleteAllDeviceData("dev-clear");
    expect((await db.getSavedEventIds("dev-clear")).size).toBe(0);
    expect((await db.listHidden("dev-clear")).length).toBe(0);
    expect((await db.listCustomFeeds("dev-clear")).length).toBe(0);
  });
});

describe("Phase 8 Rule R1 static denylist audit", () => {
  it("contains no trading, order, wallet, or privateKey endpoints in src/", () => {
    const forbidden = ["/order", "/auth", "privateKey", "api-key", "dangerouslySetInnerHTML"];
    const walk = (dir: string): string[] => {
      const out: string[] = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) out.push(...walk(full));
        else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
      }
      return out;
    };

    const files = walk(path.join(process.cwd(), "src"));
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      for (const bad of forbidden) {
        expect(content, `${path.relative(process.cwd(), file)} contains forbidden "${bad}"`).not.toContain(bad);
      }
    }
  });
});
