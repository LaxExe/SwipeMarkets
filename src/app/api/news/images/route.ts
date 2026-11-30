import { NextResponse } from "next/server";
import { guardRequest } from "@/server/apiHelpers";

/**
 * Looks up a relevant public web thumbnail URL for a topic/query via Wikimedia Commons / Wikipedia API.
 * Returns only the remote URL (never saves any image to disk or DB); client loads it via /api/img?url=...
 */
export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (q.length < 2) {
    return NextResponse.json({ images: [] }, { headers: { "Cache-Control": "no-store" } });
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);

  try {
    const api = new URL("https://en.wikipedia.org/w/api.php");
    api.searchParams.set("action", "query");
    api.searchParams.set("generator", "search");
    api.searchParams.set("gsrsearch", q);
    api.searchParams.set("gsrlimit", "6");
    api.searchParams.set("prop", "pageimages");
    api.searchParams.set("piprop", "thumbnail");
    api.searchParams.set("pithumbsize", "640");
    api.searchParams.set("format", "json");
    api.searchParams.set("origin", "*");

    const res = await fetch(api.toString(), {
      signal: controller.signal,
      headers: { "User-Agent": "SwipeMarkets/0.1 (topic-thumbnails)" },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return NextResponse.json({ images: [] }, { headers: { "Cache-Control": "no-store" } });
    }

    const data = (await res.json()) as {
      query?: { pages?: Record<string, { thumbnail?: { source?: string } }> };
    };
    const pages = Object.values(data.query?.pages ?? {});
    const images = pages
      .map((p) => p.thumbnail?.source)
      .filter((src): src is string => Boolean(src && src.startsWith("https://")))
      .slice(0, 5);

    return NextResponse.json(
      { images },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    clearTimeout(timer);
    return NextResponse.json({ images: [] }, { headers: { "Cache-Control": "no-store" } });
  }
}
