import crypto from "node:crypto";
import {
  MOVER_MIN_CHANGE,
  MOVER_MIN_VOLUME,
  STORY_CLUSTER_JACCARD,
} from "@/shared/constants";
import type { Category, Headline, OutcomeView } from "@/shared/types";
import type { ArticleDoc, EventDoc, MarketDoc, StoryDoc } from "@/server/db/models";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { extractKeyTerms } from "./keywords";
import { jaccardSimilarity, normalizeTitleKey, titleMatchesTerm } from "./headlines";

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

export function clusterAndMatchStories(
  articles: ArticleDoc[],
  openEvents: EventDoc[],
  category: Category,
  nowIso: string = new Date().toISOString(),
): StoryDoc[] {
  if (articles.length === 0 || openEvents.length === 0) return [];

  // 1. Cluster articles with titleKey Jaccard >= 0.5 within 6h
  const sorted = [...articles].sort(
    (a, b) => Date.parse(a.publishedAt) - Date.parse(b.publishedAt),
  );
  const clusters: ArticleDoc[][] = [];

  for (const art of sorted) {
    const artMs = Date.parse(art.publishedAt);
    const artKey = art.titleKey || normalizeTitleKey(art.title);
    let placed = false;

    for (const cluster of clusters) {
      const rep = cluster[0]!;
      const repMs = Date.parse(rep.publishedAt);
      if (Math.abs(artMs - repMs) <= SIX_HOURS_MS) {
        const repKey = rep.titleKey || normalizeTitleKey(rep.title);
        if (jaccardSimilarity(artKey, repKey) >= STORY_CLUSTER_JACCARD) {
          cluster.push(art);
          placed = true;
          break;
        }
      }
    }

    if (!placed) clusters.push([art]);
  }

  // 2. Build inverted index of open events' key terms
  const eventTerms = openEvents.map((ev) => ({
    event: ev,
    terms: extractKeyTerms({
      title: ev.title,
      topics: ev.topics,
      category: ev.category,
    }),
    topicLabels: new Set(ev.topics.map((t) => t.label.toLowerCase())),
  }));

  const stories: StoryDoc[] = [];

  for (const cluster of clusters) {
    // Lead = earliest from most frequent domain
    const domainCounts = new Map<string, number>();
    for (const a of cluster) {
      domainCounts.set(a.domain, (domainCounts.get(a.domain) ?? 0) + 1);
    }
    const lead = [...cluster].sort(
      (a, b) =>
        (domainCounts.get(b.domain) ?? 0) - (domainCounts.get(a.domain) ?? 0) ||
        Date.parse(a.publishedAt) - Date.parse(b.publishedAt),
    )[0]!;

    const leadLower = lead.title.toLowerCase();
    const matchedEvents: Array<{ event: EventDoc; score: number }> = [];

    for (const entry of eventTerms) {
      let score = 0;
      for (const term of entry.terms) {
        if (titleMatchesTerm(leadLower, term)) {
          score += entry.topicLabels.has(term.toLowerCase()) ? 2 : 1;
        }
      }
      if (score >= 2) {
        matchedEvents.push({ event: entry.event, score });
      }
    }

    // Drop stories with zero qualifying linked markets (§15.4)
    if (matchedEvents.length === 0) continue;

    matchedEvents.sort(
      (a, b) => b.score - a.score || b.event.volume24h - a.event.volume24h,
    );
    const topEvents = matchedEvents.slice(0, 3);
    const activity24h = topEvents.reduce((sum, x) => sum + x.event.volume24h, 0);

    stories.push({
      id: `st_${crypto.createHash("sha1").update(lead.url).digest("hex").slice(0, 12)}`,
      category,
      leadUrl: lead.url,
      articleUrls: cluster.map((a) => a.url),
      eventIds: topEvents.map((x) => x.event.id),
      activity24h,
      publishedAt: lead.publishedAt,
      builtAt: nowIso,
    });
  }

  return stories.sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt));
}

export interface MoverFrame {
  eventId: string;
  slug: string;
  question: string;
  category: Category;
  leadingOutcome: OutcomeView;
  previousPrice: number;
  change24h: number;
  volume24h: number;
  pricesAsOf: string;
  headline: Headline | null;
}

export interface MoverRing {
  id: string;
  label: string;
  category: Category | "ForYou";
  frames: MoverFrame[];
}

export function computeMoverRings(
  openEvents: EventDoc[],
  marketsMap: Map<string, MarketDoc[]>,
  userTopTopics: Set<string>,
): MoverRing[] {
  const allMovers: MoverFrame[] = [];

  for (const ev of openEvents) {
    if (ev.volume24h < MOVER_MIN_VOLUME) continue;
    const markets = marketsMap.get(ev.id) ?? [];
    const outcomes = buildOutcomesForEvent(markets);
    const lead = outcomes[0];
    if (!lead || lead.change24h === null) continue;
    if (Math.abs(lead.change24h) < MOVER_MIN_CHANGE) continue;

    const prevPrice = Math.max(0, Math.min(1, lead.price - lead.change24h));
    allMovers.push({
      eventId: ev.id,
      slug: ev.slug,
      question: markets.length === 1 && markets[0]?.question ? markets[0].question : ev.title,
      category: ev.category,
      leadingOutcome: lead,
      previousPrice: prevPrice,
      change24h: lead.change24h,
      volume24h: ev.volume24h,
      pricesAsOf: markets[0]?.pricesUpdatedAt ?? ev.updatedAt,
      headline: null,
    });
  }

  allMovers.sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h));

  const rings: MoverRing[] = [];

  // "For you" ring (top 5 followed topics, or overall top movers on cold start)
  const evById = new Map(openEvents.map((e) => [e.id, e]));
  const forYouFrames =
    userTopTopics.size > 0
      ? allMovers.filter((m) => evById.get(m.eventId)?.topics.some((t) => userTopTopics.has(t.slug)))
      : allMovers;

  if (forYouFrames.length > 0) {
    rings.push({
      id: "for-you",
      label: "For you",
      category: "ForYou",
      frames: forYouFrames.slice(0, 10),
    });
  }

  // Category rings with >= 3 movers
  const byCategory = new Map<Category, MoverFrame[]>();
  for (const m of allMovers) {
    const arr = byCategory.get(m.category) ?? [];
    arr.push(m);
    byCategory.set(m.category, arr);
  }

  for (const [cat, frames] of byCategory.entries()) {
    if (frames.length >= 3) {
      rings.push({
        id: cat.toLowerCase(),
        label: cat,
        category: cat,
        frames: frames.slice(0, 10),
      });
    }
  }

  return rings;
}
