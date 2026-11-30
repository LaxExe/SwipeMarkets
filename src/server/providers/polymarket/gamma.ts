import { providerFetch, type ProviderFetchOptions } from "@/server/http/providerFetch";
import {
  GammaEventsKeysetResponseSchema,
  GammaMarketsKeysetResponseSchema,
  GammaSportMetaSchema,
  GammaTagSchema,
} from "./schemas";

function gammaBase(): string {
  return process.env.GAMMA_BASE_URL ?? "https://gamma-api.polymarket.com";
}

export async function fetchEventsKeyset(
  opts: { limit?: number; afterCursor?: string; tagId?: string } = {},
  fetchOpts?: ProviderFetchOptions,
): Promise<{ events: unknown[]; nextCursor: string | null; stale: boolean; fetchedAt: string }> {
  const res = await providerFetch(
    gammaBase(),
    "/events/keyset",
    {
      closed: "false",
      limit: opts.limit ?? 50,
      after_cursor: opts.afterCursor,
      tag_id: opts.tagId,
    },
    fetchOpts,
  );
  const parsed = GammaEventsKeysetResponseSchema.safeParse(res.data);
  if (!parsed.success) {
    return { events: [], nextCursor: null, stale: res.stale, fetchedAt: res.fetchedAt };
  }
  const events = parsed.data.events ?? parsed.data.data ?? [];
  return {
    events,
    nextCursor: parsed.data.next_cursor ?? null,
    stale: res.stale,
    fetchedAt: res.fetchedAt,
  };
}

export async function fetchMarketsByIds(
  marketIds: string[],
  fetchOpts?: ProviderFetchOptions,
): Promise<{ markets: unknown[]; stale: boolean; fetchedAt: string }> {
  if (marketIds.length === 0) {
    return { markets: [], stale: false, fetchedAt: new Date().toISOString() };
  }
  const params = new URLSearchParams();
  for (const id of marketIds.slice(0, 100)) {
    params.append("id", id);
  }
  const res = await providerFetch(gammaBase(), "/markets/keyset", params, fetchOpts);
  const parsed = GammaMarketsKeysetResponseSchema.safeParse(res.data);
  const markets = parsed.success ? (parsed.data.markets ?? parsed.data.data ?? []) : [];
  return { markets, stale: res.stale, fetchedAt: res.fetchedAt };
}

export async function fetchTags(
  limit = 200,
  fetchOpts?: ProviderFetchOptions,
): Promise<{ tags: Array<{ id: string; slug: string; label: string }>; stale: boolean }> {
  const res = await providerFetch(gammaBase(), "/tags", { limit }, fetchOpts);
  const arr = Array.isArray(res.data) ? res.data : [];
  const tags: Array<{ id: string; slug: string; label: string }> = [];
  for (const item of arr) {
    const parsed = GammaTagSchema.safeParse(item);
    if (parsed.success && parsed.data.slug) {
      tags.push({
        id: parsed.data.id,
        slug: parsed.data.slug.toLowerCase(),
        label: parsed.data.label ?? parsed.data.slug,
      });
    }
  }
  return { tags, stale: res.stale };
}

export async function fetchSportsMetadata(
  fetchOpts?: ProviderFetchOptions,
): Promise<{ sportsTagIds: Set<string>; stale: boolean }> {
  const res = await providerFetch(gammaBase(), "/sports", undefined, {
    freshMs: 24 * 60 * 60 * 1000,
    ...fetchOpts,
  });
  const arr = Array.isArray(res.data) ? res.data : [];
  const sportsTagIds = new Set<string>();
  for (const item of arr) {
    const parsed = GammaSportMetaSchema.safeParse(item);
    if (!parsed.success) continue;
    if (parsed.data.primaryTagId) sportsTagIds.add(parsed.data.primaryTagId);
    if (parsed.data.tags) {
      for (const tid of parsed.data.tags.split(",")) {
        const trimmed = tid.trim();
        if (trimmed) sportsTagIds.add(trimmed);
      }
    }
  }
  return { sportsTagIds, stale: res.stale };
}
