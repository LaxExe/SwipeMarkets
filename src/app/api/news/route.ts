import { NextResponse } from "next/server";
import { z } from "zod";
import type { NewsStoryView } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { serializeHeadline } from "@/server/matching/headlines";

const QuerySchema = z.object({
  sort: z.enum(["latest", "active"]).default("latest"),
  category: z.string().max(32).optional(),
  cursor: z.string().max(64).optional(),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    sort: url.searchParams.get("sort") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
  });
  if (!parsed.success) return badRequest("Invalid news query");

  const offset = parsed.data.cursor ? Math.max(0, Number.parseInt(parsed.data.cursor, 10) || 0) : 0;
  const pageSize = 15;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const allStories = await db.listStories({
    category: parsed.data.category,
    sort: parsed.data.sort,
  });
  const slice = allStories.slice(offset, offset + pageSize);
  const nextCursor = offset + pageSize < allStories.length ? String(offset + pageSize) : null;

  const leadUrls = slice.map((s) => s.leadUrl);
  const eventIds = Array.from(new Set(slice.flatMap((s) => s.eventIds)));

  const [articlesMap, events, marketsMap] = await Promise.all([
    db.getArticlesByUrls(leadUrls),
    db.getEventsByIds(eventIds),
    db.getMarketsByEventIds(eventIds),
  ]);
  const eventById = new Map(events.map((e) => [e.id, e]));

  const stories: NewsStoryView[] = [];
  for (const s of slice) {
    const leadArt = articlesMap.get(s.leadUrl);
    if (!leadArt) continue;

    const markets = s.eventIds
      .map((eid) => {
        const ev = eventById.get(eid);
        if (!ev) return null;
        const mks = marketsMap.get(eid) ?? [];
        if (mks.length === 0) return null;
        return {
          eventId: ev.id,
          slug: ev.slug,
          question: mks.length === 1 && mks[0]?.question ? mks[0].question : ev.title,
          outcomes: buildOutcomesForEvent(mks).slice(0, 2),
        };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    if (markets.length === 0) continue;

    stories.push({
      id: s.id,
      category: s.category,
      lead: serializeHeadline(leadArt),
      moreSources: Math.max(0, s.articleUrls.length - 1),
      markets,
      activity24h: s.activity24h,
    });
  }

  return NextResponse.json(
    { stories, nextCursor },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
