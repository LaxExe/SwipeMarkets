import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import type { Category, NewsStoryView } from "@/shared/types";
import { getDb, type ArticleDoc, type EventDoc } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { normalizeTitleKey, serializeHeadline } from "@/server/matching/headlines";
import { clusterAndMatchStories } from "@/server/matching/stories";
import { computeTrendingTopics, searchEventsAndTopics } from "@/server/search/search";
import { getNewsProvider, getTransientArticleImage } from "@/server/providers/news";

const QuerySchema = z.object({
  sort: z.enum(["latest", "active"]).default("latest"),
  category: z.string().max(32).optional(),
  topic: z.string().max(80).optional(),
  cursor: z.string().max(64).optional(),
});

async function buildLiveStoriesForTopicOrCategory(params: {
  topic?: string;
  category?: string;
  openEvents: EventDoc[];
}): Promise<NewsStoryView[]> {
  const { topic, category, openEvents } = params;
  const db = getDb();
  const provider = getNewsProvider();

  let scopedEvents = openEvents;
  let queryTerms: string[] = [];

  if (topic && topic.trim().length >= 2) {
    const cleanTopic = topic.trim();
    const { events } = searchEventsAndTopics(openEvents, cleanTopic);
    scopedEvents = events.length > 0 ? events : openEvents.slice(0, 40);
    queryTerms = [cleanTopic];
  } else {
    if (category && category !== "All") {
      scopedEvents = openEvents.filter((e) => e.category === category);
    }
    const topTopics = computeTrendingTopics(scopedEvents, 4).map((t) => t.label);
    queryTerms =
      topTopics.length > 0
        ? topTopics
        : category && category !== "All"
          ? [category]
          : ["Economy", "Politics", "Crypto", "Tech"];
  }

  const res = await provider.search({
    terms: queryTerms,
    timespan: topic ? "7d" : "1d",
    max: 25,
    priority: "high",
  });

  if (res.articles.length === 0) return [];

  const nowIso = new Date().toISOString();
  const articleDocs: ArticleDoc[] = res.articles.map((a) => ({
    url: a.url,
    title: a.title,
    domain: a.domain,
    language: "English",
    sourceCountry: "US",
    publishedAt: a.publishedAt,
    fetchedAt: nowIso,
    titleKey: normalizeTitleKey(a.title),
  }));

  const targetCat: Category =
    category && category !== "All"
      ? (category as Category)
      : (scopedEvents[0]?.category ?? "World");

  const matched = clusterAndMatchStories(articleDocs, scopedEvents, targetCat, nowIso);
  const allEventIds = Array.from(
    new Set([
      ...matched.flatMap((s) => s.eventIds),
      ...scopedEvents.slice(0, 3).map((e) => e.id),
    ]),
  );
  const marketsMap = await db.getMarketsByEventIds(allEventIds);
  const eventById = new Map(scopedEvents.map((e) => [e.id, e]));

  const formatMarket = (ev: EventDoc) => {
    const mks = marketsMap.get(ev.id) ?? [];
    if (mks.length === 0) return null;
    return {
      eventId: ev.id,
      slug: ev.slug,
      question: mks.length === 1 && mks[0]?.question ? mks[0].question : ev.title,
      outcomes: buildOutcomesForEvent(mks).slice(0, 2),
    };
  };

  if (matched.length > 0) {
    const artByUrl = new Map(articleDocs.map((a) => [a.url, a]));
    const out: NewsStoryView[] = [];
    for (const s of matched) {
      const lead = artByUrl.get(s.leadUrl);
      if (!lead) continue;
      const markets = s.eventIds
        .map((id) => eventById.get(id))
        .filter((e): e is EventDoc => Boolean(e))
        .map(formatMarket)
        .filter((x): x is NonNullable<typeof x> => x !== null);
      if (markets.length === 0) continue;
      out.push({
        id: s.id,
        category: s.category,
        lead: serializeHeadline(lead),
        moreSources: Math.max(0, s.articleUrls.length - 1),
        markets,
        activity24h: s.activity24h,
      });
    }
    if (out.length > 0) return out;
  }

  // Fallback for explicit topic queries: attach the top matching markets for that topic
  const fallbackMarkets = scopedEvents
    .slice(0, 3)
    .map(formatMarket)
    .filter((x): x is NonNullable<typeof x> => x !== null);
  const fallbackActivity = scopedEvents.slice(0, 3).reduce((acc, e) => acc + e.volume24h, 0);

  return articleDocs.slice(0, 12).map((art) => ({
    id: `st_${crypto.createHash("sha1").update(art.url).digest("hex").slice(0, 12)}`,
    category: targetCat,
    lead: serializeHeadline(art),
    moreSources: 0,
    markets: fallbackMarkets,
    activity24h: fallbackActivity,
  }));
}

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    sort: url.searchParams.get("sort") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    topic: url.searchParams.get("topic") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
  });
  if (!parsed.success) return badRequest("Invalid news query");

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const openEvents = await db.listOpenEvents({ limit: 300 });
  const topic = parsed.data.topic?.trim();
  const category = parsed.data.category;

  let stories: NewsStoryView[] = [];

  if (!topic) {
    const stored = await db.listStories({
      category,
      sort: parsed.data.sort,
    });

    if (stored.length > 0) {
      const leadUrls = stored.map((s) => s.leadUrl);
      const eventIds = Array.from(new Set(stored.flatMap((s) => s.eventIds)));
      const [articlesMap, events, marketsMap] = await Promise.all([
        db.getArticlesByUrls(leadUrls),
        db.getEventsByIds(eventIds),
        db.getMarketsByEventIds(eventIds),
      ]);
      const eventById = new Map(events.map((e) => [e.id, e]));

      for (const s of stored) {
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
    }
  }

  // On-demand live fetch when topic is specified or no stored stories exist yet
  if (stories.length === 0) {
    stories = await buildLiveStoriesForTopicOrCategory({
      topic,
      category,
      openEvents,
    });
  }

  if (parsed.data.sort === "active") {
    stories.sort(
      (a, b) =>
        b.activity24h - a.activity24h ||
        Date.parse(b.lead.publishedAt) - Date.parse(a.lead.publishedAt),
    );
  } else {
    stories.sort((a, b) => Date.parse(b.lead.publishedAt) - Date.parse(a.lead.publishedAt));
  }

  const enriched = stories.slice(0, 15).map((s) => {
    const img = getTransientArticleImage(s.lead.url);
    return img ? { ...s, lead: { ...s.lead, imageUrl: img } } : s;
  });

  return NextResponse.json(
    { stories: enriched, nextCursor: null },
    { headers: { "Cache-Control": "private, max-age=60" } },
  );
}
