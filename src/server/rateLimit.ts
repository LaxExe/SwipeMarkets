import { NextResponse } from "next/server";

export type RateLimitGroup = "reads" | "signals" | "search" | "writes";

const LIMITS_PER_MIN: Record<RateLimitGroup, number> = {
  reads: 120,
  signals: 90,
  search: 30,
  writes: 60,
};

const IP_LIMIT_PER_MIN = 600;
const WINDOW_MS = 60_000;

interface Bucket {
  count: number;
  resetAt: number;
}

const deviceBuckets = new Map<string, Bucket>();
const ipBuckets = new Map<string, Bucket>();

function consume(map: Map<string, Bucket>, key: string, limit: number, now: number): {
  allowed: boolean;
  retryAfterSeconds: number;
} {
  let bucket = map.get(key);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    map.set(key, bucket);
  }
  if (bucket.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }
  bucket.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}

export function checkRateLimit(opts: {
  deviceId: string;
  ip?: string | null;
  group: RateLimitGroup;
  now?: number;
}): { allowed: boolean; retryAfterSeconds: number } {
  const now = opts.now ?? Date.now();
  const deviceKey = `${opts.group}:${opts.deviceId}`;
  const devResult = consume(deviceBuckets, deviceKey, LIMITS_PER_MIN[opts.group], now);
  if (!devResult.allowed) return devResult;

  if (opts.ip) {
    const ipResult = consume(ipBuckets, opts.ip, IP_LIMIT_PER_MIN, now);
    if (!ipResult.allowed) return ipResult;
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

export function rateLimitResponse(retryAfterSeconds: number): NextResponse {
  return NextResponse.json(
    { error: { code: "rate_limited", message: "Too many requests" } },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSeconds) },
    },
  );
}

export function resetRateLimitsForTest(): void {
  deviceBuckets.clear();
  ipBuckets.clear();
}
