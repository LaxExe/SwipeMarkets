import { NEW_MARKET_HOURS } from "@/shared/constants";
import { isGenericTag } from "@/shared/categories";
import type { EventDoc } from "@/server/db/models";

export type SportsWhen = "live" | "today" | "upcoming";

function localDateKey(ms: number, timeZone: string): string {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 10);
  }
}

/**
 * Classify a sports event into Live / Today / Upcoming using ONLY gameStartAt.
 * Never falls back to endDate for "live" (§5.6).
 */
export function classifySportsWhen(
  event: Pick<EventDoc, "gameStartAt" | "active" | "closed">,
  nowMs: number = Date.now(),
  timeZone: string = "UTC",
): SportsWhen {
  if (!event.gameStartAt) return "upcoming";
  const startMs = Date.parse(event.gameStartAt);
  if (Number.isNaN(startMs)) return "upcoming";

  if (startMs <= nowMs && event.active && !event.closed) {
    return "live";
  }

  const todayKey = localDateKey(nowMs, timeZone);
  const startKey = localDateKey(startMs, timeZone);
  if (startKey === todayKey && startMs > nowMs) {
    return "today";
  }
  return "upcoming";
}

export function interleavePopularAndNew(
  openEvents: EventDoc[],
  nowMs: number = Date.now(),
): EventDoc[] {
  const newCutoff = nowMs - NEW_MARKET_HOURS * 60 * 60 * 1000;
  const popular = [...openEvents].sort((a, b) => b.volume24h - a.volume24h);
  const newest = [...openEvents]
    .filter((e) => Date.parse(e.firstSeenAt) >= newCutoff)
    .sort((a, b) => Date.parse(b.firstSeenAt) - Date.parse(a.firstSeenAt));

  const out: EventDoc[] = [];
  const used = new Set<string>();
  let pIdx = 0;
  let nIdx = 0;

  while (out.length < openEvents.length) {
    // 2 popular
    for (let k = 0; k < 2; k += 1) {
      while (pIdx < popular.length && used.has(popular[pIdx]!.id)) pIdx += 1;
      if (pIdx < popular.length) {
        const ev = popular[pIdx++]!;
        used.add(ev.id);
        out.push(ev);
      }
    }
    // 1 new
    while (nIdx < newest.length && used.has(newest[nIdx]!.id)) nIdx += 1;
    if (nIdx < newest.length) {
      const ev = newest[nIdx++]!;
      used.add(ev.id);
      out.push(ev);
    } else if (pIdx >= popular.length) {
      break;
    }
  }

  return out;
}

export function computeTrendingTopics(
  openEvents: EventDoc[],
  limit = 12,
): Array<{ slug: string; label: string; volume24h: number }> {
  const map = new Map<string, { slug: string; label: string; volume24h: number }>();
  for (const ev of openEvents) {
    for (const t of ev.topics) {
      if (isGenericTag(t.slug, t.label)) continue;
      const prev = map.get(t.slug);
      if (prev) {
        prev.volume24h += ev.volume24h;
      } else {
        map.set(t.slug, { slug: t.slug, label: t.label, volume24h: ev.volume24h });
      }
    }
  }
  return Array.from(map.values())
    .sort((a, b) => b.volume24h - a.volume24h)
    .slice(0, limit);
}

export function searchEventsAndTopics(
  openEvents: EventDoc[],
  query: string,
): {
  topics: Array<{ slug: string; label: string }>;
  events: EventDoc[];
} {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return { topics: [], events: [] };

  const topicMap = new Map<string, { slug: string; label: string; vol: number }>();
  const matchedEvents: EventDoc[] = [];

  for (const ev of openEvents) {
    let eventHit =
      ev.title.toLowerCase().includes(q) ||
      ev.category.toLowerCase().includes(q) ||
      ev.slug.toLowerCase().includes(q);

    for (const t of ev.topics) {
      if (t.label.toLowerCase().includes(q) || t.slug.includes(q)) {
        eventHit = true;
        if (!isGenericTag(t.slug, t.label)) {
          const prev = topicMap.get(t.slug);
          if (prev) prev.vol += ev.volume24h;
          else topicMap.set(t.slug, { slug: t.slug, label: t.label, vol: ev.volume24h });
        }
      }
    }

    if (eventHit) matchedEvents.push(ev);
  }

  matchedEvents.sort((a, b) => b.volume24h - a.volume24h);
  const topics = Array.from(topicMap.values())
    .sort((a, b) => b.vol - a.vol)
    .slice(0, 12)
    .map(({ slug, label }) => ({ slug, label }));

  return { topics, events: matchedEvents.slice(0, 40) };
}
