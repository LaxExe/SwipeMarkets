import {
  MAX_PER_SERIES_PER_PAGE,
  MAX_SAME_CATEGORY_IN_ROW,
  MIX_SLOTS,
  NEW_MARKET_HOURS,
  PAGE_SIZE,
} from "@/shared/constants";
import type { Category, FeedReason } from "@/shared/types";
import type { ScoredCandidate } from "./score";

export type SlotType = "ranked" | "explore" | "new";

export interface MixedSlot {
  candidate: ScoredCandidate;
  slotType: SlotType;
  reason: FeedReason;
}

const WIDENED_SLOTS: readonly SlotType[] = [
  "ranked",
  "explore",
  "ranked",
  "explore",
  "ranked",
  "explore",
  "new",
  "explore",
  "ranked",
  "explore",
];

function seriesKey(c: ScoredCandidate): string {
  if (c.event.seriesId) return `series:${c.event.seriesId}`;
  const firstTopic = c.event.topics[0]?.slug;
  return firstTopic ? `topic:${firstTopic}` : `event:${c.event.id}`;
}

function topCategories(weights: ReadonlyMap<string, number>): Set<Category> {
  const cats: Array<{ cat: Category; w: number }> = [];
  for (const [k, w] of weights.entries()) {
    if (k.startsWith("category:") && w > 0) {
      cats.push({ cat: k.slice("category:".length) as Category, w });
    }
  }
  cats.sort((a, b) => b.w - a.w);
  return new Set(cats.slice(0, 3).map((x) => x.cat));
}

function buildReason(candidate: ScoredCandidate, slotType: SlotType): FeedReason {
  if (candidate.coldStart) return { kind: "popular" };
  if (slotType === "explore") return { kind: "explore" };
  if (slotType === "new") return { kind: "new" };
  if (candidate.topTopic && candidate.topTopic.weight > 0) {
    const w = candidate.topTopic.weight;
    const strength = w >= 5 ? "strong" : w >= 2 ? "medium" : "light";
    return { kind: "interest", topic: candidate.topTopic.label, strength };
  }
  return { kind: "popular" };
}

function violatesDiversity(picked: MixedSlot[], next: ScoredCandidate): boolean {
  const nextSeries = seriesKey(next);
  let sameSeriesCount = 0;
  for (const slot of picked) {
    if (seriesKey(slot.candidate) === nextSeries) sameSeriesCount += 1;
  }
  if (sameSeriesCount >= MAX_PER_SERIES_PER_PAGE) return true;

  if (picked.length >= MAX_SAME_CATEGORY_IN_ROW) {
    let trailingSame = 0;
    for (let i = picked.length - 1; i >= 0; i -= 1) {
      if (picked[i]!.candidate.event.category === next.event.category) {
        trailingSame += 1;
      } else {
        break;
      }
    }
    if (trailingSame >= MAX_SAME_CATEGORY_IN_ROW) return true;
  }

  return false;
}

export function buildFeedPageMix(
  scored: ScoredCandidate[],
  weights: ReadonlyMap<string, number>,
  opts: {
    pageSize?: number;
    widened?: boolean;
    nowMs?: number;
    startAtEventId?: string;
  } = {},
): MixedSlot[] {
  const pageSize = opts.pageSize ?? PAGE_SIZE;
  const nowMs = opts.nowMs ?? Date.now();
  const slots = opts.widened ? WIDENED_SLOTS : MIX_SLOTS;
  const newCutoffMs = nowMs - NEW_MARKET_HOURS * 60 * 60 * 1000;
  const topCats = topCategories(weights);

  const usedIds = new Set<string>();
  const result: MixedSlot[] = [];

  if (opts.startAtEventId) {
    const startItem = scored.find(
      (c) => c.event.id === opts.startAtEventId || c.event.slug === opts.startAtEventId,
    );
    if (startItem) {
      usedIds.add(startItem.event.id);
      result.push({
        candidate: startItem,
        slotType: "ranked",
        reason: buildReason(startItem, "ranked"),
      });
    }
  }

  const rankedPool = scored;
  const explorePool = [...scored]
    .filter((c) => !topCats.has(c.event.category) && c.interest <= 0.5)
    .sort((a, b) => b.event.volume24h - a.event.volume24h || a.event.id.localeCompare(b.event.id));
  const newPool = [...scored]
    .filter((c) => {
      const seenMs = Date.parse(c.event.firstSeenAt);
      return !Number.isNaN(seenMs) && seenMs >= newCutoffMs;
    })
    .sort((a, b) => b.activity - a.activity || a.event.id.localeCompare(b.event.id));

  const pickFrom = (pool: ScoredCandidate[], enforceDiversity: boolean): ScoredCandidate | null => {
    for (const c of pool) {
      if (usedIds.has(c.event.id)) continue;
      if (enforceDiversity && violatesDiversity(result, c)) continue;
      return c;
    }
    return null;
  };

  while (result.length < pageSize) {
    const slotIdx = result.length % slots.length;
    const desired: SlotType = scored[0]?.coldStart ? "ranked" : slots[slotIdx]!;
    const primaryPool =
      desired === "explore" ? explorePool : desired === "new" ? newPool : rankedPool;

    let chosen = pickFrom(primaryPool, true);
    let actualSlot: SlotType = desired;

    if (!chosen && desired !== "ranked") {
      chosen = pickFrom(rankedPool, true);
      actualSlot = "ranked";
    }
    // Relax diversity only if no diverse candidate exists at all
    if (!chosen) {
      chosen = pickFrom(primaryPool, false) ?? pickFrom(rankedPool, false);
      actualSlot = "ranked";
    }
    if (!chosen) break;

    usedIds.add(chosen.event.id);
    result.push({
      candidate: chosen,
      slotType: actualSlot,
      reason: buildReason(chosen, actualSlot),
    });
  }

  return result;
}
