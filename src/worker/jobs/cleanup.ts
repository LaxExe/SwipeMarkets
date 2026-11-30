import crypto from "node:crypto";
import { getDb, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";

const LEASE_MS = 10 * 60 * 1000;
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

export async function runCleanup(opts: {
  db?: DataStore;
  owner?: string;
} = {}): Promise<{ ok: boolean; prunedCacheRows: number; skipped?: boolean }> {
  const db = opts.db ?? getDb();
  const owner = opts.owner ?? `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

  const locked = await db.acquireJobLock("cleanup", owner, LEASE_MS);
  if (!locked) {
    return { ok: true, prunedCacheRows: 0, skipped: true };
  }

  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();

  try {
    const cutoffIso = new Date(startedAt - THREE_DAYS_MS).toISOString();
    const prunedCacheRows = await db.pruneProviderCache(cutoffIso);

    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "cleanup",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: true,
      detail: { prunedCacheRows },
    });

    return { ok: true, prunedCacheRows };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "cleanup",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: false,
      detail: { error: message },
    });
    logger.error({ err: message }, "cleanup failed");
    return { ok: false, prunedCacheRows: 0 };
  } finally {
    await db.releaseJobLock("cleanup", owner);
  }
}
