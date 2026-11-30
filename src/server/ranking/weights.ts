import { HALF_LIFE_DAYS, WEIGHT_MAX, WEIGHT_MIN } from "@/shared/constants";
import type { Category } from "@/shared/types";
import type { InterestDoc } from "@/server/db/models";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function clampWeight(w: number): number {
  return Math.max(WEIGHT_MIN, Math.min(WEIGHT_MAX, w));
}

export function effectiveWeight(
  storedWeight: number,
  updatedAtIso: string,
  pinned: boolean,
  nowMs: number = Date.now(),
): number {
  if (pinned) return storedWeight;
  const updatedMs = Date.parse(updatedAtIso);
  if (Number.isNaN(updatedMs)) return storedWeight;
  const days = Math.max(0, (nowMs - updatedMs) / MS_PER_DAY);
  if (days === 0) return storedWeight;
  return storedWeight * Math.pow(0.5, days / HALF_LIFE_DAYS);
}

export function buildEffectiveWeightMap(
  interests: InterestDoc[],
  nowMs: number = Date.now(),
): Map<string, number> {
  const map = new Map<string, number>();
  for (const item of interests) {
    if (item.hidden) {
      map.set(item.key, WEIGHT_MIN);
      continue;
    }
    map.set(item.key, effectiveWeight(item.weight, item.updatedAt, item.pinned, nowMs));
  }
  return map;
}

export function computeInterestScore(
  topicSlugs: readonly string[],
  category: Category,
  weights: ReadonlyMap<string, number>,
): { interest: number; blended: number; topTopic: { slug: string; weight: number } | null } {
  let topicW = 0;
  let topTopic: { slug: string; weight: number } | null = null;

  if (topicSlugs.length > 0) {
    const tw = topicSlugs.map((slug) => {
      const w = weights.get(`topic:${slug}`) ?? 0;
      if (!topTopic || w > topTopic.weight) {
        topTopic = { slug, weight: w };
      }
      return w;
    });
    const maxW = Math.max(...tw);
    const meanW = tw.reduce((a, b) => a + b, 0) / tw.length;
    topicW = 0.6 * maxW + 0.4 * meanW;
  }

  const catW = weights.get(`category:${category}`) ?? 0;
  const blended = 0.75 * topicW + 0.25 * catW;
  const interest = blended < 0 ? 0.5 + blended / 20 : 0.5 + blended / 40;

  return {
    interest: Math.max(0, Math.min(1, interest)),
    blended,
    topTopic,
  };
}
