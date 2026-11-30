import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { guardRequest } from "@/server/apiHelpers";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ eventId: string }> },
) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { eventId } = await context.params;
  await getDb().unsaveEvent(deviceId, eventId);
  return NextResponse.json({ ok: true });
}
