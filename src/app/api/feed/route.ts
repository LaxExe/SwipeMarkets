import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { PAGE_SIZE } from "@/shared/constants";
import type { FeedPage } from "@/shared/types";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";
import { runSyncEvents } from "@/worker/jobs/syncEvents";

const QuerySchema = z.object({
  tab: z.enum(["foryou", "sports", "custom", "saved", "explore"]).default("foryou"),
  feedId: z.string().max(64).optional(),
  cursor: z.string().max(256).optional(),
  startAt: z.string().max(128).optional(),
});

interface CursorPayload {
  s: string;
  p: number;
  r: number;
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
      return { s: parsed.s, p: parsed.p, r: parsed.r };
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
  });
  if (!parsed.success) {
    return badRequest("Invalid feed query parameters");
  }

  const db = getDb();
  await ensureSeededIfFixtures(db);

  // If live mode and DB is empty, run an initial sync (best effort)
  let stale = false;
  const counts = await db.getCounts();
  if (counts.openEvents === 0 && getDataMode() === "live") {
    const sync = await runSyncEvents({ db, maxPages: 3 });
    if (!sync.ok) stale = true;
  }

  const cursorData = decodeCursor(parsed.data.cursor);
  const sessionId = cursorData?.s ?? `s_${crypto.randomBytes(6).toString("hex")}`;
  const page = cursorData?.p ?? 0;
  const seed = cursorData?.r ?? Math.floor(Date.now() / 1000);

  const [hiddenEvents, hiddenTopics, savedIds] = await Promise.all([
    db.getHiddenEventIds(deviceId),
    db.getHiddenTopicSlugs(deviceId),
    db.getSavedEventIds(deviceId),
  ]);

  let openEvents = await db.listOpenEvents({ excludeEventIds: hiddenEvents });
  if (hiddenTopics.size > 0) {
    openEvents = openEvents.filter(
      (ev) => !ev.topics.some((t) => hiddenTopics.has(t.slug)),
    );
  }
  if (parsed.data.tab === "sports") {
    openEvents = openEvents.filter((ev) => ev.isSports);
  } else if (parsed.data.tab === "saved") {
    openEvents = openEvents.filter((ev) => savedIds.has(ev.id));
  }

  // Handle startAt on page 0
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
  const hasMore = start + PAGE_SIZE < openEvents.length;

  const eventIds = slice.map((e) => e.id);
  const marketsMap = await db.getMarketsByEventIds(eventIds);
  const sample = getDataMode() === "fixtures";

  const cards = slice
    .map((event) => {
      const markets = marketsMap.get(event.id) ?? [];
      if (markets.length === 0) return null;
      return buildCardView({
        event,
        markets,
        saved: savedIds.has(event.id),
        reason: { kind: "popular" },
        sample,
      });
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  if (eventIds.length > 0) {
    void db.touchHotEvents(eventIds, new Date().toISOString());
  }

  const latestSyncs = await db.getLatestSyncRuns();
  const lastEventSync = latestSyncs.syncEvents ?? latestSyncs.seedFixtures;
  if (lastEventSync && !lastEventSync.ok) stale = true;

  const body: FeedPage = {
    cards,
    nextCursor: hasMore ? encodeCursor({ s: sessionId, p: page + 1, r: seed }) : null,
    sessionId,
    stale,
    updatedAt: lastEventSync?.startedAt ?? new Date().toISOString(),
  };

  return NextResponse.json(body, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
