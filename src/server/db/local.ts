import fs from "node:fs";
import path from "node:path";
import type { DataStore } from "./store";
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
  JobLockDoc,
  MarketDoc,
  NewsQueryCacheDoc,
  ProviderCacheDoc,
  SavedDoc,
  SearchTermOverrideDoc,
  StoryDoc,
  SwipeDoc,
  SyncRunDoc,
  TagDoc,
} from "./models";

interface LocalDbSnapshot {
  events: Record<string, EventDoc>;
  markets: Record<string, MarketDoc>;
  tags: Record<string, TagDoc>;
  devices: Record<string, DeviceDoc>;
  saved: Record<string, SavedDoc>;
  hidden: Record<string, HiddenDoc>;
  customFeeds: Record<string, CustomFeedDoc>;
  interests: Record<string, InterestDoc>;
  swipes: Record<string, SwipeDoc>;
  impressions: Record<string, ImpressionDoc>;
  searchTermOverrides: Record<string, SearchTermOverrideDoc>;
  articles: Record<string, ArticleDoc>;
  articleLinks: Record<string, ArticleLinkDoc>;
  stories: Record<string, StoryDoc>;
  newsQueryCache: Record<string, NewsQueryCacheDoc>;
  providerCache: Record<string, ProviderCacheDoc>;
  hotEvents: Record<string, HotEventDoc>;
  jobLocks: Record<string, JobLockDoc>;
  syncRuns: SyncRunDoc[];
}

function emptySnapshot(): LocalDbSnapshot {
  return {
    events: {},
    markets: {},
    tags: {},
    devices: {},
    saved: {},
    hidden: {},
    customFeeds: {},
    interests: {},
    swipes: {},
    impressions: {},
    searchTermOverrides: {},
    articles: {},
    articleLinks: {},
    stories: {},
    newsQueryCache: {},
    providerCache: {},
    hotEvents: {},
    jobLocks: {},
    syncRuns: [],
  };
}

export class LocalDataStore implements DataStore {
  readonly backend = "local" as const;
  private data: LocalDbSnapshot;
  private readonly filePath: string | null;

  constructor(filePath?: string | null) {
    const defaultPath = process.env.VERCEL
      ? "/tmp/swipe-markets-local-db.json"
      : ".data/local-db.json";
    this.filePath = filePath === undefined ? (process.env.LOCAL_DB_PATH ?? defaultPath) : filePath;
    this.data = this.load();
  }

