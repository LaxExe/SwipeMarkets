import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";
import { buildEffectiveWeightMap } from "@/server/ranking/weights";
import { computeMoverRings } from "@/server/matching/stories";
import { serializeHeadline } from "@/server/matching/headlines";

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const [openEvents, interests] = await Promise.all([
    db.listOpenEvents({ limit: 300 }),
    db.listInterests(deviceId),
  ]);

  const weights = buildEffectiveWeightMap(interests);
  const topTopics = Array.from(weights.entries())
    .filter(([k, w]) => k.startsWith("topic:") && w > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k]) => k.slice("topic:".length));

  const marketsMap = await db.getMarketsByEventIds(openEvents.map((e) => e.id));
  const rings = computeMoverRings(openEvents, marketsMap, new Set(topTopics));

  // Attach any already-cached headline per mover frame (no blocking external calls)
  for (const ring of rings) {
    for (const frame of ring.frames) {
      const links = await db.getArticleLinksForEvent(frame.eventId);
      const topLink = links[0];
      if (topLink) {
        const map = await db.getArticlesByUrls([topLink.articleUrl]);
        const art = map.get(topLink.articleUrl);
        if (art) frame.headline = serializeHeadline(art);
      }
    }
  }

  return NextResponse.json(
    { rings },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
