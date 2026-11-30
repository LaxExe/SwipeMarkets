import { beforeEach, describe, expect, it } from "vitest";
import { LocalDataStore } from "@/server/db/local";
import { providerFetch, resetCircuitsForTest } from "@/server/http/providerFetch";
import { resetHostBucketsForTest } from "@/server/http/rateLimiter";

describe("providerFetch stale-on-error and circuit breaker", () => {
  beforeEach(() => {
    resetCircuitsForTest();
    resetHostBucketsForTest();
  });

  it("caches successful responses and returns stale cache when network fails", async () => {
    const db = new LocalDataStore(null);

    const okFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ hello: "world" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });

    const first = await providerFetch<{ hello: string }>(
      "https://gamma-api.polymarket.com",
      "/events/keyset",
      { closed: "false" },
      { db, fetchImpl: okFetch, baseBackoffMs: 1 },
    );
    expect(first.stale).toBe(false);
    expect(first.cacheHit).toBe(false);
    expect(first.data.hello).toBe("world");

    // Simulate provider 500s
    const failFetch: typeof fetch = async () => new Response("server error", { status: 500 });
    const fallback = await providerFetch<{ hello: string }>(
      "https://gamma-api.polymarket.com",
      "/events/keyset",
      { closed: "false" },
      { db, fetchImpl: failFetch, baseBackoffMs: 1 },
    );
    expect(fallback.stale).toBe(true);
    expect(fallback.cacheHit).toBe(true);
    expect(fallback.data.hello).toBe("world");
    expect(fallback.fetchedAt).toBe(first.fetchedAt);
  });

  it("does not retry non-429 4xx responses", async () => {
    const db = new LocalDataStore(null);
    let calls = 0;
    const notFoundFetch: typeof fetch = async () => {
      calls += 1;
      return new Response("not found", { status: 404 });
    };

    await expect(
      providerFetch(
        "https://gamma-api.polymarket.com",
        "/events/does-not-exist",
        undefined,
        { db, fetchImpl: notFoundFetch, baseBackoffMs: 1 },
      ),
    ).rejects.toThrow(/404/);
    expect(calls).toBe(1);
  });
});
