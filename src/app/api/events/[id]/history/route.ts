import { NextResponse } from "next/server";
import { z } from "zod";
import { SPARKLINE_MAX_POINTS } from "@/shared/constants";
import type { PriceHistory } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest, notFound } from "@/server/apiHelpers";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { downsamplePoints, fetchTokenPriceHistory } from "@/server/providers/polymarket/dataApi";

const RangeSchema = z.enum(["1d", "1w", "1m", "max"]).default("1w");

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const { id } = await context.params;
  const url = new URL(request.url);
  const parsedRange = RangeSchema.safeParse(url.searchParams.get("range") ?? "1w");
  if (!parsedRange.success) {
    return badRequest("Invalid range parameter (expected 1d, 1w, 1m, or max)");
  }
  const range = parsedRange.data;
  const sparklineOnly = url.searchParams.get("sparkline") === "1";

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventById(id)) ?? (await db.getEventBySlug(id));
  if (!event) return notFound("Event not found");

  const markets = await db.getMarketsByEventId(event.id);
  const topOutcomes = buildOutcomesForEvent(markets).slice(0, sparklineOnly ? 1 : 3);

  const series: PriceHistory["series"] = [];
  let anyStale = false;

  if (getDataMode() === "fixtures") {
    // In fixtures mode, return cached/empty series without calling external providers (R3)
    for (const outcome of topOutcomes) {
      if (!outcome.tokenId) continue;
      series.push({
        label: outcome.label,
        tokenId: outcome.tokenId,
        points: [{ t: Date.now(), p: outcome.price }],
      });
    }
  } else {
    for (const outcome of topOutcomes) {
      if (!outcome.tokenId) continue;
      const res = await fetchTokenPriceHistory(outcome.tokenId, range, { db });
      if (res.stale) anyStale = true;
      const points = sparklineOnly
        ? downsamplePoints(res.points, SPARKLINE_MAX_POINTS)
        : downsamplePoints(res.points, 200);
      series.push({
        label: outcome.label,
        tokenId: outcome.tokenId,
        points,
      });
    }
  }

  const payload: PriceHistory = {
    range,
    series,
    stale: anyStale,
  };

  return NextResponse.json(payload, {
    headers: { "Cache-Control": "private, max-age=60" },
  });
}
