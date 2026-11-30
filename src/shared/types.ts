export type Category =
  | "Politics"
  | "Sports"
  | "Crypto"
  | "Economy"
  | "Tech"
  | "Culture"
  | "World"
  | "Other";

export const CATEGORIES: readonly Category[] = [
  "Politics",
  "Sports",
  "Crypto",
  "Economy",
  "Tech",
  "Culture",
  "World",
  "Other",
] as const;

export interface OutcomeView {
  label: string;
  price: number; // 0..1
  change24h: number | null; // -1..1 (fraction, not points)
  tokenId: string | null;
  marketId: string;
}

export interface CardView {
  eventId: string;
  slug: string;
  question: string;
  category: Category;
  topics: { slug: string; label: string }[];
  outcomes: OutcomeView[];
  outcomeCount: number;
  sparkline: { t: number; p: number }[];
  volume24h: number;
  endDate: string | null;
  imageUrl: string | null;
  isSports: boolean;
  pricesAsOf: string;
  saved: boolean;
  reason: FeedReason;
  matchedTerm?: string;
  sample: boolean;
}

export type FeedReason =
  | { kind: "interest"; topic: string; strength: "strong" | "medium" | "light" }
  | { kind: "explore" }
  | { kind: "new" }
  | { kind: "custom"; term: string }
  | { kind: "popular" };

export interface FeedPage {
  cards: CardView[];
  nextCursor: string | null;
  sessionId: string;
  stale: boolean;
  updatedAt: string;
}

export interface EventDetail extends CardView {
  description: string | null;
  allOutcomes: OutcomeView[];
  similar: Pick<CardView, "eventId" | "slug" | "question" | "category" | "outcomes">[];
}

export interface PricePoint {
  t: number; // epoch ms
  p: number; // 0..1
}

export interface PriceHistory {
  range: "1d" | "1w" | "1m" | "max";
  series: { label: string; tokenId: string; points: PricePoint[] }[];
  stale: boolean;
}

export interface ActivitySummary {
  trades24h: number;
  volume24hUsd: number;
  largestTradeUsd: number | null;
  asOf: string;
}

export interface Headline {
  url: string; // https only
  title: string;
  domain: string;
  publishedAt: string; // ISO
}

export interface NewsStoryView {
  id: string;
  category: Category;
  lead: Headline;
  moreSources: number;
  markets: Pick<CardView, "eventId" | "slug" | "question" | "outcomes">[];
  activity24h: number;
}

export type SignalType =
  | "add_interest"
  | "save"
  | "swipe_right"
  | "open_article"
  | "dwell"
  | "swipe_left"
  | "unsave";

export interface SignalRequest {
  eventId: string;
  type: SignalType;
  sessionId: string;
  topics?: string[];
}

export interface SignalResponse {
  swipeId: string;
  applied: { topics: Record<string, number>; categories: Record<string, number> };
  prompt?: { kind: "show_less"; topic: string };
}

export interface InterestView {
  key: string; // "topic:slug" | "category:Name"
  label: string;
  weight: number;
  pinned: boolean;
  hidden: boolean;
}

export interface CustomFeedView {
  id: string;
  name: string;
  include: string[];
  exclude: string[];
}

export interface NewsProvider {
  search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }>;
}

export interface NewsQuery {
  terms: string[];
  timespan: "1d" | "7d" | "all";
  max: number;
  priority: "high" | "low";
}

export interface ApiError {
  error: { code: string; message: string };
}

export interface HealthResponse {
  ok: boolean;
  dataMode: "live" | "fixtures";
  dbBackend: "firestore" | "local";
  counts: {
    events: number;
    openEvents: number;
    markets: number;
    tags: number;
  };
  lastSyncs: Record<
    string,
    { startedAt: string; ms: number; ok: boolean; detail: Record<string, unknown> } | null
  >;
  providers: Record<string, { circuitOpen: boolean; failures: number }>;
  now: string;
}
