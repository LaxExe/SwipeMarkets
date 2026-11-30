import type {
  ArticleDoc,
  ArticleLinkDoc,
  CustomFeedDoc,
  DeviceDoc,
  EventDoc,
  HiddenDoc,
  HotEventDoc,
  ImpressionDoc,
  InterestDoc,
  MarketDoc,
  NewsQueryCacheDoc,
  ProviderCacheDoc,
  SearchTermOverrideDoc,
  StoryDoc,
  SwipeDoc,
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

  // Device state (Ranking, Saved, Hidden, Impressions, Swipes)
  getOrCreateDevice(deviceId: string): Promise<DeviceDoc>;
  markDeviceOnboarded(deviceId: string, nowIso: string): Promise<void>;
  getSavedEventIds(deviceId: string): Promise<Set<string>>;
  saveEvent(deviceId: string, eventId: string, nowIso: string): Promise<void>;
  unsaveEvent(deviceId: string, eventId: string): Promise<void>;
  getHiddenEventIds(deviceId: string): Promise<Set<string>>;
  getHiddenTopicSlugs(deviceId: string): Promise<Set<string>>;
  listHidden(deviceId: string): Promise<HiddenDoc[]>;
  addHidden(doc: HiddenDoc): Promise<void>;
  removeHidden(deviceId: string, targetType: "event" | "topic", targetId: string): Promise<void>;

  // Interests & Swipes & Impressions
  listInterests(deviceId: string): Promise<InterestDoc[]>;
  upsertInterests(docs: InterestDoc[]): Promise<void>;
  deleteInterest(deviceId: string, key: string): Promise<void>;
  createSwipe(swipe: SwipeDoc): Promise<void>;
  getSwipe(deviceId: string, swipeId: string): Promise<SwipeDoc | null>;
  markSwipeUndone(deviceId: string, swipeId: string, nowIso: string): Promise<void>;
  listSessionSwipes(deviceId: string, sessionId: string): Promise<SwipeDoc[]>;
  recordImpressions(impressions: ImpressionDoc[]): Promise<void>;
  listRecentImpressions(deviceId: string, sinceIso: string): Promise<ImpressionDoc[]>;
  resetRecommendations(deviceId: string): Promise<void>;
  deleteAllDeviceData(deviceId: string): Promise<void>;

  // Custom Feeds
  listCustomFeeds(deviceId: string): Promise<CustomFeedDoc[]>;
  getCustomFeed(deviceId: string, feedId: string): Promise<CustomFeedDoc | null>;
  upsertCustomFeed(feed: CustomFeedDoc): Promise<void>;
  deleteCustomFeed(deviceId: string, feedId: string): Promise<void>;

  // News & Headlines
  getSearchTermOverride(deviceId: string, eventId: string): Promise<SearchTermOverrideDoc | null>;
  setSearchTermOverride(doc: SearchTermOverrideDoc): Promise<void>;
  upsertArticles(articles: ArticleDoc[]): Promise<void>;
  getArticlesByUrls(urls: string[]): Promise<Map<string, ArticleDoc>>;
  replaceArticleLinksForEvent(eventId: string, links: ArticleLinkDoc[]): Promise<void>;
  getArticleLinksForEvent(eventId: string): Promise<ArticleLinkDoc[]>;
  getNewsQueryCache(queryKey: string): Promise<NewsQueryCacheDoc | null>;
  setNewsQueryCache(doc: NewsQueryCacheDoc): Promise<void>;
  replaceStoriesForCategory(category: string, stories: StoryDoc[]): Promise<void>;
  listStories(opts?: { category?: string; sort?: "latest" | "active"; limit?: number }): Promise<StoryDoc[]>;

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
