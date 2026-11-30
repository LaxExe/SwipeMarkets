import { MAX_TOPICS_PER_EVENT } from "@/shared/constants";
import { isGenericTag, mapTagsToCategory } from "@/shared/categories";
import type { EventDoc, MarketDoc, TeamInfo } from "@/server/db/models";
import { logger } from "@/server/logger";
import { GammaEventSchema, GammaMarketSchema, type GammaMarketRaw } from "./schemas";

const loggedInvalidMarkets = new Set<string>();

export function stripHtmlAndClean(input: string | null | undefined, maxLen: number): string {
  if (!input) return "";
  const cleaned = input
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (cleaned.length <= maxLen) return cleaned;
  return cleaned.slice(0, maxLen).trim();
}

export function safeParseJsonArray(raw: unknown): unknown[] | null {
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function normalizeMarket(
  rawInput: unknown,
  eventId: string,
  nowIso: string,
): MarketDoc | null {
  const parsed = GammaMarketSchema.safeParse(rawInput);
  if (!parsed.success) {
    logger.warn({ eventId, issues: parsed.error.issues.length }, "skipping malformed market");
    return null;
  }
  const m: GammaMarketRaw = parsed.data;

  const outcomesArr = safeParseJsonArray(m.outcomes);
  const pricesArr = safeParseJsonArray(m.outcomePrices);
  const tokenIdsArr = safeParseJsonArray(m.clobTokenIds) ?? [];

  if (!outcomesArr || !pricesArr || outcomesArr.length === 0 || outcomesArr.length !== pricesArr.length) {
    if (!loggedInvalidMarkets.has(m.id)) {
      loggedInvalidMarkets.add(m.id);
      logger.warn({ marketId: m.id, eventId }, "skipping market with invalid outcomes/prices JSON");
    }
    return null;
  }

  const prices: number[] = [];
  for (const p of pricesArr) {
    const n = typeof p === "number" ? p : Number(p);
    if (!Number.isFinite(n) || n < 0 || n > 1) {
      if (!loggedInvalidMarkets.has(m.id)) {
        loggedInvalidMarkets.add(m.id);
        logger.warn({ marketId: m.id, eventId }, "skipping market with out-of-range price");
      }
      return null;
    }
    prices.push(n);
  }

  const outcomes = outcomesArr.map((o) => stripHtmlAndClean(String(o), 120));
  const tokenIds = tokenIdsArr.map((t) => String(t));

  const question = stripHtmlAndClean(m.question ?? m.groupItemTitle ?? "", 300);
  if (!question) return null;

  const resolutionStatus = m.resolutionStatus ?? m.umaResolutionStatus ?? null;

  return {
    id: m.id,
    eventId,
    slug: m.slug ?? m.id,
    question,
    groupLabel: m.groupItemTitle ? stripHtmlAndClean(m.groupItemTitle, 120) : null,
    conditionId: m.conditionId ?? null,
    tokenIds,
    outcomes,
    prices,
    change24h: m.oneDayPriceChange ?? null,
    bestBid: m.bestBid ?? null,
    bestAsk: m.bestAsk ?? null,
    lastTradePrice: m.lastTradePrice ?? null,
    volume24h: m.volume24hr ?? 0,
    liquidity: m.liquidityNum ?? m.liquidity ?? null,
    resolutionStatus,
    sportsMarketType: m.sportsMarketType ?? null,
    active: m.active ?? true,
    closed: m.closed ?? false,
    pricesUpdatedAt: nowIso,
    updatedAt: nowIso,
  };
}

export function isMarketOpen(m: MarketDoc): boolean {
  if (!m.active || m.closed) return false;
  if (m.resolutionStatus?.toLowerCase() === "resolved") return false;
  return true;
}

export interface NormalizedEventBundle {
  event: EventDoc;
  markets: MarketDoc[];
}

export function normalizeEvent(
  rawInput: unknown,
  opts: { sportsTagSlugs?: Set<string>; sportsTagIds?: Set<string>; nowIso?: string } = {},
): NormalizedEventBundle | null {
  const parsed = GammaEventSchema.safeParse(rawInput);
  if (!parsed.success) {
    logger.warn({ issues: parsed.error.issues.length }, "skipping malformed event");
    return null;
  }

  const ev = parsed.data;
  const nowIso = opts.nowIso ?? new Date().toISOString();
  const title = stripHtmlAndClean(ev.title ?? "", 300);
  if (!title) return null;

  const rawMarkets = ev.markets ?? [];
  const markets: MarketDoc[] = [];
  for (const rm of rawMarkets) {
    const nm = normalizeMarket(rm, ev.id, nowIso);
    if (nm) markets.push(nm);
  }

  if (markets.length === 0) return null;

  const rawTags = ev.tags ?? [];
  const topics: { slug: string; label: string }[] = [];
  const seenSlugs = new Set<string>();
  let hasSportsTag = false;

  for (const t of rawTags) {
    const slug = (t.slug ?? "").trim().toLowerCase();
    const label = stripHtmlAndClean(t.label ?? t.slug ?? "", 80);
    if (opts.sportsTagSlugs?.has(slug) || opts.sportsTagIds?.has(t.id)) {
      hasSportsTag = true;
    }
    if (!slug || seenSlugs.has(slug) || isGenericTag(slug, label)) continue;
    seenSlugs.add(slug);
    topics.push({ slug, label: label || slug });
    if (topics.length >= MAX_TOPICS_PER_EVENT) break;
  }

  const isSports =
    Boolean(ev.gameId) ||
    markets.some((m) => Boolean(m.sportsMarketType)) ||
    hasSportsTag;

  const category = mapTagsToCategory(
    rawTags.map((t) => ({ slug: t.slug ?? "", label: t.label ?? "" })),
    isSports,
  );

  const volume24h =
    ev.volume24hr !== undefined
      ? ev.volume24hr
      : markets.reduce((acc, m) => acc + (m.volume24h || 0), 0);

  const teams: TeamInfo[] | null =
    ev.teams && ev.teams.length > 0
      ? ev.teams
          .filter((t) => Boolean(t.name))
          .map((t) => ({
            name: stripHtmlAndClean(t.name, 80),
            abbreviation: t.abbreviation ? stripHtmlAndClean(t.abbreviation, 12) : undefined,
            ordering: t.ordering,
          }))
      : null;

  // Game start time only from explicit gameStartTime (never fall back to endDate!)
  const rawGameStart =
    ev.gameStartTime ??
    (rawMarkets.find((m) => Boolean(m.gameStartTime))?.gameStartTime ?? null);

  const seriesId = ev.series?.[0]?.id ?? ev.seriesSlug ?? null;
  const openMarkets = markets.filter(isMarketOpen);

  const rawImage = ev.image ?? ev.icon ?? null;
  const safeImageUrl =
    rawImage && typeof rawImage === "string" && rawImage.startsWith("https://")
      ? rawImage
      : null;

  const event: EventDoc = {
    id: ev.id,
    slug: ev.slug ?? ev.id,
    title,
    description: ev.description ? stripHtmlAndClean(ev.description, 4000) : null,
    imageUrl: safeImageUrl,
    category,
    topics,
    seriesId,
    gameId: ev.gameId ?? null,
    isSports,
    league: isSports ? (ev.seriesSlug ?? topics[0]?.slug ?? null) : null,
    gameStartAt: rawGameStart && !Number.isNaN(Date.parse(rawGameStart)) ? new Date(rawGameStart).toISOString() : null,
    teams,
    startDate: ev.startDate && !Number.isNaN(Date.parse(ev.startDate)) ? new Date(ev.startDate).toISOString() : null,
    endDate: ev.endDate && !Number.isNaN(Date.parse(ev.endDate)) ? new Date(ev.endDate).toISOString() : null,
    volume24h,
    active: (ev.active ?? true) && openMarkets.length > 0,
    closed: (ev.closed ?? false) || openMarkets.length === 0,
    firstSeenAt: ev.createdAt && !Number.isNaN(Date.parse(ev.createdAt)) ? new Date(ev.createdAt).toISOString() : nowIso,
    lastSeenAt: nowIso,
    missedSyncs: 0,
    updatedAt: nowIso,
  };

  return { event, markets };
}
