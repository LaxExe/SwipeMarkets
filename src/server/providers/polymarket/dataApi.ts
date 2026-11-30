import type { ActivitySummary, PricePoint } from "@/shared/types";
import { providerFetch, type ProviderFetchOptions } from "@/server/http/providerFetch";
import { DataPricesHistoryResponseSchema, DataTradesResponseSchema } from "./schemas";

function dataBase(): string {
  return process.env.POLY_DATA_BASE_URL ?? "https://data-api.polymarket.com";
}

function clobBase(): string {
  return process.env.CLOB_BASE_URL ?? "https://clob.polymarket.com";
}

export type HistoryRange = "1d" | "1w" | "1m" | "max";

const HISTORY_FRESH_MS: Record<HistoryRange, number> = {
  "1d": 10 * 60 * 1000,
  "1w": 30 * 60 * 1000,
  "1m": 30 * 60 * 1000,
  max: 30 * 60 * 1000,
};

export function downsamplePoints(points: PricePoint[], maxPoints: number): PricePoint[] {
  if (points.length <= maxPoints) return points;
  const out: PricePoint[] = [];
  const step = (points.length - 1) / (maxPoints - 1);
  for (let i = 0; i < maxPoints; i += 1) {
    const idx = Math.round(i * step);
    const pt = points[idx];
    if (pt) out.push(pt);
  }
  return out;
}

function parseHistoryPoints(raw: unknown): PricePoint[] {
  const parsed = DataPricesHistoryResponseSchema.safeParse(raw);
  if (!parsed.success) return [];
  const list = parsed.data.data ?? parsed.data.history ?? [];
  const points: PricePoint[] = [];
  for (const pt of list) {
    const ts = pt.timestamp ?? pt.t;
    const price = pt.price ?? pt.p;
    if (ts === undefined || price === undefined || !Number.isFinite(price)) continue;
    if (price < 0 || price > 1) continue;
    const ms = ts > 1e12 ? ts : ts * 1000;
    points.push({ t: ms, p: price });
  }
  points.sort((a, b) => a.t - b.t);
  return points;
}

export async function fetchTokenPriceHistory(
  tokenId: string,
  range: HistoryRange,
  fetchOpts?: ProviderFetchOptions,
): Promise<{ points: PricePoint[]; stale: boolean }> {
  const opts: ProviderFetchOptions = {
    freshMs: HISTORY_FRESH_MS[range],
    ...fetchOpts,
  };

  try {
    const res = await providerFetch(
      dataBase(),
      "/v2/prices-history",
      { token_id: tokenId, interval: range },
      opts,
    );
    const points = parseHistoryPoints(res.data);
    if (points.length > 0 || range !== "1w") {
      return { points, stale: res.stale };
    }
  } catch {
    // Fall back to public CLOB /prices-history (read-only) if Data API fails
  }

  try {
    const res = await providerFetch(
      clobBase(),
      "/prices-history",
      { market: tokenId, interval: range },
      opts,
    );
    return { points: parseHistoryPoints(res.data), stale: res.stale };
  } catch {
    return { points: [], stale: true };
  }
}

export async function fetchConditionActivity24h(
  conditionIds: string[],
  fallbackVolume24h: number,
  fetchOpts?: ProviderFetchOptions,
): Promise<{ summary: ActivitySummary; stale: boolean }> {
  const cutoffSec = Math.floor((Date.now() - 24 * 60 * 60 * 1000) / 1000);
  let trades24h = 0;
  let volumeUsd = 0;
  let largestTradeUsd: number | null = null;
  let anyStale = false;

  for (const conditionId of conditionIds.slice(0, 5)) {
    try {
      const res = await providerFetch(
        dataBase(),
        "/v2/trades",
        { condition: conditionId, limit: 100 },
        { freshMs: 2 * 60 * 1000, maxStaleMs: 60 * 60 * 1000, ...fetchOpts },
      );
      if (res.stale) anyStale = true;
      // Strict Zod parse strips proxy_wallet, transaction_hash, name, pseudonym (R7)
      const parsed = DataTradesResponseSchema.safeParse(res.data);
      if (!parsed.success || !parsed.data.data) continue;

      for (const t of parsed.data.data) {
        if (t.timestamp !== undefined && t.timestamp < cutoffSec) continue;
        trades24h += 1;
        const size = t.size ?? 0;
        const price = t.price ?? 0;
        const notional = Number.isFinite(size * price) ? size * price : 0;
        volumeUsd += notional;
        if (notional > 0 && (largestTradeUsd === null || notional > largestTradeUsd)) {
          largestTradeUsd = notional;
        }
      }
    } catch {
      anyStale = true;
    }
  }

  return {
    summary: {
      trades24h,
      volume24hUsd: Math.max(volumeUsd, fallbackVolume24h),
      largestTradeUsd,
      asOf: new Date().toISOString(),
    },
    stale: anyStale,
  };
}
