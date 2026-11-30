import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";
import { computeTrendingTopics } from "@/server/search/search";

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const openEvents = await db.listOpenEvents({ limit: 400 });
  const topics = computeTrendingTopics(openEvents, 12);

  return NextResponse.json(
    { topics },
    { headers: { "Cache-Control": "private, max-age=120" } },
  );
}
