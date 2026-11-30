import { z } from "zod";

const numOrStringToNum = z
  .union([z.number(), z.string()])
  .transform((v) => {
    const n = typeof v === "number" ? v : Number(v);
    return Number.isFinite(n) ? n : undefined;
  })
  .optional();

export const GammaTagSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    slug: z.string().optional(),
    label: z.string().optional(),
  })
  .passthrough();

export const GammaTeamSchema = z
  .object({
    name: z.string().optional(),
    abbreviation: z.string().optional(),
    ordering: z.string().optional(),
  })
  .passthrough();

export const GammaSeriesSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String).optional(),
    slug: z.string().optional(),
  })
  .passthrough();

export const GammaMarketSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    slug: z.string().optional(),
    question: z.string().optional(),
    groupItemTitle: z.string().nullable().optional(),
    conditionId: z.string().nullable().optional(),
    clobTokenIds: z.union([z.string(), z.array(z.string())]).nullable().optional(),
    outcomes: z.union([z.string(), z.array(z.string())]).nullable().optional(),
    outcomePrices: z.union([z.string(), z.array(z.union([z.string(), z.number()]))]).nullable().optional(),
    volume24hr: numOrStringToNum,
    liquidity: numOrStringToNum,
    liquidityNum: numOrStringToNum,
    active: z.boolean().optional(),
    closed: z.boolean().optional(),
    lastTradePrice: numOrStringToNum,
    oneDayPriceChange: numOrStringToNum,
    bestBid: numOrStringToNum,
    bestAsk: numOrStringToNum,
    endDate: z.string().nullable().optional(),
    endDateIso: z.string().nullable().optional(),
    startDate: z.string().nullable().optional(),
    startDateIso: z.string().nullable().optional(),
    createdAt: z.string().nullable().optional(),
    resolutionStatus: z.string().nullable().optional(),
    umaResolutionStatus: z.string().nullable().optional(),
    sportsMarketType: z.string().nullable().optional(),
    gameStartTime: z.string().nullable().optional(),
  })
  .passthrough();

export const GammaEventSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    slug: z.string().optional(),
    title: z.string().optional(),
    description: z.string().nullable().optional(),
    image: z.string().nullable().optional(),
    icon: z.string().nullable().optional(),
    startDate: z.string().nullable().optional(),
    endDate: z.string().nullable().optional(),
    createdAt: z.string().nullable().optional(),
    volume24hr: numOrStringToNum,
    active: z.boolean().optional(),
    closed: z.boolean().optional(),
    gameId: z.union([z.string(), z.number()]).transform(String).nullable().optional(),
    gameStartTime: z.string().nullable().optional(),
    seriesSlug: z.string().nullable().optional(),
    series: z.array(GammaSeriesSchema).optional(),
    teams: z.array(GammaTeamSchema).optional(),
    tags: z.array(GammaTagSchema).optional(),
    markets: z.array(GammaMarketSchema).optional(),
  })
  .passthrough();

export const GammaEventsKeysetResponseSchema = z
  .object({
    events: z.array(z.unknown()).optional(),
    data: z.array(z.unknown()).optional(),
    next_cursor: z.string().nullable().optional(),
  })
  .passthrough();

export const GammaMarketsKeysetResponseSchema = z
  .object({
    markets: z.array(z.unknown()).optional(),
    data: z.array(z.unknown()).optional(),
    next_cursor: z.string().nullable().optional(),
  })
  .passthrough();

export const GammaSportMetaSchema = z
  .object({
    id: z.union([z.string(), z.number()]).transform(String),
    sport: z.string().optional(),
    name: z.string().optional(),
    tags: z.string().nullable().optional(),
    primaryTagId: z.union([z.string(), z.number()]).transform(String).nullable().optional(),
    series: z.union([z.string(), z.number()]).transform(String).nullable().optional(),
  })
  .passthrough();

export const DataPricePointSchema = z
  .object({
    timestamp: z.number().optional(),
    t: z.number().optional(),
    price: z.union([z.number(), z.string()]).transform(Number).optional(),
    p: z.union([z.number(), z.string()]).transform(Number).optional(),
    resolution_seconds: z.number().optional(),
  })
  .passthrough();

export const DataPricesHistoryResponseSchema = z
  .object({
    data: z.array(DataPricePointSchema).optional(),
    history: z.array(DataPricePointSchema).optional(),
    pagination: z
      .object({
        limit: z.number().optional(),
        has_more: z.boolean().optional(),
        next_cursor: z.string().nullable().optional(),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

// Strict R7 trade schema: ONLY keep aggregate-safe fields; drop proxy_wallet, transaction_hash, name, pseudonym.
export const SafeTradeSchema = z.object({
  side: z.string().optional(),
  token_id: z.string().optional(),
  condition_id: z.string().optional(),
  size: z.union([z.number(), z.string()]).transform(Number).optional(),
  price: z.union([z.number(), z.string()]).transform(Number).optional(),
  timestamp: z.union([z.number(), z.string()]).transform(Number).optional(),
  outcome: z.string().optional(),
});

export const DataTradesResponseSchema = z.object({
  data: z.array(SafeTradeSchema).optional(),
});

export type GammaEventRaw = z.infer<typeof GammaEventSchema>;
export type GammaMarketRaw = z.infer<typeof GammaMarketSchema>;
export type SafeTrade = z.infer<typeof SafeTradeSchema>;
