import { z } from "zod";
import type { Headline, NewsProvider, NewsQuery } from "@/shared/types";
import { getDb, type ArticleDoc, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";
import { buildGdeltQuery, buildNewsQueryKey } from "@/server/matching/keywords";
import { canonicalizeUrl, normalizeTitleKey, serializeHeadline } from "@/server/matching/headlines";

const CACHE_FRESH_MS = 30 * 60 * 1000;
const CACHE_STALE_MS = 24 * 60 * 60 * 1000;
const LOW_PRIORITY_TTL_MS = 2 * 60 * 1000;
const MAX_QUEUE_FOR_LOW = 30;

const GdeltArticleSchema = z
  .object({
    url: z.string(),
    title: z.string(),
    seendate: z.string().optional(),
    domain: z.string().optional(),
    language: z.string().optional(),
    sourcecountry: z.string().optional(),
  })
  .passthrough();

const GdeltResponseSchema = z
  .object({
    articles: z.array(GdeltArticleSchema).optional(),
  })
  .passthrough();

export function parseGdeltDate(seendate?: string): string {
  if (!seendate) return new Date().toISOString();
  // Format: YYYYMMDDTHHMMSSZ
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z?$/i.exec(seendate.trim());
  if (m) {
    return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}Z`;
  }
  const parsed = Date.parse(seendate);
  return Number.isNaN(parsed) ? new Date().toISOString() : new Date(parsed).toISOString();
}

interface QueueEntry {
  key: string;
  query: NewsQuery;
  enqueuedAt: number;
  resolvers: Array<{
    resolve: (v: { articles: Headline[]; stale: boolean }) => void;
    reject: (err: unknown) => void;
  }>;
}

export class GdeltNewsQueue {
  private highQueue: QueueEntry[] = [];
  private lowQueue: QueueEntry[] = [];
  private inFlight = new Map<string, QueueEntry>();
  private running = false;
  private lastCallAt = -Infinity;

  constructor(
    private readonly minIntervalMs: number = Number(process.env.NEWS_MIN_INTERVAL_MS ?? 5000),
    private readonly nowFn: () => number = () => Date.now(),
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly dbFn: () => DataStore = getDb,
  ) {}

  async enqueue(query: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    const db = this.dbFn();
    const key = buildNewsQueryKey(query.terms, query.timespan);

    // Cache hit (<= 30 min) never enters the queue
    const cached = await db.getNewsQueryCache(key);
    if (cached && this.nowFn() - Date.parse(cached.fetchedAt) <= CACHE_FRESH_MS) {
      const articlesMap = await db.getArticlesByUrls(cached.articleUrls);
      const articles = cached.articleUrls
        .map((u) => articlesMap.get(u))
        .filter((a): a is ArticleDoc => Boolean(a))
        .map(serializeHeadline);
      return { articles, stale: false };
    }

    // Coalesce identical in-flight queries
    const existing = this.inFlight.get(key);
    if (existing) {
      if (query.priority === "high") {
        // Promote if queued in lowQueue
        const idx = this.lowQueue.indexOf(existing);
        if (idx >= 0) {
          this.lowQueue.splice(idx, 1);
          this.highQueue.push(existing);
        }
      }
      return new Promise((resolve, reject) => {
        existing.resolvers.push({ resolve, reject });
      });
    }

    const totalQueued = this.highQueue.length + this.lowQueue.length;
    if (query.priority === "low" && totalQueued >= MAX_QUEUE_FOR_LOW) {
      return this.serveStaleOrEmpty(db, cached);
    }

    return new Promise((resolve, reject) => {
      const entry: QueueEntry = {
        key,
        query,
        enqueuedAt: this.nowFn(),
        resolvers: [{ resolve, reject }],
      };
      this.inFlight.set(key, entry);
      if (query.priority === "high") {
        this.highQueue.push(entry);
      } else {
        this.lowQueue.push(entry);
      }
      void this.drain();
    });
  }

  private async serveStaleOrEmpty(
    db: DataStore,
    cached: Awaited<ReturnType<DataStore["getNewsQueryCache"]>>,
  ): Promise<{ articles: Headline[]; stale: boolean }> {
    if (cached && this.nowFn() - Date.parse(cached.fetchedAt) <= CACHE_STALE_MS) {
      const articlesMap = await db.getArticlesByUrls(cached.articleUrls);
      const articles = cached.articleUrls
        .map((u) => articlesMap.get(u))
        .filter((a): a is ArticleDoc => Boolean(a))
        .map(serializeHeadline);
      return { articles, stale: true };
    }
    return { articles: [], stale: true };
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      while (this.highQueue.length > 0 || this.lowQueue.length > 0) {
        // Drop stale low-priority requests > 2 min old
        const now = this.nowFn();
        while (
          this.lowQueue.length > 0 &&
          now - this.lowQueue[0]!.enqueuedAt > LOW_PRIORITY_TTL_MS
        ) {
          const dropped = this.lowQueue.shift()!;
          this.inFlight.delete(dropped.key);
          for (const r of dropped.resolvers) {
            r.resolve({ articles: [], stale: true });
          }
        }

        const next = this.highQueue.shift() ?? this.lowQueue.shift();
        if (!next) break;

        // Enforce minimum interval between GDELT requests
        const elapsed = this.nowFn() - this.lastCallAt;
        if (this.lastCallAt !== -Infinity && elapsed < this.minIntervalMs) {
          await this.sleepFn(this.minIntervalMs - elapsed);
        }

        this.lastCallAt = this.nowFn();
        const result = await this.execute(next);
        this.inFlight.delete(next.key);
        for (const r of next.resolvers) r.resolve(result);
      }
    } finally {
      this.running = false;
    }
  }

  private async execute(entry: QueueEntry): Promise<{ articles: Headline[]; stale: boolean }> {
    const db = this.dbFn();
    const cached = await db.getNewsQueryCache(entry.key);
    const baseUrl = process.env.GDELT_DOC_URL ?? "https://api.gdeltproject.org/api/v2/doc/doc";
    const url = new URL(baseUrl);
    url.searchParams.set("query", buildGdeltQuery(entry.query.terms));
    url.searchParams.set("mode", "artlist");
    url.searchParams.set("format", "json");
    url.searchParams.set("timespan", entry.query.timespan === "all" ? "3m" : entry.query.timespan);
    url.searchParams.set("maxrecords", String(Math.min(250, Math.max(1, entry.query.max))));
    url.searchParams.set("sort", entry.query.timespan === "1d" ? "datedesc" : "hybridrel");

    const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS ?? 8000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(url.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent": `SwipeMarkets/0.1 (+${process.env.PUBLIC_BASE_URL ?? "http://localhost:3000"})`,
          Accept: "application/json",
        },
      });
      clearTimeout(timer);
      if (!res.ok) {
        logger.warn({ status: res.status, key: entry.key }, "GDELT non-200");
        return this.serveStaleOrEmpty(db, cached);
      }

      const raw = await res.json();
      const parsed = GdeltResponseSchema.safeParse(raw);
      if (!parsed.success) {
        return this.serveStaleOrEmpty(db, cached);
      }

      const nowIso = new Date(this.nowFn()).toISOString();
      const articleDocs: ArticleDoc[] = [];
      const headlines: Headline[] = [];

      for (const a of parsed.data.articles ?? []) {
        const canon = canonicalizeUrl(a.url);
        if (!canon) continue;
        const cleanTitle = a.title.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
        if (!cleanTitle) continue;
        const publishedAt = parseGdeltDate(a.seendate);
        const doc: ArticleDoc = {
          url: canon.url,
          title: cleanTitle.slice(0, 200),
          domain: canon.domain,
          language: a.language ?? null,
          sourceCountry: a.sourcecountry ?? null,
          publishedAt,
          fetchedAt: nowIso,
          titleKey: normalizeTitleKey(cleanTitle),
        };
        articleDocs.push(doc);
        headlines.push(serializeHeadline(doc));
      }

      if (articleDocs.length > 0) {
        await db.upsertArticles(articleDocs);
      }
      await db.setNewsQueryCache({
        queryKey: entry.key,
        fetchedAt: nowIso,
        articleUrls: articleDocs.map((a) => a.url),
        ok: true,
      });

      return { articles: headlines, stale: false };
    } catch (err) {
      clearTimeout(timer);
      logger.warn(
        { err: err instanceof Error ? err.message : String(err), key: entry.key },
        "GDELT fetch failed",
      );
      return this.serveStaleOrEmpty(db, cached);
    }
  }
}

const globalForGdelt = globalThis as unknown as { __gdeltQueue?: GdeltNewsQueue };

export function getGdeltQueue(): GdeltNewsQueue {
  if (!globalForGdelt.__gdeltQueue) {
    globalForGdelt.__gdeltQueue = new GdeltNewsQueue();
  }
  return globalForGdelt.__gdeltQueue;
}

export class GdeltProvider implements NewsProvider {
  constructor(private readonly queue: GdeltNewsQueue = getGdeltQueue()) {}

  async search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    return this.queue.enqueue(q);
  }
}
