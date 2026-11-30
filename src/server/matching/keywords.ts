import type { Category } from "@/shared/types";
import { isGenericTag } from "@/shared/categories";

export const STOPWORDS = new Set([
  "a", "an", "the", "will", "would", "be", "is", "are", "was", "by", "before", "after",
  "on", "in", "at", "of", "to", "for", "from", "with", "than", "then", "above", "below",
  "over", "under", "reach", "hit", "win", "wins", "lose", "end", "ends", "yes", "no",
  "more", "less", "least", "most", "any", "next", "this", "that", "who", "what", "which",
  "when", "how", "many", "much", "there", "their", "his", "her", "its", "get", "gets",
  "out", "up", "down", "again", "still", "become", "announce", "announces", "happen",
  "between", "during", "2024", "2025", "2026", "2027", "2028",
  "january", "february", "march", "april", "may", "june", "july", "august", "september",
  "october", "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug",
  "sep", "sept", "oct", "nov", "dec", "monday", "tuesday", "wednesday", "thursday",
  "friday", "saturday", "sunday", "q1", "q2", "q3", "q4", "week", "month", "year",
  "today", "tomorrow",
]);

const TOO_BROAD = new Set([
  "us", "usa", "world", "election", "elections", "price", "market", "markets",
  "news", "global", "politics", "sports", "crypto", "economy", "tech", "culture",
]);

const CATEGORY_FALLBACK: Record<Category, string> = {
  Politics: "election",
  Sports: "sports",
  Crypto: "cryptocurrency",
  Economy: "economy",
  Tech: "technology",
  Culture: "entertainment",
  World: "geopolitics",
  Other: "markets",
};

const CONNECTOR_WORDS = new Set(["of", "the", "de", "&", "and"]);

function cleanTerm(raw: string): string {
  return raw
    .replace(/[$€£¥]?\d+(?:[.,]\d+)?\s*(?:k|m|b|%|bps|pts)?/gi, " ")
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    .replace(/[^\p{L}\p{N}\s&'-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractProperNounPhrases(text: string): string[] {
  const words = text
    .replace(/[?!.,;:()[\]"]/g, " ")
    .split(/\s+/)
    .filter(Boolean);

  const phrases: string[] = [];
  let current: string[] = [];

  for (let i = 0; i < words.length; i += 1) {
    const w = words[i]!;
    const lower = w.toLowerCase();
    const isCap = /^[A-Z][A-Za-z0-9'-]*$/.test(w) || /^[A-Z0-9]{2,}$/.test(w);

    if (i === 0 && STOPWORDS.has(lower)) {
      continue;
    }

    if (isCap && !STOPWORDS.has(lower)) {
      current.push(w);
    } else if (current.length > 0 && CONNECTOR_WORDS.has(lower) && i + 1 < words.length) {
      const next = words[i + 1]!;
      if (/^[A-Z]/.test(next)) {
        current.push(w);
      } else {
        phrases.push(current.join(" "));
        current = [];
      }
    } else {
      if (current.length > 0) {
        phrases.push(current.join(" "));
        current = [];
      }
    }
  }
  if (current.length > 0) phrases.push(current.join(" "));

  return phrases
    .map(cleanTerm)
    .filter((p) => p.length >= 2 && !STOPWORDS.has(p.toLowerCase()));
}

export function extractKeyTerms(input: {
  title: string;
  marketQuestions?: string[];
  topics: { slug: string; label: string }[];
  category: Category;
  overrideTerms?: string[] | null;
}): string[] {
  if (input.overrideTerms && input.overrideTerms.length > 0) {
    return input.overrideTerms
      .map((t) => t.trim())
      .filter((t) => t.length >= 2)
      .slice(0, 4);
  }

  const scored = new Map<string, { term: string; score: number }>();

  const addCandidate = (raw: string, delta: number) => {
    const cleaned = cleanTerm(raw);
    if (cleaned.length < 2) return;
    const lower = cleaned.toLowerCase();
    if (STOPWORDS.has(lower)) return;
    const penalty = TOO_BROAD.has(lower) ? -2 : 0;
    const prev = scored.get(lower);
    const nextScore = Math.max(prev?.score ?? -99, delta + penalty);
    scored.set(lower, { term: prev?.term ?? cleaned, score: nextScore });
  };

  for (const t of input.topics) {
    if (isGenericTag(t.slug, t.label)) continue;
    addCandidate(t.label, 3);
  }

  const texts = [input.title, ...(input.marketQuestions ?? []).slice(0, 3)];
  for (const txt of texts) {
    for (const phrase of extractProperNounPhrases(txt)) {
      const multiWord = phrase.includes(" ");
      addCandidate(phrase, multiWord ? 2 : 1);
    }
  }

  const ranked = Array.from(scored.values())
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || b.term.length - a.term.length);

  // De-duplicate where one term contains another (keep longer)
  const deduped: string[] = [];
  for (const item of ranked) {
    const lower = item.term.toLowerCase();
    const contained = deduped.some((existing) => {
      const exLow = existing.toLowerCase();
      return exLow.includes(lower) || lower.includes(exLow);
    });
    if (!contained) {
      deduped.push(item.term);
    }
    if (deduped.length >= 4) break;
  }

  if (deduped.length < 2) {
    const fallback = CATEGORY_FALLBACK[input.category];
    if (!deduped.some((t) => t.toLowerCase() === fallback)) {
      deduped.push(fallback);
    }
  }

  return deduped.slice(0, 4);
}

export function buildGdeltQuery(terms: string[]): string {
  const safe = terms
    .map((t) => t.replace(/["()]/g, "").trim())
    .filter(Boolean)
    .slice(0, 4);
  if (safe.length === 0) return "sourcelang:english";
  const parts = safe.map((t) => (t.includes(" ") ? `"${t}"` : t));
  if (parts.length === 1) return `${parts[0]} sourcelang:english`;
  return `(${parts.join(" OR ")}) sourcelang:english`;
}

export function buildNewsQueryKey(terms: string[], timespan: "1d" | "7d" | "all"): string {
  const normalized = [...terms]
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
    .sort();
  return `${normalized.join("|")}::${timespan}`;
}
