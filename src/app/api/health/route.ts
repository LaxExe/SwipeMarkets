import { NextResponse } from "next/server";
import type { HealthResponse } from "@/shared/types";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, getDataMode } from "@/server/apiHelpers";
import { getCircuitStates } from "@/server/http/providerFetch";

export async function GET() {
  const db = getDb();
  await ensureSeededIfFixtures(db);

  const [counts, latestSyncs] = await Promise.all([db.getCounts(), db.getLatestSyncRuns()]);

  const formattedSyncs: HealthResponse["lastSyncs"] = {};
  for (const [job, run] of Object.entries(latestSyncs)) {
    formattedSyncs[job] = run
      ? {
          startedAt: run.startedAt,
          ms: run.ms,
          ok: run.ok,
          detail: run.detail,
        }
      : null;
  }

  const body: HealthResponse = {
    ok: true,
    dataMode: getDataMode(),
    dbBackend: db.backend,
    counts,
    lastSyncs: formattedSyncs,
    providers: getCircuitStates(),
    now: new Date().toISOString(),
  };

  return NextResponse.json(body, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
