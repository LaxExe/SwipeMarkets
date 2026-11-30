import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures, guardRequest } from "@/server/apiHelpers";

export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const db = getDb();
  await ensureSeededIfFixtures(db);

  const openEvents = await db.listOpenEvents();
  const sportsEvents = openEvents.filter((e) => e.isSports && e.active && !e.closed);

  const counts = new Map<string, { slug: string; label: string; count: number }>();
  for (const ev of sportsEvents) {
    const slug = (ev.league ?? ev.topics[0]?.slug ?? "sports").toLowerCase();
    const label = ev.topics.find((t) => t.slug === slug)?.label ?? slug.toUpperCase();
    const prev = counts.get(slug);
    if (prev) prev.count += 1;
    else counts.set(slug, { slug, label, count: 1 });
  }

  const leagues = Array.from(counts.values())
    .filter((l) => l.count >= 1)
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  return NextResponse.json(
    { leagues },
    { headers: { "Cache-Control": "private, max-age=120" } },
  );
}
