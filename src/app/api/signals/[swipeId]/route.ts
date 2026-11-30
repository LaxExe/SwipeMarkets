import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { guardRequest, notFound } from "@/server/apiHelpers";
import { undoSignal } from "@/server/ranking/signals";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ swipeId: string }> },
) {
  const guard = await guardRequest(request, "signals");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { swipeId } = await context.params;
  const db = getDb();
  const ok = await undoSignal(db, deviceId, swipeId);
  if (!ok) return notFound("Swipe not found or already undone");

  return NextResponse.json({ undone: true, swipeId }, { headers: { "Cache-Control": "private, no-store" } });
}
