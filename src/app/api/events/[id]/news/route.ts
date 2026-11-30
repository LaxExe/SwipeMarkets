import { NextResponse } from "next/server";
import { NEWS_LOOKBACK } from "@/shared/constants";
import type { Headline } from "@/shared/types";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, getDataMode, guardRequest, notFound } from "@/server/apiHelpers";
import { extractKeyTerms } from "@/server/matching/keywords";
import { filterAndRankHeadlines, serializeHeadline } from "@/server/matching/headlines";
import { GdeltProvider } from "@/server/providers/news/gdelt";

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

  if (getDataMode() === "fixtures") {
    // In fixtures mode, return stored linked articles without external network calls (R3)
    const links = await db.getArticleLinksForEvent(event.id);
    const articlesMap = await db.getArticlesByUrls(links.map((l) => l.articleUrl));
    const headlines: Headline[] = links
      .map((l) => articlesMap.get(l.articleUrl))
      .filter((a): a is NonNullable<typeof a> => Boolean(a))
      .slice(0, 5)
      .map(serializeHeadline);

    return NextResponse.json(
      { headlines, terms, stale: false },
      { headers: { "Cache-Control": "private, max-age=60" } },
    );
  }

  const provider = new GdeltProvider();
  const res = await provider.search({
    terms,
    timespan: NEWS_LOOKBACK,
    max: 50,
    priority,
  });

  const ranked = filterAndRankHeadlines(
    res.articles,
    terms,
    event.topics.map((t) => t.label),
  );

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
      headlines: ranked.map((r) => serializeHeadline(r.headline)),
      terms,
      stale: res.stale,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
