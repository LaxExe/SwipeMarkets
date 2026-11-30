import type {
  EventDoc,
  HotEventDoc,
  MarketDoc,
  ProviderCacheDoc,
  SyncRunDoc,
  TagDoc,
} from "./models";

export interface EventWithMarkets {
  event: EventDoc;
  markets: MarketDoc[];
}

export interface DataStore {
  readonly backend: "firestore" | "local";

  // Events & Markets
  upsertEvents(events: EventDoc[]): Promise<void>;
  upsertMarkets(markets: MarketDoc[]): Promise<void>;
  listOpenEvents(opts?: {
    limit?: number;
    category?: string;
    excludeEventIds?: Set<string>;
  }): Promise<EventDoc[]>;
  listAllEvents(): Promise<EventDoc[]>;
  getEventById(id: string): Promise<EventDoc | null>;
  getEventBySlug(slug: string): Promise<EventDoc | null>;
  getEventsByIds(ids: string[]): Promise<EventDoc[]>;
  getMarketsByEventId(eventId: string): Promise<MarketDoc[]>;
  getMarketsByEventIds(eventIds: string[]): Promise<Map<string, MarketDoc[]>>;
  updateMarketPrices(
    updates: Array<{
      id: string;
      prices: number[];
      change24h: number | null;
      bestBid: number | null;
      bestAsk: number | null;
      lastTradePrice: number | null;
      pricesUpdatedAt: string;
    }>,
  ): Promise<void>;
  markMissedSyncs(seenEventIds: Set<string>, nowIso: string): Promise<number>;

  // Tags
  upsertTags(tags: TagDoc[]): Promise<void>;
  listTags(): Promise<TagDoc[]>;
  getSportsTagSlugs(): Promise<Set<string>>;

  // Device state (Phase 0/1 minimal reads for feed building)
  getSavedEventIds(deviceId: string): Promise<Set<string>>;
  getHiddenEventIds(deviceId: string): Promise<Set<string>>;
  getHiddenTopicSlugs(deviceId: string): Promise<Set<string>>;

  // Provider Cache
  getProviderCache(key: string): Promise<ProviderCacheDoc | null>;
  setProviderCache(doc: ProviderCacheDoc): Promise<void>;
  pruneProviderCache(olderThanIso: string): Promise<number>;

  // Hot Events
  touchHotEvents(eventIds: string[], nowIso: string): Promise<void>;
  listHotEvents(sinceIso: string): Promise<HotEventDoc[]>;

  // Job Locks & Sync Runs
  acquireJobLock(name: string, owner: string, leaseMs: number, now?: Date): Promise<boolean>;
  releaseJobLock(name: string, owner: string): Promise<void>;
  recordSyncRun(run: SyncRunDoc): Promise<void>;
  getLatestSyncRuns(): Promise<Record<string, SyncRunDoc | null>>;

  // Stats
  getCounts(): Promise<{
    events: number;
    openEvents: number;
    markets: number;
    tags: number;
  }>;
}
