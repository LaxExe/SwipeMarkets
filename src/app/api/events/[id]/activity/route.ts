import { NextResponse } from "next/server";
import type { ActivitySummary } from "@/shared/types";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, getDataMode, guardRequest, notFound } from "@/server/apiHelpers";
import { fetchConditionActivity24h } from "@/server/providers/polymarket/dataApi";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const { id } = await context.params;
  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventById(id)) ?? (await db.getEventBySlug(id));
  if (!event) return notFound("Event not found");

  const markets = await db.getMarketsByEventId(event.id);
  const conditionIds = markets
    .map((m) => m.conditionId)
    .filter((c): c is string => Boolean(c));

  if (getDataMode() === "fixtures") {
    const summary: ActivitySummary = {
      trades24h: 0,
      volume24hUsd: event.volume24h,
      largestTradeUsd: null,
      asOf: event.updatedAt,
    };
    return NextResponse.json(summary, {
      headers: { "Cache-Control": "private, max-age=30" },
    });
  }

  const { summary } = await fetchConditionActivity24h(conditionIds, event.volume24h, { db });
  return NextResponse.json(summary, {
    headers: { "Cache-Control": "private, max-age=30" },
  });
}
