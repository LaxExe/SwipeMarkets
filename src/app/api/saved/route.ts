import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, getDataMode, guardRequest, notFound } from "@/server/apiHelpers";
import { buildCardView } from "@/server/providers/polymarket/cardBuilder";

const BodySchema = z.object({ eventId: z.string().min(1).max(128) });

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const savedIds = Array.from(await db.getSavedEventIds(deviceId));
  const events = await db.getEventsByIds(savedIds);
  const marketsMap = await db.getMarketsByEventIds(events.map((e) => e.id));
  const sample = getDataMode() === "fixtures";

  const items = events
    .map((ev) => {
      const mks = marketsMap.get(ev.id) ?? [];
      if (mks.length === 0) return null;
      return buildCardView({ event: ev, markets: mks, saved: true, sample });
    })
    .filter((x): x is NonNullable<typeof x> => x !== null);

  return NextResponse.json(
    { items },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(request: Request) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }
  const parsed = BodySchema.safeParse(raw);
  if (!parsed.success) return badRequest("Invalid eventId");

  const db = getDb();
  const ev = await db.getEventById(parsed.data.eventId);
  if (!ev) return notFound("Event not found");

  await db.saveEvent(deviceId, ev.id, new Date().toISOString());
  return NextResponse.json({ ok: true }, { status: 201 });
}
