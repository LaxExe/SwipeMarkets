import type { Category } from "@/shared/types";

export interface TeamInfo {
  name: string;
  abbreviation?: string;
  ordering?: string;
}

export interface EventDoc {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  imageUrl: string | null;
  category: Category;
  topics: { slug: string; label: string }[];
  seriesId: string | null;
  gameId: string | null;
  isSports: boolean;
  league: string | null;
  gameStartAt: string | null; // ISO
  teams: TeamInfo[] | null;
  startDate: string | null; // ISO
  endDate: string | null; // ISO
  volume24h: number;
  active: boolean;
  closed: boolean;
  firstSeenAt: string; // ISO
  lastSeenAt: string; // ISO
  missedSyncs: number;
  updatedAt: string; // ISO
}

export interface MarketDoc {
  id: string;
  eventId: string;
  slug: string;
  question: string;
  groupLabel: string | null;
  conditionId: string | null;
  tokenIds: string[];
  outcomes: string[];
  prices: number[];
  change24h: number | null;
  bestBid: number | null;
  bestAsk: number | null;
  lastTradePrice: number | null;
  volume24h: number;
  liquidity: number | null;
  resolutionStatus: string | null;
  sportsMarketType: string | null;
  active: boolean;
  closed: boolean;
  pricesUpdatedAt: string; // ISO
  updatedAt: string; // ISO
}

export interface TagDoc {
  id: string;
  slug: string;
  label: string;
  isSports: boolean;
}

export interface DeviceDoc {
  id: string;
  createdAt: string;
  lastActiveAt: string;
  onboardedAt: string | null;
}

export interface AppliedDeltas {
  topics: Record<string, number>;
  categories: Record<string, number>;
}

export interface SwipeDoc {
  id: string;
  deviceId: string;
  eventId: string;
  type: string;
  appliedDeltas: AppliedDeltas;
  sessionId: string;
  undoneAt: string | null;
  createdAt: string;
}

export interface InterestDoc {
  deviceId: string;
  key: string; // "topic:slug" | "category:Name"
  label: string;
  weight: number;
  pinned: boolean;
  hidden: boolean;
  updatedAt: string;
}

export interface ImpressionDoc {
  deviceId: string;
  eventId: string;
  sessionId: string;
  slotType: string;
  seenAt: string;
}

export interface SavedDoc {
  deviceId: string;
  eventId: string;
  createdAt: string;
}

export interface HiddenDoc {
  deviceId: string;
  targetType: "event" | "topic";
  targetId: string;
  createdAt: string;
}

export interface CustomFeedDoc {
  id: string;
  deviceId: string;
  name: string;
  include: string[];
  exclude: string[];
  position: number;
  createdAt: string;
  updatedAt: string;
}

export interface SearchTermOverrideDoc {
  deviceId: string;
  eventId: string;
  terms: string[];
  updatedAt: string;
}

export interface ArticleDoc {
  url: string;
  title: string;
  domain: string;
  language: string | null;
  sourceCountry: string | null;
  publishedAt: string;
  fetchedAt: string;
  titleKey: string;
}

export interface ArticleLinkDoc {
  articleUrl: string;
  eventId: string;
  score: number;
  matched: string[];
}

export interface StoryDoc {
  id: string;
  category: Category;
  leadUrl: string;
  articleUrls: string[];
  eventIds: string[];
  activity24h: number;
  publishedAt: string;
  builtAt: string;
}

export interface NewsQueryCacheDoc {
  queryKey: string;
  fetchedAt: string;
  articleUrls: string[];
  ok: boolean;
}

export interface ProviderCacheDoc {
  key: string;
  body: string;
  status: number;
  fetchedAt: string; // ISO
}

export interface HotEventDoc {
  eventId: string;
  requestedAt: string; // ISO
}

export interface JobLockDoc {
  name: string;
  leaseUntil: string; // ISO
  owner: string;
}

export interface SyncRunDoc {
  id: string;
  job: string;
  startedAt: string; // ISO
  ms: number;
  ok: boolean;
  detail: Record<string, unknown>;
}
