import crypto from "node:crypto";
import { getDb, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";
import { fetchMarketsByIds } from "@/server/providers/polymarket/gamma";
import { normalizeMarket } from "@/server/providers/polymarket/normalize";

const LEASE_MS = 2 * 60 * 1000;
const HOT_WINDOW_MS = 2 * 60 * 1000;

export async function runSyncHotPrices(opts: {
  db?: DataStore;
  owner?: string;
} = {}): Promise<{ ok: boolean; marketsUpdated: number; skipped?: boolean }> {
  const db = opts.db ?? getDb();
  const owner = opts.owner ?? `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

  const locked = await db.acquireJobLock("syncHotPrices", owner, LEASE_MS);
  if (!locked) {
    return { ok: true, marketsUpdated: 0, skipped: true };
  }

  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();

  try {
    const sinceIso = new Date(startedAt - HOT_WINDOW_MS).toISOString();
    const hotEvents = await db.listHotEvents(sinceIso);
    if (hotEvents.length === 0) {
      return { ok: true, marketsUpdated: 0 };
    }

    const eventIds = hotEvents.map((h) => h.eventId);
    const marketsByEvent = await db.getMarketsByEventIds(eventIds);
    const marketToEvent = new Map<string, string>();
    for (const [evId, markets] of marketsByEvent.entries()) {
      for (const m of markets) marketToEvent.set(m.id, evId);
    }

    const marketIds = Array.from(marketToEvent.keys());
    let marketsUpdated = 0;

    for (let i = 0; i < marketIds.length; i += 100) {
      const batch = marketIds.slice(i, i + 100);
      const res = await fetchMarketsByIds(batch, { db });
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
        const evId = marketToEvent.get(rawId) ?? "";
        const normalized = normalizeMarket(raw, evId, startedIso);
        if (!normalized) continue;
        updates.push({
          id: normalized.id,
          prices: normalized.prices,
          change24h: normalized.change24h,
          bestBid: normalized.bestBid,
          bestAsk: normalized.bestAsk,
          lastTradePrice: normalized.lastTradePrice,
          pricesUpdatedAt: startedIso,
        });
      }

      if (updates.length > 0) {
        await db.updateMarketPrices(updates);
        marketsUpdated += updates.length;
      }
    }

    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncHotPrices",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: true,
      detail: { hotEvents: hotEvents.length, marketsUpdated },
    });

    return { ok: true, marketsUpdated };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncHotPrices",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: false,
      detail: { error: message },
    });
    logger.error({ err: message }, "syncHotPrices failed");
    return { ok: false, marketsUpdated: 0 };
  } finally {
    await db.releaseJobLock("syncHotPrices", owner);
  }
}
