import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { PAGE_SIZE, SEEN_EXCLUSION_HOURS } from "@/shared/constants";
import type { FeedPage } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";
import { buildEffectiveWeightMap } from "@/server/ranking/weights";
import { scoreCandidates } from "@/server/ranking/score";
import { buildFeedPageMix } from "@/server/ranking/mix";
import { matchCustomFeed } from "@/server/search/customFeeds";
import { runSyncEvents } from "@/worker/jobs/syncEvents";

const QuerySchema = z.object({
  tab: z.enum(["foryou", "trending", "sports", "custom", "saved", "explore"]).default("foryou"),
  feedId: z.string().max(64).optional(),
  cursor: z.string().max(4096).optional(),
  startAt: z.string().max(128).optional(),
  widened: z.enum(["0", "1"]).optional(),
  refresh: z.enum(["0", "1"]).optional(),
});

interface CursorPayload {
  s: string;
  p: number;
  r: number;
  shown?: string[];
}

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(raw?: string): CursorPayload | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Partial<CursorPayload>;
    if (
      typeof parsed.s === "string" &&
      typeof parsed.p === "number" &&
      Number.isInteger(parsed.p) &&
      parsed.p >= 0 &&
      typeof parsed.r === "number"
    ) {
      return {
        s: parsed.s,
        p: parsed.p,
        r: parsed.r,
        shown: Array.isArray(parsed.shown) ? parsed.shown.map(String) : [],
      };
    }
  } catch {
    return null;
  }
  return null;
}

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    tab: url.searchParams.get("tab") ?? undefined,
    feedId: url.searchParams.get("feedId") ?? undefined,
    cursor: url.searchParams.get("cursor") ?? undefined,
    startAt: url.searchParams.get("startAt") ?? undefined,
    widened: url.searchParams.get("widened") ?? undefined,
    refresh: url.searchParams.get("refresh") ?? undefined,
  });
  if (!parsed.success) {
    return badRequest("Invalid feed query parameters");
  }

  const db = getDb();
  await ensureSeededIfFixtures(db);

  let stale = false;
  const counts = await db.getCounts();
  const latestSyncsBefore = await db.getLatestSyncRuns();
  const lastLiveSync = latestSyncsBefore.syncEvents;
  const syncAgeMs = lastLiveSync ? Date.now() - Date.parse(lastLiveSync.startedAt) : Infinity;

  if (
    getDataMode() === "live" &&
    (counts.openEvents === 0 || parsed.data.refresh === "1" || syncAgeMs > 5 * 60 * 1000)
  ) {
    const sync = await runSyncEvents({ db, maxPages: 4 });
    if (!sync.ok) stale = true;
  }

  const cursorData = decodeCursor(parsed.data.cursor);
  const sessionId = cursorData?.s ?? `s_${crypto.randomBytes(6).toString("hex")}`;
  const page = cursorData?.p ?? 0;
  const seed = cursorData?.r ?? Math.floor(Date.now() / 1000);
  const alreadyShown = new Set<string>(cursorData?.shown ?? []);
  const nowMs = Date.now();
  const seenCutoffIso = new Date(nowMs - SEEN_EXCLUSION_HOURS * 60 * 60 * 1000).toISOString();

  const [hiddenEvents, hiddenTopics, savedIds, interests, recentImpressions] = await Promise.all([
    db.getHiddenEventIds(deviceId),
    db.getHiddenTopicSlugs(deviceId),
    db.getSavedEventIds(deviceId),
    db.listInterests(deviceId),
    db.listRecentImpressions(deviceId, seenCutoffIso),
  ]);

  const seenEventIds = new Set<string>(recentImpressions.map((i) => i.eventId));
  for (const id of alreadyShown) seenEventIds.add(id);

  // Also exclude hidden topics stored on InterestDoc
  for (const interest of interests) {
    if (interest.hidden && interest.key.startsWith("topic:")) {
      hiddenTopics.add(interest.key.slice("topic:".length));
    }
  }

  const excludeSet = new Set<string>(hiddenEvents);
  if (parsed.data.tab === "foryou") {
    for (const id of seenEventIds) {
      if (id !== parsed.data.startAt) excludeSet.add(id);
    }
  }

  let openEvents = await db.listOpenEvents({ excludeEventIds: excludeSet });
  if (hiddenTopics.size > 0) {
    openEvents = openEvents.filter((ev) => !ev.topics.some((t) => hiddenTopics.has(t.slug)));
  }

  if (parsed.data.tab === "sports") {
    openEvents = openEvents.filter((ev) => ev.isSports);
  } else if (parsed.data.tab === "saved") {
    openEvents = openEvents.filter((ev) => savedIds.has(ev.id));
  }

  const weights = buildEffectiveWeightMap(interests, nowMs);
  const sample = getDataMode() === "fixtures";

  let cards: FeedPage["cards"] = [];
  let hasMore = false;
  const returnedIds: string[] = [];

  if (parsed.data.tab === "foryou") {
    // Candidate generation (§14.4): top 400 by volume + positive-weight topics + new in 72h
    const newCutoffMs = nowMs - 72 * 60 * 60 * 1000;
    const positiveTopics = new Set<string>();
    for (const [k, w] of weights.entries()) {
      if (k.startsWith("topic:") && w > 0) positiveTopics.add(k.slice("topic:".length));
    }

    const candidateSet = new Map<string, (typeof openEvents)[number]>();
    for (const ev of openEvents.slice(0, 400)) candidateSet.set(ev.id, ev);
    for (const ev of openEvents) {
      if (candidateSet.has(ev.id)) continue;
      const hasPos = ev.topics.some((t) => positiveTopics.has(t.slug));
      const isNew = Date.parse(ev.firstSeenAt) >= newCutoffMs;
      if (hasPos || isNew || ev.id === parsed.data.startAt) {
        candidateSet.set(ev.id, ev);
      }
    }

    const candidateEvents = Array.from(candidateSet.values());
    const marketsMap = await db.getMarketsByEventIds(candidateEvents.map((e) => e.id));
    const pairs = candidateEvents
      .map((event) => ({ event, markets: marketsMap.get(event.id) ?? [] }))
      .filter((p) => p.markets.length > 0);

    const scored = scoreCandidates(pairs, weights, nowMs);
    const mixed = buildFeedPageMix(scored, weights, {
      pageSize: PAGE_SIZE,
      widened: parsed.data.widened === "1",
      nowMs,
      startAtEventId: page === 0 ? parsed.data.startAt : undefined,
    });

    cards = mixed.map(({ candidate, reason }) => {
      returnedIds.push(candidate.event.id);
      return buildCardView({
        event: candidate.event,
        markets: candidate.markets,
        saved: savedIds.has(candidate.event.id),
        reason,
        sample,
      });
    });

    hasMore = scored.length > mixed.length;
  } else if (parsed.data.tab === "trending") {
    // Top & Trending: pure 24h volume + 24h price movement (no personalisation bias)
    const topPool = openEvents.slice(0, 200);
    const marketsMap = await db.getMarketsByEventIds(topPool.map((e) => e.id));
    const logVols = topPool.map((e) => Math.log10(1 + Math.max(0, e.volume24h)));
    const minLog = logVols.length > 0 ? Math.min(...logVols) : 0;
    const maxLog = logVols.length > 0 ? Math.max(...logVols) : 1;
    const span = maxLog - minLog;

    const ranked = topPool
      .map((event, idx) => {
        const markets = marketsMap.get(event.id) ?? [];
        if (markets.length === 0) return null;
        const card = buildCardView({
          event,
          markets,
          saved: savedIds.has(event.id),
          reason: { kind: "popular" },
          sample,
        });
        const activity = span > 0 ? (logVols[idx]! - minLog) / span : 0.5;
        const move = Math.min(1, Math.abs(card.outcomes[0]?.change24h ?? 0) / 0.15);
        const trendScore = 0.65 * activity + 0.35 * move;
        return { card, trendScore };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.trendScore - a.trendScore || b.card.volume24h - a.card.volume24h);

    const start = page * PAGE_SIZE;
    const slice = ranked.slice(start, start + PAGE_SIZE);
    hasMore = start + PAGE_SIZE < ranked.length;
    cards = slice.map((x) => {
      returnedIds.push(x.card.eventId);
      return x.card;
    });
  } else if (parsed.data.tab === "custom" && parsed.data.feedId) {
    const customFeed = await db.getCustomFeed(deviceId, parsed.data.feedId);
    if (customFeed) {
      const marketsMap = await db.getMarketsByEventIds(openEvents.map((e) => e.id));
      const matched = matchCustomFeed({
        openEvents,
        marketsMap,
        include: customFeed.include,
        exclude: customFeed.exclude,
        nowMs,
      });
      const start = page * PAGE_SIZE;
      const slice = matched.slice(start, start + PAGE_SIZE);
      hasMore = start + PAGE_SIZE < matched.length;
      cards = slice.map((m) => {
        returnedIds.push(m.event.id);
        return buildCardView({
          event: m.event,
          markets: m.markets,
          saved: savedIds.has(m.event.id),
          reason: { kind: "custom", term: m.matchedTerm },
          matchedTerm: m.matchedTerm,
          sample,
        });
      });
    }
  } else {
    // Non-For-You tabs: simple deterministic pagination
    if (page === 0 && parsed.data.startAt) {
      const idx = openEvents.findIndex(
        (e) => e.id === parsed.data.startAt || e.slug === parsed.data.startAt,
      );
      if (idx > 0) {
        const [picked] = openEvents.splice(idx, 1);
        if (picked) openEvents.unshift(picked);
      }
    }
    const start = page * PAGE_SIZE;
    const slice = openEvents.slice(start, start + PAGE_SIZE);
    hasMore = start + PAGE_SIZE < openEvents.length;
    const marketsMap = await db.getMarketsByEventIds(slice.map((e) => e.id));
    cards = slice
      .map((event) => {
        const markets = marketsMap.get(event.id) ?? [];
        if (markets.length === 0) return null;
        returnedIds.push(event.id);
        return buildCardView({
          event,
          markets,
          saved: savedIds.has(event.id),
          reason: { kind: "popular" },
          sample,
        });
      })
      .filter((c): c is NonNullable<typeof c> => c !== null);
  }

  if (returnedIds.length > 0) {
    void db.touchHotEvents(returnedIds, new Date(nowMs).toISOString());
  }

  const nextShown = [...alreadyShown, ...returnedIds].slice(-120);
  const latestSyncs = await db.getLatestSyncRuns();
  const lastEventSync = latestSyncs.syncEvents ?? latestSyncs.seedFixtures;
  if (lastEventSync && !lastEventSync.ok) stale = true;

  const body: FeedPage = {
    cards,
    nextCursor: hasMore
      ? encodeCursor({ s: sessionId, p: page + 1, r: seed, shown: nextShown })
      : null,
    sessionId,
    stale,
    updatedAt: lastEventSync?.startedAt ?? new Date(nowMs).toISOString(),
  };

  return NextResponse.json(body, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
