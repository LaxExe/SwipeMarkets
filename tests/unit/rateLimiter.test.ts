import { describe, expect, it } from "vitest";
import { TokenBucket } from "@/server/http/rateLimiter";

describe("TokenBucket per-host rate limiter", () => {
  it("never exceeds 100 requests per 10s across 1,000 simulated calls", async () => {
    let now = 1_000_000;
    const grants: number[] = [];

    const bucket = new TokenBucket(
      { capacity: 100, windowMs: 10_000 },
      () => now,
      async (ms) => {
        now += ms;
      },
    );

    for (let i = 0; i < 1000; i += 1) {
      await bucket.acquire();
      grants.push(now);
    }

    expect(grants).toHaveLength(1000);
    // Sliding window check: no 10s window contains > 100 grants
    let left = 0;
    for (let right = 0; right < grants.length; right += 1) {
      while (grants[right]! - grants[left]! >= 10_000) {
        left += 1;
      }
      expect(right - left + 1).toBeLessThanOrEqual(100);
    }
  });

  it("enforces at least 5s between GDELT requests", async () => {
    let now = 1_000_000;
    const grants: number[] = [];

    const bucket = new TokenBucket(
      { capacity: 1, windowMs: 5_000, minIntervalMs: 5_000 },
      () => now,
      async (ms) => {
        now += ms;
      },
    );

    for (let i = 0; i < 10; i += 1) {
      await bucket.acquire();
      grants.push(now);
    }

    for (let i = 1; i < grants.length; i += 1) {
      expect(grants[i]! - grants[i - 1]!).toBeGreaterThanOrEqual(5_000);
    }
  });
});
