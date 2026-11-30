import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";
import { interleavePopularAndNew } from "@/server/search/search";

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const url = new URL(request.url);
  const offset = Math.max(0, Number.parseInt(url.searchParams.get("cursor") ?? "0", 10) || 0);
  const pageSize = 24;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const [hiddenEvents, hiddenTopics, savedIds] = await Promise.all([
    db.getHiddenEventIds(deviceId),
    db.getHiddenTopicSlugs(deviceId),
    db.getSavedEventIds(deviceId),
  ]);

  let openEvents = await db.listOpenEvents({ excludeEventIds: hiddenEvents });
  if (hiddenTopics.size > 0) {
    openEvents = openEvents.filter((ev) => !ev.topics.some((t) => hiddenTopics.has(t.slug)));
  }

  const ordered = interleavePopularAndNew(openEvents);
  const slice = ordered.slice(offset, offset + pageSize);
  const nextCursor = offset + pageSize < ordered.length ? String(offset + pageSize) : null;

  const marketsMap = await db.getMarketsByEventIds(slice.map((e) => e.id));
  const sample = getDataMode() === "fixtures";

  const cards = slice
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

  return NextResponse.json(
    { cards, nextCursor },
    { headers: { "Cache-Control": "private, max-age=30" } },
  );
}
