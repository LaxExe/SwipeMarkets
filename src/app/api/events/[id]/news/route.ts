import { NextResponse } from "next/server";
import { NEWS_LOOKBACK } from "@/shared/constants";
import type { Headline } from "@/shared/types";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, guardRequest, notFound } from "@/server/apiHelpers";
import { extractKeyTerms } from "@/server/matching/keywords";
import {
  filterAndRankHeadlines,
  serializeHeadline,
  titleMatchesTerm,
} from "@/server/matching/headlines";
import { getNewsProvider, getTransientArticleImage } from "@/server/providers/news";

const REPUTABLE_DOMAINS = new Set([
  "reuters.com",
  "apnews.com",
  "bbc.com",
  "bbc.co.uk",
  "bloomberg.com",
  "wsj.com",
  "ft.com",
  "nytimes.com",
  "washingtonpost.com",
  "economist.com",
  "cnbc.com",
  "theguardian.com",
  "espn.com",
  "theathletic.com",
  "theglobeandmail.com",
  "cbc.ca",
  "techcrunch.com",
  "theverge.com",
  "forbes.com",
  "axios.com",
  "politico.com",
  "npr.org",
  "coindesk.com",
  "theblock.co",
  "cnn.com",
  "abcnews.go.com",
  "cbsnews.com",
  "nbcnews.com",
  "aljazeera.com",
  "barrons.com",
  "marketwatch.com",
  "yahoo.com",
  "finance.yahoo.com",
]);

function isReputableDomain(domain: string): boolean {
  const clean = domain.toLowerCase().replace(/^www\./, "");
  if (REPUTABLE_DOMAINS.has(clean)) return true;
  for (const rep of REPUTABLE_DOMAINS) {
    if (clean.endsWith(`.${rep}`)) return true;
  }
  return false;
}

function selectTopReputableHeadlines(
  articles: Headline[],
  terms: string[],
  question: string,
): Headline[] {
  const questionTerms = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 4);

  const seen = new Set<string>();
  const scored: Array<{ headline: Headline; score: number }> = [];

  for (const art of articles) {
    if (seen.has(art.url)) continue;
    seen.add(art.url);
    const titleLow = art.title.toLowerCase();
    const reputable = isReputableDomain(art.domain);

    let termHits = 0;
    for (const t of terms) {
      if (titleMatchesTerm(titleLow, t)) termHits += 1;
    }
    let questionHits = 0;
    for (const w of questionTerms) {
      if (titleLow.includes(w)) questionHits += 1;
    }

    const relevance = termHits * 3 + Math.min(3, questionHits);
    if (relevance === 0) continue;

    // Heavily favor reputable outlets directly discussing the bet
    const score = (reputable ? 10 : 0) + relevance;
    scored.push({ headline: serializeHeadline(art), score });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 5).map((s) => s.headline);
}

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
  const [recentRes, topRes] = await Promise.all([
    provider.search({
      terms,
      timespan: NEWS_LOOKBACK,
      max: 25,
      priority,
    }),
    provider.search({
      terms,
      timespan: "all",
      max: 30,
      priority,
    }),
  ]);

  const rankedRecent = filterAndRankHeadlines(
    recentRes.articles,
    terms,
    event.topics.map((t) => t.label),
  );

  const recentHeadlines =
    rankedRecent.length > 0
      ? rankedRecent.map((r) => serializeHeadline(r.headline))
      : recentRes.articles.slice(0, 5).map(serializeHeadline);

  const topHeadlines = selectTopReputableHeadlines(
    [...topRes.articles, ...recentRes.articles],
    terms,
    event.title,
  );

  if (rankedRecent.length > 0 && !override) {
    await db.replaceArticleLinksForEvent(
      event.id,
      rankedRecent.map((r) => ({
        articleUrl: r.headline.url,
        eventId: event.id,
        score: r.score,
        matched: r.matched,
      })),
    );
  }

  const attachImage = (h: Headline) => {
    const imageUrl = getTransientArticleImage(h.url);
    return imageUrl ? { ...h, imageUrl } : h;
  };

  const finalTop = (topHeadlines.length > 0 ? topHeadlines : recentHeadlines).map(attachImage);
  const topUrls = new Set(finalTop.map((h) => h.url));
  const finalRecent = recentHeadlines.filter((h) => !topUrls.has(h.url)).map(attachImage);

  return NextResponse.json(
    {
      headlines: [...finalTop, ...finalRecent],
      top: finalTop,
      recent: finalRecent.length > 0 ? finalRecent : recentHeadlines.map(attachImage),
      terms,
      stale: recentRes.stale && topRes.stale,
    },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
