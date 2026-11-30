import type { CardView, EventDetail, FeedReason, OutcomeView, PricePoint } from "@/shared/types";
import type { EventDoc, MarketDoc } from "@/server/db/models";
import { isMarketOpen } from "./normalize";

export function buildOutcomesForEvent(markets: MarketDoc[]): OutcomeView[] {
  const open = markets.filter(isMarketOpen);
  const source = open.length > 0 ? open : markets;

  if (source.length === 1) {
    const m = source[0]!;
    const out: OutcomeView[] = m.outcomes.map((label, idx) => ({
      label,
      price: m.prices[idx] ?? 0,
      change24h: idx === 0 ? m.change24h : m.change24h !== null ? -m.change24h : null,
      tokenId: m.tokenIds[idx] ?? null,
      marketId: m.id,
    }));
    out.sort((a, b) => b.price - a.price);
    return out;
  }

  const out: OutcomeView[] = source.map((m) => {
    const yesIdx = m.outcomes.findIndex((o) => o.toLowerCase() === "yes");
    const idx = yesIdx >= 0 ? yesIdx : 0;
    return {
      label: m.groupLabel ?? m.question,
      price: m.prices[idx] ?? 0,
      change24h: m.change24h,
      tokenId: m.tokenIds[idx] ?? null,
      marketId: m.id,
    };
  });
  out.sort((a, b) => b.price - a.price);
  return out;
}

export function buildCardView(params: {
  event: EventDoc;
  markets: MarketDoc[];
  saved?: boolean;
  reason?: FeedReason;
  matchedTerm?: string;
  sparkline?: PricePoint[];
  sample?: boolean;
}): CardView {
  const { event, markets } = params;
  const allOutcomes = buildOutcomesForEvent(markets);
  const question =
    markets.length === 1 && markets[0]?.question ? markets[0].question : event.title;
  const pricesAsOf =
    markets.reduce<string>(
      (latest, m) => (m.pricesUpdatedAt > latest ? m.pricesUpdatedAt : latest),
      event.updatedAt,
    ) || event.updatedAt;

  return {
    eventId: event.id,
    slug: event.slug,
    question,
    category: event.category,
    topics: event.topics,
    outcomes: allOutcomes.slice(0, 3),
    outcomeCount: allOutcomes.length,
    sparkline: params.sparkline ?? [],
    volume24h: event.volume24h,
    endDate: event.endDate,
    imageUrl: event.imageUrl ?? null,
    isSports: event.isSports,
    pricesAsOf,
    saved: params.saved ?? false,
    reason: params.reason ?? { kind: "popular" },
    ...(params.matchedTerm ? { matchedTerm: params.matchedTerm } : {}),
    sample: params.sample ?? process.env.DATA_MODE === "fixtures",
  };
}

export function buildEventDetail(params: {
  event: EventDoc;
  markets: MarketDoc[];
  saved?: boolean;
  sparkline?: PricePoint[];
  similar?: Pick<CardView, "eventId" | "slug" | "question" | "category" | "outcomes">[];
  sample?: boolean;
}): EventDetail {
  const card = buildCardView(params);
  const allOutcomes = buildOutcomesForEvent(params.markets);
  return {
    ...card,
    description: params.event.description,
    allOutcomes,
    similar: params.similar ?? [],
  };
}