  private load(): LocalDbSnapshot {
    if (!this.filePath) return emptySnapshot();
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, "utf8");
        const parsed = JSON.parse(raw) as Partial<LocalDbSnapshot>;
        return {
          ...emptySnapshot(),
          ...parsed,
        };
      }
    } catch {
      // Ignore corrupt local dev file and start fresh
    }
    return emptySnapshot();
  }

  private persist(): void {
    if (!this.filePath) return;
    try {
      const dir = path.dirname(this.filePath);
      fs.mkdirSync(dir, { recursive: true });
      const tmp = `${this.filePath}.tmp.${process.pid}`;
      fs.writeFileSync(tmp, JSON.stringify(this.data), "utf8");
      fs.renameSync(tmp, this.filePath);
    } catch {
      // Ignore read-only filesystem errors in serverless runtimes; state remains in memory
    }
  }

  async upsertEvents(events: EventDoc[]): Promise<void> {
    for (const ev of events) {
      const existing = this.data.events[ev.id];
      this.data.events[ev.id] = existing
        ? { ...ev, firstSeenAt: existing.firstSeenAt }
        : ev;
    }
    this.persist();
  }

  async upsertMarkets(markets: MarketDoc[]): Promise<void> {
    for (const m of markets) {
      this.data.markets[m.id] = m;
    }
    this.persist();
  }

  async listOpenEvents(opts?: {
    limit?: number;
    category?: string;
    excludeEventIds?: Set<string>;
  }): Promise<EventDoc[]> {
    const now = Date.now();
    let list = Object.values(this.data.events).filter((e) => {
      if (!e.active || e.closed) return false;
      if (e.endDate && Date.parse(e.endDate) <= now) return false;
      if (opts?.category && e.category !== opts.category) return false;
      if (opts?.excludeEventIds?.has(e.id)) return false;
      return true;
    });
    list.sort((a, b) => b.volume24h - a.volume24h || a.id.localeCompare(b.id));
    if (opts?.limit) list = list.slice(0, opts.limit);
    return list;
  }

  async listAllEvents(): Promise<EventDoc[]> {
    return Object.values(this.data.events);
  }

  async getEventById(id: string): Promise<EventDoc | null> {
    return this.data.events[id] ?? null;
  }

  async getEventBySlug(slug: string): Promise<EventDoc | null> {
    return Object.values(this.data.events).find((e) => e.slug === slug) ?? null;
  }

  async getEventsByIds(ids: string[]): Promise<EventDoc[]> {
    const out: EventDoc[] = [];
    for (const id of ids) {
      const ev = this.data.events[id];
      if (ev) out.push(ev);
    }
    return out;
  }

  async getMarketsByEventId(eventId: string): Promise<MarketDoc[]> {
    return Object.values(this.data.markets)
      .filter((m) => m.eventId === eventId)
      .sort((a, b) => b.volume24h - a.volume24h);
  }

  async getMarketsByEventIds(eventIds: string[]): Promise<Map<string, MarketDoc[]>> {
    const idSet = new Set(eventIds);
    const map = new Map<string, MarketDoc[]>();
    for (const id of eventIds) map.set(id, []);
    for (const m of Object.values(this.data.markets)) {
      if (idSet.has(m.eventId)) {
        map.get(m.eventId)!.push(m);
      }
    }
    for (const list of map.values()) {
      list.sort((a, b) => b.volume24h - a.volume24h);
    }
    return map;
  }

  async updateMarketPrices(
    updates: Array<{
      id: string;
      prices: number[];
      change24h: number | null;
      bestBid: number | null;
      bestAsk: number | null;
      lastTradePrice: number | null;
      pricesUpdatedAt: string;
    }>,
  ): Promise<void> {
    for (const u of updates) {
      const m = this.data.markets[u.id];
      if (!m) continue;
      m.prices = u.prices;
      m.change24h = u.change24h;
      m.bestBid = u.bestBid;
      m.bestAsk = u.bestAsk;
      m.lastTradePrice = u.lastTradePrice;
      m.pricesUpdatedAt = u.pricesUpdatedAt;
      m.updatedAt = u.pricesUpdatedAt;
    }
    this.persist();
  }

  async markMissedSyncs(seenEventIds: Set<string>, nowIso: string): Promise<number> {
    let deactivated = 0;
    for (const ev of Object.values(this.data.events)) {
      if (!ev.active) continue;
      if (seenEventIds.has(ev.id)) {
        ev.missedSyncs = 0;
        ev.lastSeenAt = nowIso;
      } else {
        ev.missedSyncs += 1;
        if (ev.missedSyncs >= 2) {
          ev.active = false;
          deactivated += 1;
        }
      }
      ev.updatedAt = nowIso;
    }
    this.persist();
    return deactivated;
  }

  async upsertTags(tags: TagDoc[]): Promise<void> {
    for (const t of tags) {
      this.data.tags[t.id] = t;
    }
    this.persist();
  }

  async listTags(): Promise<TagDoc[]> {
    return Object.values(this.data.tags);
  }

  async getSportsTagSlugs(): Promise<Set<string>> {
    const out = new Set<string>();
    for (const t of Object.values(this.data.tags)) {
      if (t.isSports) out.add(t.slug.toLowerCase());
    }
    return out;
  }

  async getOrCreateDevice(deviceId: string): Promise<DeviceDoc> {
    const existing = this.data.devices[deviceId];
    const nowIso = new Date().toISOString();
    if (existing) {
      existing.lastActiveAt = nowIso;
      return existing;
    }
    const created: DeviceDoc = {
      id: deviceId,
      createdAt: nowIso,
      lastActiveAt: nowIso,
      onboardedAt: null,
    };
    this.data.devices[deviceId] = created;
    this.persist();
    return created;
  }

  async markDeviceOnboarded(deviceId: string, nowIso: string): Promise<void> {
    const dev = await this.getOrCreateDevice(deviceId);
    dev.onboardedAt = nowIso;
    dev.lastActiveAt = nowIso;
    this.persist();
  }

  async getSavedEventIds(deviceId: string): Promise<Set<string>> {
    const out = new Set<string>();
    for (const s of Object.values(this.data.saved)) {
      if (s.deviceId === deviceId) out.add(s.eventId);
    }
    return out;
  }

  async saveEvent(deviceId: string, eventId: string, nowIso: string): Promise<void> {
    this.data.saved[`${deviceId}:${eventId}`] = { deviceId, eventId, createdAt: nowIso };
    this.persist();
  }

  async unsaveEvent(deviceId: string, eventId: string): Promise<void> {
    delete this.data.saved[`${deviceId}:${eventId}`];
    this.persist();
  }

  async getHiddenEventIds(deviceId: string): Promise<Set<string>> {
    const out = new Set<string>();
    for (const h of Object.values(this.data.hidden)) {
      if (h.deviceId === deviceId && h.targetType === "event") out.add(h.targetId);
    }
    return out;
  }

  async getHiddenTopicSlugs(deviceId: string): Promise<Set<string>> {
    const out = new Set<string>();
    for (const h of Object.values(this.data.hidden)) {
      if (h.deviceId === deviceId && h.targetType === "topic") out.add(h.targetId);
    }
    return out;
  }

  async listHidden(deviceId: string): Promise<HiddenDoc[]> {
    return Object.values(this.data.hidden).filter((h) => h.deviceId === deviceId);
  }

  async addHidden(doc: HiddenDoc): Promise<void> {
    this.data.hidden[`${doc.deviceId}:${doc.targetType}:${doc.targetId}`] = doc;
    this.persist();
  }

  async removeHidden(
    deviceId: string,
    targetType: "event" | "topic",
    targetId: string,
  ): Promise<void> {
    delete this.data.hidden[`${deviceId}:${targetType}:${targetId}`];
    this.persist();
  }

  async listInterests(deviceId: string): Promise<InterestDoc[]> {
    return Object.values(this.data.interests).filter((i) => i.deviceId === deviceId);
  }

  async upsertInterests(docs: InterestDoc[]): Promise<void> {
    for (const doc of docs) {
      this.data.interests[`${doc.deviceId}:${doc.key}`] = doc;
    }
    this.persist();
  }

  async deleteInterest(deviceId: string, key: string): Promise<void> {
    delete this.data.interests[`${deviceId}:${key}`];
    this.persist();
  }

  async createSwipe(swipe: SwipeDoc): Promise<void> {
    this.data.swipes[`${swipe.deviceId}:${swipe.id}`] = swipe;
    this.persist();
  }

  async getSwipe(deviceId: string, swipeId: string): Promise<SwipeDoc | null> {
    return this.data.swipes[`${deviceId}:${swipeId}`] ?? null;
  }

  async markSwipeUndone(deviceId: string, swipeId: string, nowIso: string): Promise<void> {
    const s = this.data.swipes[`${deviceId}:${swipeId}`];
    if (s) {
      s.undoneAt = nowIso;
      this.persist();
    }
  }

  async listSessionSwipes(deviceId: string, sessionId: string): Promise<SwipeDoc[]> {
    return Object.values(this.data.swipes).filter(
      (s) => s.deviceId === deviceId && s.sessionId === sessionId && !s.undoneAt,
    );
  }

  async recordImpressions(impressions: ImpressionDoc[]): Promise<void> {
    for (const imp of impressions) {
      this.data.impressions[`${imp.deviceId}:${imp.eventId}:${imp.sessionId}`] = imp;
    }
    this.persist();
  }

  async listRecentImpressions(deviceId: string, sinceIso: string): Promise<ImpressionDoc[]> {
    const cutoff = Date.parse(sinceIso);
    return Object.values(this.data.impressions).filter(
      (i) => i.deviceId === deviceId && Date.parse(i.seenAt) >= cutoff,
    );
  }

  async resetRecommendations(deviceId: string): Promise<void> {
    for (const [k, v] of Object.entries(this.data.interests)) {
      if (v.deviceId === deviceId) delete this.data.interests[k];
    }
    for (const [k, v] of Object.entries(this.data.hidden)) {
      if (v.deviceId === deviceId) delete this.data.hidden[k];
    }
    for (const [k, v] of Object.entries(this.data.impressions)) {
      if (v.deviceId === deviceId) delete this.data.impressions[k];
    }
    for (const [k, v] of Object.entries(this.data.swipes)) {
      if (v.deviceId === deviceId) delete this.data.swipes[k];
    }
    this.persist();
  }

  async deleteAllDeviceData(deviceId: string): Promise<void> {
    await this.resetRecommendations(deviceId);
    for (const [k, v] of Object.entries(this.data.saved)) {
      if (v.deviceId === deviceId) delete this.data.saved[k];
    }
    for (const [k, v] of Object.entries(this.data.customFeeds)) {
      if (v.deviceId === deviceId) delete this.data.customFeeds[k];
    }
    for (const [k, v] of Object.entries(this.data.searchTermOverrides)) {
      if (v.deviceId === deviceId) delete this.data.searchTermOverrides[k];
    }
    delete this.data.devices[deviceId];
    this.persist();
  }

  async listCustomFeeds(deviceId: string): Promise<CustomFeedDoc[]> {
    return Object.values(this.data.customFeeds)
      .filter((f) => f.deviceId === deviceId)
      .sort((a, b) => a.position - b.position || a.createdAt.localeCompare(b.createdAt));
  }

  async getCustomFeed(deviceId: string, feedId: string): Promise<CustomFeedDoc | null> {
    const f = this.data.customFeeds[`${deviceId}:${feedId}`];
    return f ?? null;
  }

  async upsertCustomFeed(feed: CustomFeedDoc): Promise<void> {
    this.data.customFeeds[`${feed.deviceId}:${feed.id}`] = feed;
    this.persist();
  }

  async deleteCustomFeed(deviceId: string, feedId: string): Promise<void> {
    delete this.data.customFeeds[`${deviceId}:${feedId}`];
    this.persist();
  }

  async getSearchTermOverride(
    deviceId: string,
    eventId: string,
  ): Promise<SearchTermOverrideDoc | null> {
    return this.data.searchTermOverrides[`${deviceId}:${eventId}`] ?? null;
  }

  async setSearchTermOverride(doc: SearchTermOverrideDoc): Promise<void> {
    this.data.searchTermOverrides[`${doc.deviceId}:${doc.eventId}`] = doc;
    this.persist();
  }

  async upsertArticles(articles: ArticleDoc[]): Promise<void> {
    for (const a of articles) {
      this.data.articles[a.url] = a;
    }
    this.persist();
  }

  async getArticlesByUrls(urls: string[]): Promise<Map<string, ArticleDoc>> {
    const map = new Map<string, ArticleDoc>();
    for (const u of urls) {
      const a = this.data.articles[u];
      if (a) map.set(u, a);
    }
    return map;
  }

  async replaceArticleLinksForEvent(eventId: string, links: ArticleLinkDoc[]): Promise<void> {
    for (const [k, v] of Object.entries(this.data.articleLinks)) {
      if (v.eventId === eventId) delete this.data.articleLinks[k];
    }
    for (const link of links) {
      this.data.articleLinks[`${link.eventId}:${link.articleUrl}`] = link;
    }
    this.persist();
  }

  async getArticleLinksForEvent(eventId: string): Promise<ArticleLinkDoc[]> {
    return Object.values(this.data.articleLinks)
      .filter((l) => l.eventId === eventId)
      .sort((a, b) => b.score - a.score);
  }

  async getNewsQueryCache(queryKey: string): Promise<NewsQueryCacheDoc | null> {
    return this.data.newsQueryCache[queryKey] ?? null;
  }

  async setNewsQueryCache(doc: NewsQueryCacheDoc): Promise<void> {
    this.data.newsQueryCache[doc.queryKey] = doc;
    this.persist();
  }

  async replaceStoriesForCategory(category: string, stories: StoryDoc[]): Promise<void> {
    for (const [k, v] of Object.entries(this.data.stories)) {
      if (v.category === category) delete this.data.stories[k];
    }
    for (const s of stories) {
      this.data.stories[s.id] = s;
    }
    this.persist();
  }

  async listStories(opts?: {
    category?: string;
    sort?: "latest" | "active";
    limit?: number;
  }): Promise<StoryDoc[]> {
    let list = Object.values(this.data.stories);
    if (opts?.category && opts.category !== "All") {
      list = list.filter((s) => s.category === opts.category);
    }
    if (opts?.sort === "active") {
      list.sort((a, b) => b.activity24h - a.activity24h || b.publishedAt.localeCompare(a.publishedAt));
    } else {
      list.sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    }
    if (opts?.limit) list = list.slice(0, opts.limit);
    return list;
  }

  async getProviderCache(key: string): Promise<ProviderCacheDoc | null> {
    return this.data.providerCache[key] ?? null;
  }

  async setProviderCache(doc: ProviderCacheDoc): Promise<void> {
    this.data.providerCache[doc.key] = doc;
    this.persist();
  }

  async pruneProviderCache(olderThanIso: string): Promise<number> {
    const cutoff = Date.parse(olderThanIso);
    let deleted = 0;
    for (const [k, v] of Object.entries(this.data.providerCache)) {
      if (Date.parse(v.fetchedAt) < cutoff) {
        delete this.data.providerCache[k];
        deleted += 1;
      }
    }
    if (deleted > 0) this.persist();
    return deleted;
  }

  async touchHotEvents(eventIds: string[], nowIso: string): Promise<void> {
    for (const id of eventIds) {
      this.data.hotEvents[id] = { eventId: id, requestedAt: nowIso };
    }
    this.persist();
  }

  async listHotEvents(sinceIso: string): Promise<HotEventDoc[]> {
    const cutoff = Date.parse(sinceIso);
    return Object.values(this.data.hotEvents).filter((h) => Date.parse(h.requestedAt) >= cutoff);
  }

  async acquireJobLock(
    name: string,
    owner: string,
    leaseMs: number,
    now = new Date(),
  ): Promise<boolean> {
    const existing = this.data.jobLocks[name];
    if (existing && Date.parse(existing.leaseUntil) > now.getTime() && existing.owner !== owner) {
      return false;
    }
    this.data.jobLocks[name] = {
      name,
      owner,
      leaseUntil: new Date(now.getTime() + leaseMs).toISOString(),
    };
    this.persist();
    return true;
  }

  async releaseJobLock(name: string, owner: string): Promise<void> {
    const existing = this.data.jobLocks[name];
    if (existing && existing.owner === owner) {
      delete this.data.jobLocks[name];
      this.persist();
    }
  }

  async recordSyncRun(run: SyncRunDoc): Promise<void> {
    this.data.syncRuns.push(run);
    if (this.data.syncRuns.length > 200) {
      this.data.syncRuns = this.data.syncRuns.slice(-200);
    }
    this.persist();
  }

  async getLatestSyncRuns(): Promise<Record<string, SyncRunDoc | null>> {
    const latest: Record<string, SyncRunDoc | null> = {};
    for (const run of this.data.syncRuns) {
      const prev = latest[run.job];
      if (!prev || Date.parse(run.startedAt) > Date.parse(prev.startedAt)) {
        latest[run.job] = run;
      }
    }
    return latest;
  }

  async getCounts(): Promise<{
    events: number;
    openEvents: number;
    markets: number;
    tags: number;
  }> {
    const events = Object.values(this.data.events);
    const now = Date.now();
    const openEvents = events.filter(
      (e) => e.active && !e.closed && (!e.endDate || Date.parse(e.endDate) > now),
    ).length;
    return {
      events: events.length,
      openEvents,
      markets: Object.keys(this.data.markets).length,
      tags: Object.keys(this.data.tags).length,
    };
  }
}
