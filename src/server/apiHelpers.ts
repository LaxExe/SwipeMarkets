import { NextResponse } from "next/server";
import { getDeviceIdFromRequest } from "./device";
import { checkRateLimit, rateLimitResponse, type RateLimitGroup } from "./rateLimit";
import { getDb, type DataStore } from "./db";

export async function guardRequest(
  req: Request,
  group: RateLimitGroup,
): Promise<{ deviceId: string } | { errorResponse: NextResponse }> {
  const deviceId = await getDeviceIdFromRequest(req);
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    req.headers.get("x-real-ip") ??
    null;
  const rl = checkRateLimit({ deviceId, ip, group });
  if (!rl.allowed) {
    return { errorResponse: rateLimitResponse(rl.retryAfterSeconds) };
  }
  return { deviceId };
}

export function badRequest(message: string): NextResponse {
  return NextResponse.json({ error: { code: "bad_request", message } }, { status: 400 });
}

export function notFound(message = "Not found"): NextResponse {
  return NextResponse.json({ error: { code: "not_found", message } }, { status: 404 });
}

export function getDataMode(): "live" | "fixtures" {
  return process.env.DATA_MODE === "fixtures" ? "fixtures" : "live";
}

let autoSeedPromise: Promise<void> | null = null;

export async function ensureSeededIfFixtures(db: DataStore = getDb()): Promise<void> {
  if (getDataMode() !== "fixtures") return;
  const counts = await db.getCounts();
  if (counts.events > 0) return;

  if (!autoSeedPromise) {
    autoSeedPromise = import("../../scripts/seed")
      .then((m) => m.seedFromFixtures(db))
      .then(() => undefined)
      .finally(() => {
        autoSeedPromise = null;
      });
  }
  await autoSeedPromise;
}
