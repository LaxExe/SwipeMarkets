import { NEWS_DUP_JACCARD, NEWS_MAX_HEADLINES } from "@/shared/constants";
import type { Headline } from "@/shared/types";
import { STOPWORDS } from "./keywords";

const IP_LITERAL_RE = /^(?:\d{1,3}\.){3}\d{1,3}$|^\[?[0-9a-f:]+\]?$/i;

export function canonicalizeUrl(raw: string): { url: string; domain: string } | null {
  if (!raw || typeof raw !== "string") return null;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  parsed.protocol = "https:";

  const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
  if (!host || host === "localhost" || IP_LITERAL_RE.test(host) || !host.includes(".")) {
    return null;
  }

  // Drop tracking params & fragments
  const toDelete: string[] = [];
  for (const k of parsed.searchParams.keys()) {
    const lk = k.toLowerCase();
    if (lk.startsWith("utm_") || lk === "fbclid" || lk === "gclid" || lk === "ref") {
      toDelete.push(k);
    }
  }
  for (const k of toDelete) parsed.searchParams.delete(k);
  parsed.hash = "";

  return { url: parsed.toString(), domain: host };
}

export function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOPWORDS.has(w))
    .join(" ");
}

export function jaccardSimilarity(keyA: string, keyB: string): number {
  const setA = new Set(keyA.split(" ").filter(Boolean));
  const setB = new Set(keyB.split(" ").filter(Boolean));
  if (setA.size === 0 || setB.size === 0) return 0;
  let inter = 0;
  for (const w of setA) {
    if (setB.has(w)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union > 0 ? inter / union : 0;
}

export function titleMatchesTerm(titleLower: string, term: string): boolean {
  const termLower = term.toLowerCase().trim();
  if (!termLower) return false;
  if (titleLower.includes(termLower)) return true;

  // Multi-word: >= 2 significant words present in title
  const words = termLower.split(/\s+/).filter((w) => w.length > 2 && !STOPWORDS.has(w));
  if (words.length >= 2) {
    let hits = 0;
    for (const w of words) {
      if (titleLower.includes(w)) hits += 1;
    }
    return hits >= 2;
  }
  return false;
}

/** Strict R6 serializer: only url, title, domain, publishedAt leave the server. */
export function serializeHeadline(input: {
  url: string;
  title: string;
  domain: string;
  publishedAt: string;
}): Headline {
  return {
    url: input.url,
    title: input.title,
    domain: input.domain,
    publishedAt: input.publishedAt,
  };
}

export function filterAndRankHeadlines(
  articles: Headline[],
  keyTerms: string[],
  topicLabels: string[],
  nowMs: number = Date.now(),
): Array<{ headline: Headline; score: number; matched: string[] }> {
  const topicSet = new Set(topicLabels.map((t) => t.toLowerCase()));
  const candidates: Array<{
    headline: Headline;
    titleKey: string;
    score: number;
    matched: string[];
  }> = [];

  for (const raw of articles) {
    const canon = canonicalizeUrl(raw.url);
    if (!canon) continue;
    const cleanTitle = raw.title.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
    if (!cleanTitle) continue;

    const titleLower = cleanTitle.toLowerCase();
    const matched: string[] = [];
    let topicBonus = 0;

    for (const term of keyTerms) {
      if (titleMatchesTerm(titleLower, term)) {
        matched.push(term);
        if (topicSet.has(term.toLowerCase())) topicBonus = 1;
      }
    }

    if (matched.length === 0) continue;

    const pubMs = Date.parse(raw.publishedAt);
    const hoursOld = Number.isNaN(pubMs) ? 168 : Math.max(0, (nowMs - pubMs) / (1000 * 60 * 60));
    const recencyBoost = Math.max(0, 1 - hoursOld / 168);
    const score = 2 * matched.length + topicBonus + recencyBoost;

    if (score < 2) continue;

    candidates.push({
      headline: serializeHeadline({
        url: canon.url,
        title: cleanTitle.slice(0, 200),
        domain: canon.domain,
        publishedAt: Number.isNaN(pubMs) ? new Date(nowMs).toISOString() : new Date(pubMs).toISOString(),
      }),
      titleKey: normalizeTitleKey(cleanTitle),
      score,
      matched,
    });
  }

  // Near-duplicate suppression (Jaccard >= 0.8), keep earliest published
  const domainFreq = new Map<string, number>();
  for (const c of candidates) {
    domainFreq.set(c.headline.domain, (domainFreq.get(c.headline.domain) ?? 0) + 1);
  }

  candidates.sort(
    (a, b) =>
      Date.parse(a.headline.publishedAt) - Date.parse(b.headline.publishedAt) ||
      (domainFreq.get(b.headline.domain) ?? 0) - (domainFreq.get(a.headline.domain) ?? 0),
  );

  const deduped: typeof candidates = [];
  for (const c of candidates) {
    const isDup = deduped.some(
      (kept) =>
        kept.headline.url === c.headline.url ||
        jaccardSimilarity(kept.titleKey, c.titleKey) >= NEWS_DUP_JACCARD,
    );
    if (!isDup) deduped.push(c);
  }

  // Take top 5 by score, then sort newest first
  return deduped
    .sort((a, b) => b.score - a.score)
    .slice(0, NEWS_MAX_HEADLINES)
    .sort((a, b) => Date.parse(b.headline.publishedAt) - Date.parse(a.headline.publishedAt))
    .map(({ headline, score, matched }) => ({ headline, score, matched }));
}
