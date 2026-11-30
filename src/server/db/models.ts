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
