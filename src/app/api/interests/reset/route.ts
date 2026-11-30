import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { guardRequest } from "@/server/apiHelpers";

export async function POST(request: Request) {
  const guard = await guardRequest(request, "writes");
  if ("errorResponse" in guard) return guard.errorResponse;
  const { deviceId } = guard;

  const db = getDb();
  await db.resetRecommendations(deviceId);

  return NextResponse.json(
    { ok: true },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
