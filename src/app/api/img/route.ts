import { NextResponse } from "next/server";
import { badRequest, guardRequest } from "@/server/apiHelpers";
import { canonicalizeUrl } from "@/server/matching/headlines";

const MAX_BYTES = 4 * 1024 * 1024; // 4 MB safety cap

/**
 * Pass-through streaming image proxy.
 * Never writes images to disk or database; forwards bytes directly with Cache-Control: no-store.
 */
export async function GET(request: Request) {
  const guard = await guardRequest(request, "reads");
  if ("errorResponse" in guard) return guard.errorResponse;

  const url = new URL(request.url);
  const raw = url.searchParams.get("url") ?? "";
  const canon = canonicalizeUrl(raw);
  if (!canon) return badRequest("Invalid image URL");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(canon.url, {
      signal: controller.signal,
      redirect: "follow",
      headers: {
        "User-Agent": "SwipeMarkets/0.1 (image-proxy)",
        Accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
      },
    });
    clearTimeout(timer);

    if (!res.ok) {
      return new NextResponse(null, { status: 404 });
    }

    const contentType = res.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("image/")) {
      return new NextResponse(null, { status: 415 });
    }

    const contentLength = Number(res.headers.get("content-length") ?? "0");
    if (contentLength > MAX_BYTES) {
      return new NextResponse(null, { status: 413 });
    }

    const bytes = await res.arrayBuffer();
    if (bytes.byteLength > MAX_BYTES) {
      return new NextResponse(null, { status: 413 });
    }

    return new NextResponse(bytes, {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    clearTimeout(timer);
    return new NextResponse(null, { status: 502 });
  }
}
