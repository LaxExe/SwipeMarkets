import { NextResponse } from "next/server";
import { badRequest, guardRequest } from "@/server/apiHelpers";
import { canonicalizeUrl } from "@/server/matching/headlines";

interface CachedArticleBody {
  url: string;
  finalUrl: string;
  domain: string;
  title: string;
  paragraphs: string[];
  readingTimeMin: number;
  blocked: boolean;
  cachedAt: number;
}

const articleCache = new Map<string, CachedArticleBody>();
const CACHE_TTL_MS = 60 * 60 * 1000;

function decodeEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;|&#x27;/gi, "'")
    .replace(/&#8217;|&#x2019;|&rsquo;/gi, "’")
    .replace(/&#8220;|&#8221;|&ldquo;|&rdquo;/gi, '"')
    .replace(/&#8212;|&mdash;/gi, "—")
    .replace(/&#8211;|&ndash;/gi, "–")
    .replace(/&#\d+;/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripTags(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, " "));
}

function extractMeta(html: string, name: string): string {
  const re1 = new RegExp(
    `<meta[^>]+(?:name|property)=["']${name}["'][^>]+content=["']([^"']+)["']`,
    "i",
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:name|property)=["']${name}["']`,
    "i",
  );
  const m = re1.exec(html) ?? re2.exec(html);
  return m?.[1] ? decodeEntities(m[1]) : "";
}

function extractReadableParagraphs(html: string): { title: string; paragraphs: string[] } {
  const ogTitle = extractMeta(html, "og:title");
  const titleMatch = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = ogTitle || (titleMatch?.[1] ? stripTags(titleMatch[1]) : "");

  // Remove non-content blocks first
  const cleaned = html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<nav[\s\S]*?<\/nav>/gi, " ")
    .replace(/<footer[\s\S]*?<\/footer>/gi, " ")
    .replace(/<header[\s\S]*?<\/header>/gi, " ")
    .replace(/<aside[\s\S]*?<\/aside>/gi, " ");

  // Prefer <article> or <main> if present
  const articleBlock =
    /<article[\s\S]*?<\/article>/i.exec(cleaned)?.[0] ??
    /<main[\s\S]*?<\/main>/i.exec(cleaned)?.[0] ??
    cleaned;

  const paragraphs: string[] = [];
  const pRe = /<p(?:\s[^>]*)?>([\s\S]*?)<\/p>/gi;
  let m: RegExpExecArray | null;
  const seen = new Set<string>();

  while ((m = pRe.exec(articleBlock)) !== null && paragraphs.length < 30) {
    const text = stripTags(m[1] ?? "");
    if (text.length < 45) continue;
    const lower = text.toLowerCase();
    if (
      lower.includes("accept all cookies") ||
      lower.includes("subscribe to continue") ||
      lower.includes("sign in to read") ||
      lower.includes("all rights reserved") ||
      lower.includes("javascript is disabled")
    ) {
      continue;
    }
    if (seen.has(text)) continue;
    seen.add(text);
    paragraphs.push(text);
  }

  // Fallback to meta description if body paragraphs were empty (e.g. JS-rendered or paywalled)
  if (paragraphs.length === 0) {
    const desc =
      extractMeta(html, "og:description") ||
      extractMeta(html, "description") ||
      extractMeta(html, "twitter:description");
    if (desc && desc.length >= 30) {
      paragraphs.push(desc);
    }
  }

  return { title, paragraphs };
}

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const rawUrl = url.searchParams.get("url") ?? "";
  const canon = canonicalizeUrl(rawUrl);
  if (!canon) return badRequest("Invalid article URL");

  const cached = articleCache.get(canon.url);
  if (cached && Date.now() - cached.cachedAt <= CACHE_TTL_MS) {
    return NextResponse.json(cached, { headers: { "Cache-Control": "private, max-age=300" } });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6500);

  try {
    const res = await fetch(canon.url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9",
      },
    });
    clearTimeout(timer);

    const finalCanon = canonicalizeUrl(res.url) ?? canon;
    if (!res.ok) {
      const payload: CachedArticleBody = {
        url: canon.url,
        finalUrl: finalCanon.url,
        domain: finalCanon.domain,
        title: "",
        paragraphs: [],
        readingTimeMin: 1,
        blocked: true,
        cachedAt: Date.now(),
      };
      return NextResponse.json(payload);
    }

    const html = (await res.text()).slice(0, 600_000);
    const { title, paragraphs } = extractReadableParagraphs(html);
    const wordCount = paragraphs.join(" ").split(/\s+/).filter(Boolean).length;
    const readingTimeMin = Math.max(1, Math.round(wordCount / 220));
    const blocked = paragraphs.length <= 1 && wordCount < 40;

    const payload: CachedArticleBody = {
      url: canon.url,
      finalUrl: finalCanon.url,
      domain: finalCanon.domain,
      title,
      paragraphs,
      readingTimeMin,
      blocked,
      cachedAt: Date.now(),
    };

    articleCache.set(canon.url, payload);
    if (articleCache.size > 200) {
      const firstKey = articleCache.keys().next().value;
      if (firstKey) articleCache.delete(firstKey);
    }

    return NextResponse.json(payload, {
      headers: { "Cache-Control": "private, max-age=300" },
    });
  } catch {
    clearTimeout(timer);
    return NextResponse.json({
      url: canon.url,
      finalUrl: canon.url,
      domain: canon.domain,
      title: "",
      paragraphs: [],
      readingTimeMin: 1,
      blocked: true,
      cachedAt: Date.now(),
    });
  }
}
