import type { Headline, NewsProvider, NewsQuery } from "@/shared/types";
import { getDb, type ArticleDoc, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";
import { buildNewsQueryKey } from "@/server/matching/keywords";
import { canonicalizeUrl, normalizeTitleKey, serializeHeadline } from "@/server/matching/headlines";

const CACHE_FRESH_MS = 20 * 60 * 1000;
const CACHE_STALE_MS = 24 * 60 * 60 * 1000;

/**
 * Volatile in-memory map of articleUrl -> remote editorial thumbnail URL.
 * Never persisted to disk or database.
 */
const transientImageMap = new Map<string, string>();

export function getTransientArticleImage(url: string): string | null {
  return transientImageMap.get(url) ?? null;
}

function setTransientArticleImage(url: string, imgUrl: string): void {
  transientImageMap.set(url, imgUrl);
  if (transientImageMap.size > 600) {
    const first = transientImageMap.keys().next().value;
    if (first) transientImageMap.delete(first);
  }
}

function decodeXml(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m?.[1] ? decodeXml(m[1]) : "";
}

function extractDirectPublisherUrl(bingLink: string): string {
  try {
    const parsed = new URL(bingLink);
    const target = parsed.searchParams.get("url");
    if (target) return target;
  } catch {
    // fall through
  }
  return bingLink;
}

export function parseBingNewsRss(xml: string, max: number): Headline[] {
  const items: Headline[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null && items.length < max) {
    const block = match[1]!;
    const rawTitle = extractTag(block, "title");
    const rawLink = extractTag(block, "link");
    const rawPubDate = extractTag(block, "pubDate");
    const rawImage = extractTag(block, "News:Image");

    if (!rawTitle || !rawLink) continue;

    const directUrl = extractDirectPublisherUrl(rawLink);
    const canon = canonicalizeUrl(directUrl);
    if (!canon) continue;

    const pubMs = Date.parse(rawPubDate);
    const publishedAt = Number.isNaN(pubMs)
      ? new Date().toISOString()
      : new Date(pubMs).toISOString();

    if (rawImage) {
      const httpsImg = rawImage.replace(/^http:\/\//i, "https://");
      const canonImg = canonicalizeUrl(httpsImg);
      if (canonImg) {
        setTransientArticleImage(canon.url, canonImg.url);
      }
    }

    items.push(
      serializeHeadline({
        url: canon.url,
        title: rawTitle.slice(0, 200),
        domain: canon.domain,
        publishedAt,
      }),
    );
  }

  return items;
}

export class BingNewsRssProvider implements NewsProvider {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly dbFn: () => DataStore = getDb,
  ) {}

  async search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    const db = this.dbFn();
    const key = `bingrss::${buildNewsQueryKey(q.terms, q.timespan)}`;
    const cached = await db.getNewsQueryCache(key);

    if (cached && Date.now() - Date.parse(cached.fetchedAt) <= CACHE_FRESH_MS) {
      const articlesMap = await db.getArticlesByUrls(cached.articleUrls);
      const articles = cached.articleUrls
        .map((u) => articlesMap.get(u))
        .filter((a): a is ArticleDoc => Boolean(a))
        .map(serializeHeadline);
      // Only return cached if we still have transient images or articles are empty
      if (articles.length === 0 || articles.some((a) => transientImageMap.has(a.url))) {
        return { articles, stale: false };
      }
    }

    const terms = q.terms
      .map((t) => t.replace(/["()]/g, "").trim())
      .filter(Boolean)
      .slice(0, 3);
    if (terms.length === 0) return { articles: [], stale: false };

    const queryStr = terms.join(" ");
    const url = new URL("https://www.bing.com/news/search");
    url.searchParams.set("q", queryStr);
    url.searchParams.set("format", "rss");
    if (q.timespan === "1d") {
      url.searchParams.set("qft", "interval=\"7\"");
    } else if (q.timespan === "7d") {
      url.searchParams.set("qft", "interval=\"8\"");
    }

    const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS ?? 7000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(url.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
          Accept: "application/rss+xml, application/xml, text/xml",
        },
      });
      clearTimeout(timer);

      if (!res.ok) {
        logger.warn({ status: res.status, key }, "Bing News RSS non-200");
        return this.serveStale(db, cached);
      }

      const xml = await res.text();
      const parsed = parseBingNewsRss(xml, Math.min(40, Math.max(5, q.max)));
      const nowIso = new Date().toISOString();

      const docs: ArticleDoc[] = parsed.map((h) => ({
        url: h.url,
        title: h.title,
        domain: h.domain,
        language: "English",
        sourceCountry: "US",
        publishedAt: h.publishedAt,
        fetchedAt: nowIso,
        titleKey: normalizeTitleKey(h.title),
      }));

      if (docs.length > 0) {
        await db.upsertArticles(docs);
      }
      await db.setNewsQueryCache({
        queryKey: key,
        fetchedAt: nowIso,
        articleUrls: docs.map((d) => d.url),
        ok: true,
      });

      return { articles: parsed, stale: false };
    } catch (err) {
      clearTimeout(timer);
      logger.warn(
        { err: err instanceof Error ? err.message : String(err), key },
        "Bing News RSS fetch failed",
      );
      return this.serveStale(db, cached);
    }
  }

  private async serveStale(
    db: DataStore,
    cached: Awaited<ReturnType<DataStore["getNewsQueryCache"]>>,
  ): Promise<{ articles: Headline[]; stale: boolean }> {
    if (cached && Date.now() - Date.parse(cached.fetchedAt) <= CACHE_STALE_MS) {
      const articlesMap = await db.getArticlesByUrls(cached.articleUrls);
      const articles = cached.articleUrls
        .map((u) => articlesMap.get(u))
        .filter((a): a is ArticleDoc => Boolean(a))
        .map(serializeHeadline);
      return { articles, stale: true };
    }
    return { articles: [], stale: true };
  }
}
