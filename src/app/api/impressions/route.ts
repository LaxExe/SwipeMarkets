import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";

const ImpressionsBodySchema = z.object({
  sessionId: z.string().min(1).max(128),
  items: z
    .array(
      z.object({
        eventId: z.string().min(1).max(128),
        slotType: z.enum(["ranked", "explore", "new", "custom"]).default("ranked"),
        seenAt: z.string().optional(),
      }),
    )
    .min(1)
    .max(50),
});

export async function POST(request: Request) {
  const guard = await guardRequest(request, "signals");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return badRequest("Invalid JSON body");
  }

  const parsed = ImpressionsBodySchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest("Invalid impressions payload");
  }

  const nowIso = new Date().toISOString();
  const db = getDb();
  await db.recordImpressions(
    parsed.data.items.map((item) => ({
      deviceId,
      eventId: item.eventId,
      sessionId: parsed.data.sessionId,
      slotType: item.slotType,
      seenAt: item.seenAt && !Number.isNaN(Date.parse(item.seenAt)) ? item.seenAt : nowIso,
    })),
  );

  return NextResponse.json(
    { recorded: parsed.data.items.length },
    { status: 201, headers: { "Cache-Control": "private, no-store" } },
  );
}
