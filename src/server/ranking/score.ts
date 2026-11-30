import {
  FRESHNESS_TAU_DAYS,
  MOVEMENT_FULL_AT,
  SCORE_WEIGHTS,
} from "@/shared/constants";
import type { EventDoc, MarketDoc } from "@/server/db/models";
import { buildOutcomesForEvent } from "@/server/providers/polymarket/cardBuilder";
import { computeInterestScore } from "./weights";

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export interface ScoredCandidate {
  event: EventDoc;
  markets: MarketDoc[];
  score: number;
  interest: number;
  activity: number;
  movement: number;
  freshness: number;
  topTopic: { slug: string; label: string; weight: number } | null;
  coldStart: boolean;
}

export function computeSingleScore(params: {
  interest: number;
  activity: number;
  movement: number;
  freshness: number;
  coldStart?: boolean;
}): number {
  if (params.coldStart) {
    return 0.5 * params.activity + 0.3 * params.movement + 0.2 * params.freshness;
  }
  return (
    SCORE_WEIGHTS.interest * params.interest +
    SCORE_WEIGHTS.activity * params.activity +
    SCORE_WEIGHTS.movement * params.movement +
    SCORE_WEIGHTS.freshness * params.freshness
  );
}

export function scoreCandidates(
  candidates: Array<{ event: EventDoc; markets: MarketDoc[] }>,
  weights: ReadonlyMap<string, number>,
  nowMs: number = Date.now(),
): ScoredCandidate[] {
  if (candidates.length === 0) return [];

  let hasPositiveWeight = false;
  for (const w of weights.values()) {
    if (w > 0.1) {
      hasPositiveWeight = true;
      break;
    }
  }
  const coldStart = !hasPositiveWeight;

  const logVols = candidates.map((c) => Math.log10(1 + Math.max(0, c.event.volume24h)));
  const minLog = Math.min(...logVols);
  const maxLog = Math.max(...logVols);
  const span = maxLog - minLog;

  const scored: ScoredCandidate[] = candidates.map((c, idx) => {
    const outcomes = buildOutcomesForEvent(c.markets);
    const leadingChange = outcomes[0]?.change24h ?? 0;
    const activity = span > 0 ? (logVols[idx]! - minLog) / span : 0.5;
    const movement = Math.min(1, Math.abs(leadingChange) / MOVEMENT_FULL_AT);

    const refIso = c.event.startDate ?? c.event.firstSeenAt;
    const refMs = Date.parse(refIso);
    const ageDays = Number.isNaN(refMs) ? 0 : Math.max(0, (nowMs - refMs) / MS_PER_DAY);
    const freshness = Math.exp(-ageDays / FRESHNESS_TAU_DAYS);

    const slugs = c.event.topics.map((t) => t.slug);
    const { interest, topTopic } = computeInterestScore(slugs, c.event.category, weights);

    const matchedTopic =
      topTopic && topTopic.weight > 0
        ? {
            slug: topTopic.slug,
            label:
              c.event.topics.find((t) => t.slug === topTopic.slug)?.label ?? topTopic.slug,
            weight: topTopic.weight,
          }
        : null;

    const score = computeSingleScore({
      interest,
      activity,
      movement,
      freshness,
      coldStart,
    });

    return {
      event: c.event,
      markets: c.markets,
      score,
      interest,
      activity,
      movement,
      freshness,
      topTopic: matchedTopic,
      coldStart,
    };
  });

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.event.volume24h - a.event.volume24h ||
      a.event.id.localeCompare(b.event.id),
  );

  return scored;
}
