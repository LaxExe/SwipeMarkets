import type { Headline, NewsProvider, NewsQuery } from "@/shared/types";
import { getDb, type ArticleDoc, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";
import { buildNewsQueryKey } from "@/server/matching/keywords";
import { canonicalizeUrl, normalizeTitleKey, serializeHeadline } from "@/server/matching/headlines";

const CACHE_FRESH_MS = 30 * 60 * 1000;
const CACHE_STALE_MS = 24 * 60 * 60 * 1000;

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m?.[1] ? decodeXmlEntities(m[1]) : "";
}

function extractSourceUrl(block: string): string {
  const m = /<source[^>]*\surl=["']([^"']+)["'][^>]*>/i.exec(block);
  return m?.[1] ?? "";
}

export function parseGoogleNewsRss(xml: string, max: number): Headline[] {
  const items: Headline[] = [];
  const itemRe = /<item>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;

  while ((match = itemRe.exec(xml)) !== null && items.length < max) {
    const block = match[1]!;
    const rawTitle = extractTag(block, "title");
    const rawLink = extractTag(block, "link");
    const rawPubDate = extractTag(block, "pubDate");
    const sourceUrl = extractSourceUrl(block);
    const sourceName = extractTag(block, "source");

    if (!rawTitle || !rawLink) continue;

    // Strip trailing " - Publisher Name" that Google News appends to titles
    const cleanTitle =
      sourceName && rawTitle.endsWith(` - ${sourceName}`)
        ? rawTitle.slice(0, -(sourceName.length + 3)).trim()
        : rawTitle;

    const canonLink = canonicalizeUrl(rawLink);
    if (!canonLink) continue;

    const canonSource = sourceUrl ? canonicalizeUrl(sourceUrl) : null;
    const domain = canonSource?.domain ?? canonLink.domain;
    const pubMs = Date.parse(rawPubDate);
    const publishedAt = Number.isNaN(pubMs) ? new Date().toISOString() : new Date(pubMs).toISOString();

    items.push(
      serializeHeadline({
        url: canonLink.url,
        title: cleanTitle.slice(0, 200),
        domain,
        publishedAt,
      }),
    );
  }

  return items;
}

export class GoogleNewsRssProvider implements NewsProvider {
  constructor(
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly dbFn: () => DataStore = getDb,
  ) {}

  async search(q: NewsQuery): Promise<{ articles: Headline[]; stale: boolean }> {
    const db = this.dbFn();
    const key = `gnrss::${buildNewsQueryKey(q.terms, q.timespan)}`;
    const cached = await db.getNewsQueryCache(key);

    if (cached && Date.now() - Date.parse(cached.fetchedAt) <= CACHE_FRESH_MS) {
      const articlesMap = await db.getArticlesByUrls(cached.articleUrls);
      const articles = cached.articleUrls
        .map((u) => articlesMap.get(u))
        .filter((a): a is ArticleDoc => Boolean(a))
        .map(serializeHeadline);
      return { articles, stale: false };
    }

    const terms = q.terms
      .map((t) => t.replace(/["()]/g, "").trim())
      .filter(Boolean)
      .slice(0, 4);
    if (terms.length === 0) return { articles: [], stale: false };

    const whenPart =
      q.timespan === "1d" ? " when:2d" : q.timespan === "7d" ? " when:7d" : "";
    const queryStr =
      terms.map((t) => (t.includes(" ") ? `"${t}"` : t)).join(" OR ") + whenPart;

    const url = new URL("https://news.google.com/rss/search");
    url.searchParams.set("q", queryStr);
    url.searchParams.set("hl", "en-US");
    url.searchParams.set("gl", "US");
    url.searchParams.set("ceid", "US:en");

    const timeoutMs = Number(process.env.PROVIDER_TIMEOUT_MS ?? 8000);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await this.fetchImpl(url.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent": `SwipeMarkets/0.1 (+${process.env.PUBLIC_BASE_URL ?? "http://localhost:3000"})`,
          Accept: "application/rss+xml, application/xml, text/xml",
        },
      });
      clearTimeout(timer);

      if (!res.ok) {
        logger.warn({ status: res.status, key }, "Google News RSS non-200");
        return this.serveStale(db, cached);
      }

      const xml = await res.text();
      const parsed = parseGoogleNewsRss(xml, Math.min(50, Math.max(5, q.max)));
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
        "Google News RSS fetch failed",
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
