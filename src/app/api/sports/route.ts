import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";
import { classifySportsWhen } from "@/server/search/search";

const QuerySchema = z.object({
  league: z.string().max(64).optional(),
  when: z.enum(["all", "live", "today", "upcoming"]).default("all"),
  tz: z.string().max(64).default("UTC"),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const url = new URL(request.url);
  const parsed = QuerySchema.safeParse({
    league: url.searchParams.get("league") ?? undefined,
    when: url.searchParams.get("when") ?? "all",
    tz: url.searchParams.get("tz") ?? "UTC",
  });
  if (!parsed.success) return badRequest("Invalid sports query");

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const [hiddenEvents, savedIds] = await Promise.all([
    db.getHiddenEventIds(deviceId),
    db.getSavedEventIds(deviceId),
  ]);

  const openEvents = await db.listOpenEvents({ excludeEventIds: hiddenEvents });
  // Strictly sports events only, open & unresolved (§5.6)
  let sportsEvents = openEvents.filter((e) => e.isSports && e.active && !e.closed);

  if (parsed.data.league && parsed.data.league !== "all") {
    const lg = parsed.data.league.toLowerCase();
    sportsEvents = sportsEvents.filter(
      (e) =>
        e.league?.toLowerCase() === lg ||
        e.topics.some((t) => t.slug === lg),
    );
  }

  const nowMs = Date.now();
  const classified = sportsEvents.map((e) => ({
    event: e,
    when: classifySportsWhen(e, nowMs, parsed.data.tz),
  }));

  const filtered =
    parsed.data.when === "all"
      ? classified
      : classified.filter((x) => x.when === parsed.data.when);

  filtered.sort((a, b) => {
    if (parsed.data.when === "live") {
      return b.event.volume24h - a.event.volume24h;
    }
    const ta = a.event.gameStartAt ? Date.parse(a.event.gameStartAt) : Number.MAX_SAFE_INTEGER;
    const tb = b.event.gameStartAt ? Date.parse(b.event.gameStartAt) : Number.MAX_SAFE_INTEGER;
    return ta - tb || b.event.volume24h - a.event.volume24h;
  });

  const marketsMap = await db.getMarketsByEventIds(filtered.map((f) => f.event.id));
  const sample = getDataMode() === "fixtures";

  const games = filtered
    .map(({ event, when }) => {
      const mks = marketsMap.get(event.id) ?? [];
      if (mks.length === 0) return null;
      const card = buildCardView({
        event,
        markets: mks,
        saved: savedIds.has(event.id),
        sample,
      });
      return {
        ...card,
        league: event.league ?? event.topics[0]?.label ?? "Sports",
        gameStartAt: event.gameStartAt,
        teams: event.teams,
        when,
        marketCount: mks.length,
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return NextResponse.json(
    { games },
    { headers: { "Cache-Control": "private, max-age=30" } },
  );
}
