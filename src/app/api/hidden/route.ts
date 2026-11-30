import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";

const BodySchema = z.object({
  targetType: z.enum(["event", "topic"]),
  targetId: z.string().min(1).max(128),
});

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  const all = await db.listHidden(deviceId);
  const eventIds = all.filter((h) => h.targetType === "event").map((h) => h.targetId);
  const events = await db.getEventsByIds(eventIds);
  const eventMap = new Map(events.map((e) => [e.id, e]));

  return NextResponse.json(
    {
      topics: all
        .filter((h) => h.targetType === "topic")
        .map((h) => ({ id: h.targetId, label: h.targetId.replace(/-/g, " ") })),
      markets: all
        .filter((h) => h.targetType === "event")
        .map((h) => ({
          id: h.targetId,
          title: eventMap.get(h.targetId)?.title ?? h.targetId,
        })),
    },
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
  if (!parsed.success) return badRequest("Invalid hidden payload");

  await getDb().addHidden({
    deviceId,
    targetType: parsed.data.targetType,
    targetId: parsed.data.targetId,
    createdAt: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true }, { status: 201 });
}
