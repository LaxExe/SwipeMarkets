import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { badRequest, ensureSeededIfFixtures, guardRequest, notFound } from "@/server/apiHelpers";
import { recordSignal } from "@/server/ranking/signals";

const SignalBodySchema = z.object({
  eventId: z.string().min(1).max(128),
  type: z.enum([
    "add_interest",
    "save",
    "swipe_right",
    "open_article",
    "dwell",
    "swipe_left",
    "unsave",
  ]),
  sessionId: z.string().min(1).max(128),
  topics: z.array(z.string().min(1).max(80)).max(10).optional(),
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

  const parsed = SignalBodySchema.safeParse(raw);
  if (!parsed.success) {
    return badRequest("Invalid signal payload");
  }

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const result = await recordSignal(db, deviceId, parsed.data);
  if (!result) return notFound("Event not found");

  return NextResponse.json(result, {
    status: 201,
    headers: { "Cache-Control": "private, no-store" },
  });
}
