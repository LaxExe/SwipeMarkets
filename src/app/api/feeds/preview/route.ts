import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";
import { matchCustomFeed } from "@/server/search/customFeeds";

const PreviewSchema = z.object({
  include: z.array(z.string().trim().min(1).max(40)).max(10),
  exclude: z.array(z.string().trim().min(1).max(40)).max(10).default([]),
});

export async function POST(request: Request) {
  const guard = await guardRequest(request, "search");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }
  const parsed = PreviewSchema.safeParse(raw);
  if (!parsed.success) return badRequest("Invalid preview payload");

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const hiddenEvents = await db.getHiddenEventIds(deviceId);
  const openEvents = await db.listOpenEvents({ excludeEventIds: hiddenEvents });
  const marketsMap = await db.getMarketsByEventIds(openEvents.map((e) => e.id));

  const matches = matchCustomFeed({
    openEvents,
    marketsMap,
    include: parsed.data.include,
    exclude: parsed.data.exclude,
  });

  return NextResponse.json(
    {
      count: matches.length,
      sample: matches.slice(0, 5).map((m) => ({
        eventId: m.event.id,
        question: m.event.title,
        matchedTerm: m.matchedTerm,
      })),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
