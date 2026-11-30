import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DataPricesHistoryResponseSchema,
  DataTradesResponseSchema,
  GammaEventsKeysetResponseSchema,
  GammaMarketsKeysetResponseSchema,
  GammaSportMetaSchema,
  GammaTagSchema,
} from "@/server/providers/polymarket/schemas";
import { normalizeEvent, normalizeMarket } from "@/server/providers/polymarket/normalize";

const POLY_DIR = path.join(process.cwd(), "fixtures", "polymarket");

function findFixture(prefix: string): string {
  const files = fs
    .readdirSync(POLY_DIR)
    .filter((f) => f.startsWith(prefix) && f.endsWith(".json"))
    .sort()
    .reverse();
  expect(files.length, `Missing fixture with prefix ${prefix}`).toBeGreaterThan(0);
  return path.join(POLY_DIR, files[0]!);
}

describe("Polymarket fixture contract tests", () => {
  it("parses and normalizes events-keyset pages without throwing", () => {
    for (const page of [1, 2, 3]) {
      const raw = JSON.parse(fs.readFileSync(findFixture(`events-keyset-page${page}.`), "utf8"));
      const parsed = GammaEventsKeysetResponseSchema.safeParse(raw);
      expect(parsed.success).toBe(true);
      const events = parsed.data?.events ?? [];
      expect(events.length).toBeGreaterThan(0);

      let normalizedCount = 0;
      for (const ev of events) {
        const res = normalizeEvent(ev);
        if (res) {
          normalizedCount += 1;
          expect(res.event.id).toBeTruthy();
          expect(res.markets.length).toBeGreaterThan(0);
        }
      }
      expect(normalizedCount).toBeGreaterThan(0);
    }
  });

  it("parses tags, sports, markets-keyset-by-ids, and prices-history fixtures", () => {
    const tags = JSON.parse(fs.readFileSync(findFixture("tags."), "utf8"));
    expect(Array.isArray(tags)).toBe(true);
    for (const t of tags) {
      expect(GammaTagSchema.safeParse(t).success).toBe(true);
    }

    const sports = JSON.parse(fs.readFileSync(findFixture("sports."), "utf8"));
    expect(Array.isArray(sports)).toBe(true);
    for (const s of sports) {
      expect(GammaSportMetaSchema.safeParse(s).success).toBe(true);
    }

    const batched = JSON.parse(fs.readFileSync(findFixture("markets-keyset-by-ids."), "utf8"));
    expect(GammaMarketsKeysetResponseSchema.safeParse(batched).success).toBe(true);

    const history = JSON.parse(fs.readFileSync(findFixture("prices-history-sample."), "utf8"));
    for (const intervals of Object.values(history) as Record<string, unknown>[]) {
      for (const payload of Object.values(intervals)) {
        expect(DataPricesHistoryResponseSchema.safeParse(payload).success).toBe(true);
      }
    }
  });

  it("strips trader identity fields from trades (R7)", () => {
    const injected = {
      data: [
        {
          side: "BUY",
          token_id: "123",
          condition_id: "0xabc",
          size: 50,
          price: 0.62,
          timestamp: Math.floor(Date.now() / 1000),
          outcome: "Yes",
          proxy_wallet: "0xDEAD_BEEF_WALLET",
          transaction_hash: "0xTX_HASH",
          name: "TraderAlice",
          pseudonym: "whale99",
        },
      ],
    };

    const parsed = DataTradesResponseSchema.parse(injected);
    const trade = parsed.data![0] as Record<string, unknown>;
    expect(trade.proxy_wallet).toBeUndefined();
    expect(trade.transaction_hash).toBeUndefined();
    expect(trade.name).toBeUndefined();
    expect(trade.pseudonym).toBeUndefined();
    expect(trade.size).toBe(50);
    expect(trade.price).toBe(0.62);
  });

  it("skips malformed events and markets with invalid JSON or out-of-range prices without crashing", () => {
    expect(normalizeEvent(null)).toBeNull();
    expect(normalizeEvent({})).toBeNull();
    expect(normalizeEvent({ id: "1", title: "No markets", markets: [] })).toBeNull();

    expect(
      normalizeMarket(
        {
          id: "m1",
          question: "Bad JSON",
          outcomes: "{not-json",
          outcomePrices: '["0.5"]',
        },
        "e1",
        new Date().toISOString(),
      ),
    ).toBeNull();

    expect(
      normalizeMarket(
        {
          id: "m2",
          question: "Out of range",
          outcomes: '["Yes","No"]',
          outcomePrices: '["1.5","0.2"]',
        },
        "e1",
        new Date().toISOString(),
      ),
    ).toBeNull();
  });
});
