import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, getDataMode, guardRequest, notFound } from "@/server/apiHelpers";
import { buildEventDetail, buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { id } = await context.params;
  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventById(id)) ?? (await db.getEventBySlug(id));
  if (!event) return notFound("Event not found");

  const [markets, savedIds, openEvents] = await Promise.all([
    db.getMarketsByEventId(event.id),
    db.getSavedEventIds(deviceId),
    db.listOpenEvents({ limit: 100 }),
  ]);

  const topicSet = new Set(event.topics.map((t) => t.slug));
  const similarCandidates = openEvents
    .filter((e) => e.id !== event.id)
    .map((e) => {
      const shared = e.topics.reduce((acc, t) => acc + (topicSet.has(t.slug) ? 1 : 0), 0);
      return { event: e, shared };
    })
    .filter((x) => x.shared > 0 || x.event.category === event.category)
    .sort((a, b) => b.shared - a.shared || b.event.volume24h - a.event.volume24h)
    .slice(0, 8);

  const simMarketsMap = await db.getMarketsByEventIds(
    similarCandidates.map((s) => s.event.id),
  );

  const similar = similarCandidates.map(({ event: sim }) => {
    const simMarkets = simMarketsMap.get(sim.id) ?? [];
    const outcomes = buildOutcomesForEvent(simMarkets).slice(0, 2);
    return {
      eventId: sim.id,
      slug: sim.slug,
      question: simMarkets.length === 1 && simMarkets[0]?.question ? simMarkets[0].question : sim.title,
      category: sim.category,
      outcomes,
    };
  });

  const detail = buildEventDetail({
    event,
    markets,
    saved: savedIds.has(event.id),
    similar,
    sample: getDataMode() === "fixtures",
  });

  void db.touchHotEvents([event.id], new Date().toISOString());

  return NextResponse.json(detail, {
    headers: { "Cache-Control": "private, max-age=15" },
  });
}
