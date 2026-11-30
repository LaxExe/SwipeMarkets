import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";
import { searchEventsAndTopics } from "@/server/search/search";

const QuerySchema = z.object({
  q: z.string().max(100).default(""),
  type: z.enum(["all", "topics", "markets"]).default("all"),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "search");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    q: url.searchParams.get("q") ?? "",
    type: url.searchParams.get("type") ?? "all",
  });
  if (!parsed.success) return badRequest("Invalid search query");

  const q = parsed.data.q.trim();
  if (q.length < 2) {
    return NextResponse.json(
      { topics: [], markets: [] },
      { headers: { "Cache-Control": "private, max-age=30" } },
    );
  }

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const [hiddenEvents, savedIds] = await Promise.all([
    db.getHiddenEventIds(deviceId),
    db.getSavedEventIds(deviceId),
  ]);
  const openEvents = await db.listOpenEvents({ excludeEventIds: hiddenEvents });
  const { topics, events } = searchEventsAndTopics(openEvents, q);

  let markets: ReturnType<typeof buildCardView>[] = [];
  if (parsed.data.type !== "topics" && events.length > 0) {
    const marketsMap = await db.getMarketsByEventIds(events.map((e) => e.id));
    const sample = getDataMode() === "fixtures";
    markets = events
      .map((ev) => {
        const mks = marketsMap.get(ev.id) ?? [];
        if (mks.length === 0) return null;
        return buildCardView({
          event: ev,
          markets: mks,
          saved: savedIds.has(ev.id),
          sample,
        });
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);
  }

  // Strictly omit any trader profiles (R7)
  return NextResponse.json(
    {
      topics: parsed.data.type === "markets" ? [] : topics,
      markets,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
