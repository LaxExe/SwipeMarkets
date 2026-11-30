import { FRESHNESS_TAU_DAYS, MOVEMENT_FULL_AT } from "@/shared/constants";
import type { EventDoc, MarketDoc } from "@/server/db/models";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function hasWordBoundaryPhrase(haystack: string, phrase: string): boolean {
  const clean = phrase.trim();
  if (!clean) return false;
  const re = new RegExp(`(?:^|[^a-z0-9])${escapeRegex(clean)}(?:$|[^a-z0-9])`, "i");
  return re.test(haystack);
}

function scoreTermMatch(event: EventDoc, term: string): number {
  const clean = term.trim();
  if (!clean) return 0;

  // 1.0 for phrase match in question/title
  if (hasWordBoundaryPhrase(event.title, clean)) return 1.0;

  // 0.8 for topic-label match
  for (const t of event.topics) {
    if (hasWordBoundaryPhrase(t.label, clean) || hasWordBoundaryPhrase(t.slug.replace(/-/g, " "), clean)) {
      return 0.8;
    }
  }

  // 0.6 for all-words match across title + topic labels
  const words = clean.split(/\s+/).filter((w) => w.length >= 2);
  if (words.length >= 2) {
    const combined = `${event.title} ${event.topics.map((t) => t.label).join(" ")}`;
    if (words.every((w) => hasWordBoundaryPhrase(combined, w))) {
      return 0.6;
    }
  }

  return 0;
}

function matchesAnyExclude(event: EventDoc, excludes: readonly string[]): boolean {
  if (excludes.length === 0) return false;
  const combined = `${event.title} ${event.topics.map((t) => t.label).join(" ")}`;
  return excludes.some((ex) => hasWordBoundaryPhrase(combined, ex));
}

export interface CustomFeedMatch {
  event: EventDoc;
  markets: MarketDoc[];
  matchedTerm: string;
  score: number;
}

export function matchCustomFeed(params: {
  openEvents: EventDoc[];
  marketsMap: Map<string, MarketDoc[]>;
  include: string[];
  exclude: string[];
  nowMs?: number;
}): CustomFeedMatch[] {
  const { openEvents, marketsMap, include, exclude } = params;
  const nowMs = params.nowMs ?? Date.now();
  const cleanIncludes = include.map((s) => s.trim()).filter(Boolean);
  const cleanExcludes = exclude.map((s) => s.trim()).filter(Boolean);

  if (cleanIncludes.length === 0) return [];

  const logVols = openEvents.map((e) => Math.log10(1 + Math.max(0, e.volume24h)));
  const minLog = logVols.length > 0 ? Math.min(...logVols) : 0;
  const maxLog = logVols.length > 0 ? Math.max(...logVols) : 1;
  const span = maxLog - minLog;

  // Bucket matches per include term, de-duplicating across terms (first match wins)
  const seenEventIds = new Set<string>();
  const buckets = new Map<string, CustomFeedMatch[]>();
  for (const term of cleanIncludes) buckets.set(term, []);

  for (let i = 0; i < openEvents.length; i += 1) {
    const ev = openEvents[i]!;
    if (matchesAnyExclude(ev, cleanExcludes)) continue;

    const markets = marketsMap.get(ev.id) ?? [];
    if (markets.length === 0) continue;

    for (const term of cleanIncludes) {
      if (seenEventIds.has(ev.id)) break;
      const tm = scoreTermMatch(ev, term);
      if (tm <= 0) continue;

      seenEventIds.add(ev.id);
      const activity = span > 0 ? (logVols[i]! - minLog) / span : 0.5;
      const outcomes = buildOutcomesForEvent(markets);
      const movement = Math.min(1, Math.abs(outcomes[0]?.change24h ?? 0) / MOVEMENT_FULL_AT);
      const refMs = Date.parse(ev.startDate ?? ev.firstSeenAt);
      const ageDays = Number.isNaN(refMs) ? 0 : Math.max(0, (nowMs - refMs) / MS_PER_DAY);
      const freshness = Math.exp(-ageDays / FRESHNESS_TAU_DAYS);

      const score = 0.45 * tm + 0.3 * activity + 0.15 * movement + 0.1 * freshness;
      buckets.get(term)!.push({ event: ev, markets, matchedTerm: term, score });
      break;
    }
  }

  for (const list of buckets.values()) {
    list.sort((a, b) => b.score - a.score || b.event.volume24h - a.event.volume24h);
  }

  // Interleave terms round-robin (§14.8 rule 6)
  const interleaved: CustomFeedMatch[] = [];
  const cursors = new Map<string, number>(cleanIncludes.map((t) => [t, 0]));
  let added = true;
  while (added) {
    added = false;
    for (const term of cleanIncludes) {
      const list = buckets.get(term)!;
      const idx = cursors.get(term)!;
      if (idx < list.length) {
        interleaved.push(list[idx]!);
        cursors.set(term, idx + 1);
        added = true;
      }
    }
  }

  return interleaved;
}
