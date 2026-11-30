import { NextResponse } from "next/server";
import { MAX_PRICES_IDS, PRICE_POLL_SECONDS } from "@/shared/constants";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { fetchMarketsByIds } from "@/server/providers/polymarket/gamma";
import { normalizeMarket } from "@/server/providers/polymarket/normalize";

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const rawIds = url.searchParams.get("ids") ?? "";
  const ids = rawIds
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (ids.length === 0 || ids.length > MAX_PRICES_IDS) {
    return badRequest(`Provide between 1 and ${MAX_PRICES_IDS} event ids`);
  }

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const nowIso = new Date().toISOString();
  void db.touchHotEvents(ids, nowIso);

  const marketsMap = await db.getMarketsByEventIds(ids);
  let stale = false;

  // In live mode, refresh any market older than 30 s on demand
  if (getDataMode() === "live") {
    const staleMarketIds: string[] = [];
    const marketToEvent = new Map<string, string>();
    const cutoff = Date.now() - PRICE_POLL_SECONDS * 1000;

    for (const [evId, markets] of marketsMap.entries()) {
      for (const m of markets) {
        marketToEvent.set(m.id, evId);
        if (Date.parse(m.pricesUpdatedAt) < cutoff) {
          staleMarketIds.push(m.id);
        }
      }
    }

    if (staleMarketIds.length > 0) {
      try {
        const res = await fetchMarketsByIds(staleMarketIds, { db });
        if (res.stale) stale = true;
        const updates: Array<{
          id: string;
          prices: number[];
          change24h: number | null;
          bestBid: number | null;
          bestAsk: number | null;
          lastTradePrice: number | null;
          pricesUpdatedAt: string;
        }> = [];
        for (const raw of res.markets) {
          const rawId =
            raw && typeof raw === "object" && "id" in raw
              ? String((raw as { id: unknown }).id)
              : "";
          const norm = normalizeMarket(raw, marketToEvent.get(rawId) ?? "", nowIso);
          if (!norm) continue;
          updates.push({
            id: norm.id,
            prices: norm.prices,
            change24h: norm.change24h,
            bestBid: norm.bestBid,
            bestAsk: norm.bestAsk,
            lastTradePrice: norm.lastTradePrice,
            pricesUpdatedAt: nowIso,
          });
        }
        if (updates.length > 0) {
          await db.updateMarketPrices(updates);
          const refreshed = await db.getMarketsByEventIds(ids);
          for (const [k, v] of refreshed.entries()) marketsMap.set(k, v);
        }
      } catch {
        stale = true;
      }
    }
  }

  const prices: Record<
    string,
    { outcomes: ReturnType<typeof buildOutcomesForEvent>; pricesAsOf: string }
  > = {};

  for (const id of ids) {
    const markets = marketsMap.get(id) ?? [];
    if (markets.length === 0) continue;
    const outcomes = buildOutcomesForEvent(markets).slice(0, 3);
    const pricesAsOf = markets.reduce(
      (latest, m) => (m.pricesUpdatedAt > latest ? m.pricesUpdatedAt : latest),
      markets[0]!.pricesUpdatedAt,
    );
    prices[id] = { outcomes, pricesAsOf };
  }

  return NextResponse.json(
    { prices, stale, asOf: nowIso },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
