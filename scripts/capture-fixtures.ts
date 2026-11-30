import "dotenv/config";
import fs from "node:fs";
import path from "node:path";

const GAMMA_BASE = process.env.GAMMA_BASE_URL ?? "https://gamma-api.polymarket.com";
const DATA_BASE = process.env.POLY_DATA_BASE_URL ?? "https://data-api.polymarket.com";
const GDELT_URL = process.env.GDELT_DOC_URL ?? "https://api.gdeltproject.org/api/v2/doc/doc";
const NEWS_MIN_INTERVAL_MS = Number(process.env.NEWS_MIN_INTERVAL_MS ?? 5000);
const TIMEOUT_MS = Number(process.env.PROVIDER_TIMEOUT_MS ?? 10000);

const TODAY = new Date().toISOString().slice(0, 10).replace(/-/g, "");
const POLY_DIR = path.join(process.cwd(), "fixtures", "polymarket");
const GDELT_DIR = path.join(process.cwd(), "fixtures", "gdelt");

fs.mkdirSync(POLY_DIR, { recursive: true });
fs.mkdirSync(GDELT_DIR, { recursive: true });

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchJson(url: string): Promise<unknown | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { "User-Agent": "SwipeMarkets/0.1 (fixture-capture)" },
    });
    if (!res.ok) {
      console.warn(`[warn] ${res.status} for ${url}`);
      return null;
    }
    return await res.json();
  } catch (err) {
    console.warn(`[warn] failed ${url}:`, err instanceof Error ? err.message : String(err));
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function saveFixture(dir: string, name: string, data: unknown): void {
  const file = path.join(dir, `${name}.${TODAY}.json`);
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
  console.log(`[saved] ${path.relative(process.cwd(), file)}`);
}

// Strip trader identity fields per R7
function stripTradeFields(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return payload;
  if (Array.isArray(payload)) {
    return payload.map((item) => stripTradeFields(item));
  }
  const obj = { ...(payload as Record<string, unknown>) };
  delete obj.proxy_wallet;
  delete obj.proxyWallet;
  delete obj.transaction_hash;
  delete obj.transactionHash;
  delete obj.name;
  delete obj.pseudonym;
  delete obj.bio;
  delete obj.profileImage;
  if (Array.isArray(obj.data)) {
    obj.data = obj.data.map((item) => stripTradeFields(item));
  }
  return obj;
}

// Strip profiles from public-search per R7
function stripSearchProfiles(payload: unknown): unknown {
  if (!payload || typeof payload !== "object") return payload;
  const obj = { ...(payload as Record<string, unknown>) };
  delete obj.profiles;
  return obj;
}

function safeParseStringArray(val: unknown): string[] {
  if (Array.isArray(val)) return val.map(String);
  if (typeof val === "string") {
    try {
      const parsed = JSON.parse(val);
      if (Array.isArray(parsed)) return parsed.map(String);
    } catch {
      return [];
    }
  }
  return [];
}

async function main() {
  console.log("Capturing Polymarket Gamma fixtures...");

  const allEvents: Record<string, unknown>[] = [];
  let cursor: string | null = null;
  for (let page = 1; page <= 3; page += 1) {
    const url = new URL(`${GAMMA_BASE}/events/keyset`);
    url.searchParams.set("closed", "false");
    url.searchParams.set("limit", "25");
    if (cursor) url.searchParams.set("after_cursor", cursor);
    const data = (await fetchJson(url.toString())) as
      | { events?: Record<string, unknown>[]; data?: Record<string, unknown>[]; next_cursor?: string }
      | Record<string, unknown>[]
      | null;
    if (!data) break;
    saveFixture(POLY_DIR, `events-keyset-page${page}`, data);

    const list = Array.isArray(data)
      ? data
      : Array.isArray(data.events)
        ? data.events
        : Array.isArray(data.data)
          ? data.data
          : [];
    allEvents.push(...list);
    cursor = !Array.isArray(data) && typeof data.next_cursor === "string" ? data.next_cursor : null;
    if (!cursor) break;
    await sleep(300);
  }

  // Fallback if /events/keyset returned empty
  if (allEvents.length === 0) {
    const fallback = await fetchJson(`${GAMMA_BASE}/events?closed=false&limit=50`);
    if (Array.isArray(fallback)) {
      saveFixture(POLY_DIR, "events-list-fallback", fallback);
      allEvents.push(...(fallback as Record<string, unknown>[]));
    }
  }

  // Capture up to 20 single events (mix of single-market, multi-market, sports, non-sports)
  const singleSample: Record<string, unknown>[] = [];
  const multi = allEvents.filter((e) => Array.isArray(e.markets) && e.markets.length > 1);
  const single = allEvents.filter((e) => Array.isArray(e.markets) && e.markets.length === 1);
  const sports = allEvents.filter((e) => Boolean(e.gameId));
  const pickedIds = new Set<string>();
  for (const pool of [sports.slice(0, 5), multi.slice(0, 8), single.slice(0, 8), allEvents]) {
    for (const ev of pool) {
      const id = String(ev.id ?? "");
      if (id && !pickedIds.has(id) && singleSample.length < 20) {
        pickedIds.add(id);
        singleSample.push(ev);
      }
    }
  }

  const capturedSingleEvents: unknown[] = [];
  for (const ev of singleSample) {
    const id = String(ev.id);
    const detail = await fetchJson(`${GAMMA_BASE}/events/${id}`);
    if (detail) capturedSingleEvents.push(detail);
    await sleep(150);
  }
  if (capturedSingleEvents.length > 0) {
    saveFixture(POLY_DIR, "single-events-sample", capturedSingleEvents);
  }

  // Tags & Sports
  const tags = await fetchJson(`${GAMMA_BASE}/tags?limit=100`);
  if (tags) saveFixture(POLY_DIR, "tags", tags);

  const sportsMeta = await fetchJson(`${GAMMA_BASE}/sports`);
  if (sportsMeta) saveFixture(POLY_DIR, "sports", sportsMeta);

  // Public search (5 terms, stripping profiles per R7)
  for (const q of ["fed", "nba", "bitcoin", "ai", "canada"]) {
    const res = await fetchJson(`${GAMMA_BASE}/public-search?q=${encodeURIComponent(q)}`);
    if (res) saveFixture(POLY_DIR, `public-search-${q}`, stripSearchProfiles(res));
    await sleep(250);
  }

  // Collect 5 token IDs and 5 condition IDs from captured events
  const tokenIds: string[] = [];
  const conditionIds: string[] = [];
  const marketIds: string[] = [];
  for (const ev of allEvents) {
    const markets = Array.isArray(ev.markets) ? (ev.markets as Record<string, unknown>[]) : [];
    for (const m of markets) {
      const mid = String(m.id ?? "");
      if (mid && marketIds.length < 10) marketIds.push(mid);
      const tids = safeParseStringArray(m.clobTokenIds);
      if (tids[0] && !tokenIds.includes(tids[0]) && tokenIds.length < 5) {
        tokenIds.push(tids[0]);
      }
      const cid = typeof m.conditionId === "string" ? m.conditionId : null;
      if (cid && !conditionIds.includes(cid) && conditionIds.length < 5) {
        conditionIds.push(cid);
      }
    }
  }

  // Batched markets by ids
  if (marketIds.length > 0) {
    const url = new URL(`${GAMMA_BASE}/markets/keyset`);
    for (const id of marketIds.slice(0, 5)) url.searchParams.append("id", id);
    const batched = await fetchJson(url.toString());
    if (batched) saveFixture(POLY_DIR, "markets-keyset-by-ids", batched);
  }

  // Price history for 5 tokens across 4 intervals
  console.log("Capturing Polymarket Data API price history & trades...");
  const historyBundle: Record<string, Record<string, unknown>> = {};
  for (const tokenId of tokenIds) {
    historyBundle[tokenId] = {};
    for (const interval of ["1d", "1w", "1m", "max"] as const) {
      const url = `${DATA_BASE}/v2/prices-history?token_id=${encodeURIComponent(tokenId)}&interval=${interval}`;
      const res = await fetchJson(url);
      if (res) historyBundle[tokenId]![interval] = res;
      await sleep(250);
    }
  }
  if (Object.keys(historyBundle).length > 0) {
    saveFixture(POLY_DIR, "prices-history-sample", historyBundle);
  }

  // Trades for 5 conditions (stripping wallet/tx hash per R7)
  const tradesBundle: Record<string, unknown> = {};
  for (const conditionId of conditionIds) {
    const url = `${DATA_BASE}/v2/trades?condition=${encodeURIComponent(conditionId)}&limit=25`;
    const res = await fetchJson(url);
    if (res) tradesBundle[conditionId] = stripTradeFields(res);
    await sleep(250);
  }
  if (Object.keys(tradesBundle).length > 0) {
    saveFixture(POLY_DIR, "trades-sample", tradesBundle);
  }

  // GDELT artlist queries (3 representative queries to stay quick while verifying fields)
  console.log("Capturing GDELT fixtures (throttled)...");
  const gdeltQueries = [
    { slug: "bank-of-canada", q: '("Bank of Canada" OR "interest rate") sourcelang:english' },
    { slug: "federal-reserve", q: '("Federal Reserve" OR "FOMC") sourcelang:english' },
    { slug: "bitcoin", q: '("Bitcoin" OR "crypto") sourcelang:english' },
  ];
  for (let i = 0; i < gdeltQueries.length; i += 1) {
    const item = gdeltQueries[i]!;
    if (i > 0) await sleep(NEWS_MIN_INTERVAL_MS);
    const url = new URL(GDELT_URL);
    url.searchParams.set("query", item.q);
    url.searchParams.set("mode", "artlist");
    url.searchParams.set("format", "json");
    url.searchParams.set("timespan", "7d");
    url.searchParams.set("maxrecords", "15");
    url.searchParams.set("sort", "hybridrel");
    const res = await fetchJson(url.toString());
    if (res) saveFixture(GDELT_DIR, `artlist-${item.slug}-7d`, res);
  }

  console.log("Fixture capture complete.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
