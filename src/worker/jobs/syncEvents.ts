import crypto from "node:crypto";
import { getDb, type DataStore, type EventDoc, type MarketDoc } from "@/server/db";
import { logger } from "@/server/logger";
import { fetchEventsKeyset, fetchSportsMetadata } from "@/server/providers/polymarket/gamma";
import { normalizeEvent } from "@/server/providers/polymarket/normalize";

const LEASE_MS = 10 * 60 * 1000;
const MAX_PAGES = 10;

export async function runSyncEvents(opts: {
  db?: DataStore;
  maxPages?: number;
  owner?: string;
} = {}): Promise<{ ok: boolean; eventsUpserted: number; marketsUpserted: number; deactivated: number; skipped?: boolean }> {
  const db = opts.db ?? getDb();
  const owner = opts.owner ?? `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;
  const maxPages = opts.maxPages ?? MAX_PAGES;

  const locked = await db.acquireJobLock("syncEvents", owner, LEASE_MS);
  if (!locked) {
    logger.info("syncEvents skipped: lock held");
    return { ok: true, eventsUpserted: 0, marketsUpserted: 0, deactivated: 0, skipped: true };
  }

  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();

  try {
    const [sportsTagSlugs, sportsMeta] = await Promise.all([
      db.getSportsTagSlugs(),
      fetchSportsMetadata({ db }).catch(() => ({ sportsTagIds: new Set<string>(), stale: true })),
    ]);

    const seenEventIds = new Set<string>();
    const allEvents: EventDoc[] = [];
    const allMarkets: MarketDoc[] = [];
    let cursor: string | null = null;
    let pagesFetched = 0;

    for (let page = 0; page < maxPages; page += 1) {
      const res = await fetchEventsKeyset(
        { limit: 50, afterCursor: cursor ?? undefined },
        { db },
      );
      pagesFetched += 1;

      for (const raw of res.events) {
        const normalized = normalizeEvent(raw, {
          sportsTagSlugs,
          sportsTagIds: sportsMeta.sportsTagIds,
          nowIso: startedIso,
        });
        if (!normalized) continue;
        seenEventIds.add(normalized.event.id);
        allEvents.push(normalized.event);
        allMarkets.push(...normalized.markets);
      }

      if (!res.nextCursor || res.events.length === 0) break;
      cursor = res.nextCursor;
    }

    if (allEvents.length > 0) {
      await db.upsertEvents(allEvents);
    }
    if (allMarkets.length > 0) {
      await db.upsertMarkets(allMarkets);
    }

    // Only mark missed syncs if we reached the end of pagination
    const deactivated =
      cursor === null && seenEventIds.size > 0
        ? await db.markMissedSyncs(seenEventIds, startedIso)
        : 0;

    const ms = Date.now() - startedAt;
    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncEvents",
      startedAt: startedIso,
      ms,
      ok: true,
      detail: {
        pagesFetched,
        eventsUpserted: allEvents.length,
        marketsUpserted: allMarkets.length,
        deactivated,
      },
    });

    return {
      ok: true,
      eventsUpserted: allEvents.length,
      marketsUpserted: allMarkets.length,
      deactivated,
    };
  } catch (err) {
    const ms = Date.now() - startedAt;
    const message = err instanceof Error ? err.message : String(err);
    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncEvents",
      startedAt: startedIso,
      ms,
      ok: false,
      detail: { error: message },
    });
    logger.error({ err: message }, "syncEvents failed");
    return { ok: false, eventsUpserted: 0, marketsUpserted: 0, deactivated: 0 };
  } finally {
    await db.releaseJobLock("syncEvents", owner);
  }
}
