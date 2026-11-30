import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { badRequest, guardRequest } from "@/server/apiHelpers";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ type: string; id: string }> },
) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const { type, id } = await context.params;
  if (type !== "event" && type !== "topic") {
    return badRequest("Type must be event or topic");
  }

  const db = getDb();
  await db.removeHidden(deviceId, type, id);
  if (type === "topic") {
    await db.deleteInterest(deviceId, `topic:${id}`);
  }
  return NextResponse.json({ ok: true });
}
