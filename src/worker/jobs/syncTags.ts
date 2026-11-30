import crypto from "node:crypto";
import { getDb, type DataStore, type TagDoc } from "@/server/db";
import { logger } from "@/server/logger";
import { fetchSportsMetadata, fetchTags } from "@/server/providers/polymarket/gamma";

const LEASE_MS = 10 * 60 * 1000;

export async function runSyncTags(opts: {
  db?: DataStore;
  owner?: string;
} = {}): Promise<{ ok: boolean; tagsUpserted: number; skipped?: boolean }> {
  const db = opts.db ?? getDb();
  const owner = opts.owner ?? `worker-${process.pid}-${crypto.randomUUID().slice(0, 8)}`;

  const locked = await db.acquireJobLock("syncTags", owner, LEASE_MS);
  if (!locked) {
    return { ok: true, tagsUpserted: 0, skipped: true };
  }

  const startedAt = Date.now();
  const startedIso = new Date(startedAt).toISOString();

  try {
    const [{ tags }, { sportsTagIds }] = await Promise.all([
      fetchTags(250, { db }),
      fetchSportsMetadata({ db }),
    ]);

    const docs: TagDoc[] = tags.map((t) => ({
      id: t.id,
      slug: t.slug,
      label: t.label,
      isSports: sportsTagIds.has(t.id),
    }));

    if (docs.length > 0) {
      await db.upsertTags(docs);
    }

    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncTags",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: true,
      detail: { tagsUpserted: docs.length, sportsTagIds: sportsTagIds.size },
    });

    return { ok: true, tagsUpserted: docs.length };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await db.recordSyncRun({
      id: crypto.randomUUID(),
      job: "syncTags",
      startedAt: startedIso,
      ms: Date.now() - startedAt,
      ok: false,
      detail: { error: message },
    });
    logger.error({ err: message }, "syncTags failed");
    return { ok: false, tagsUpserted: 0 };
  } finally {
    await db.releaseJobLock("syncTags", owner);
  }
}
