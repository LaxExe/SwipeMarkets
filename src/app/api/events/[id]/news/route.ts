import { NextResponse } from "next/server";
import { NEWS_LOOKBACK } from "@/shared/constants";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, guardRequest, notFound } from "@/server/apiHelpers";
import { extractKeyTerms } from "@/server/matching/keywords";
import { filterAndRankHeadlines, serializeHeadline } from "@/server/matching/headlines";
import { getNewsProvider } from "@/server/providers/news";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { id } = await context.params;
  const url = new URL(request.url);
  const priority = url.searchParams.get("priority") === "low" ? "low" : "high";

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventById(id)) ?? (await db.getEventBySlug(id));
  if (!event) return notFound("Event not found");

  const [markets, override] = await Promise.all([
    db.getMarketsByEventId(event.id),
    db.getSearchTermOverride(deviceId, event.id),
  ]);

  const terms = extractKeyTerms({
    title: event.title,
    marketQuestions: markets.map((m) => m.question),
    topics: event.topics,
    category: event.category,
    overrideTerms: override?.terms ?? null,
  });

  const provider = getNewsProvider();
  const res = await provider.search({
    terms,
    timespan: NEWS_LOOKBACK,
    max: 30,
    priority,
  });

  const ranked = filterAndRankHeadlines(
    res.articles,
    terms,
    event.topics.map((t) => t.label),
  );

  // If strict multi-term filter returned 0 but provider returned articles, keep top 5 matching any term
  const finalHeadlines =
    ranked.length > 0
      ? ranked.map((r) => serializeHeadline(r.headline))
      : res.articles.slice(0, 5).map(serializeHeadline);

  if (ranked.length > 0 && !override) {
    await db.replaceArticleLinksForEvent(
      event.id,
      ranked.map((r) => ({
        articleUrl: r.headline.url,
        eventId: event.id,
        score: r.score,
        matched: r.matched,
      })),
    );
  }

  return NextResponse.json(
    {
      headlines: finalHeadlines,
      terms,
      stale: res.stale,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
