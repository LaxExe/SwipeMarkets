import { getDb, type DataStore } from "@/server/db";
import { logger } from "@/server/logger";
import { getHostBucket } from "./rateLimiter";

export interface ProviderFetchOptions {
  /** Return cached response if newer than freshMs without hitting the network. */
  freshMs?: number;
  /** Maximum age of stale cache allowed on provider error (default 24h). */
  maxStaleMs?: number;
  /** Override timeout in ms. */
  timeoutMs?: number;
  /** Skip retry backoff delay in tests. */
  baseBackoffMs?: number;
  /** Optional custom DataStore (for tests). */
  db?: DataStore;
  /** Optional custom fetch implementation (for tests). */
  fetchImpl?: typeof fetch;
}

export interface ProviderFetchResult<T = unknown> {
  data: T;
  status: number;
  stale: boolean;
  cacheHit: boolean;
  fetchedAt: string;
}

interface CircuitState {
  failures: number;
  openUntil: number;
}

const CIRCUIT_FAILURE_THRESHOLD = 5;
const CIRCUIT_OPEN_MS = 60_000;
const circuits = new Map<string, CircuitState>();

function getCircuit(host: string): CircuitState {
  let state = circuits.get(host);
  if (!state) {
    state = { failures: 0, openUntil: 0 };
    circuits.set(host, state);
  }
  return state;
}

export function getCircuitStates(): Record<string, { circuitOpen: boolean; failures: number }> {
  const now = Date.now();
  const out: Record<string, { circuitOpen: boolean; failures: number }> = {};
  for (const [host, state] of circuits.entries()) {
    out[host] = {
      circuitOpen: state.openUntil > now,
      failures: state.failures,
    };
  }
  return out;
}

export function resetCircuitsForTest(): void {
  circuits.clear();
}

export function buildCacheKey(
  baseUrl: string,
  path: string,
  params?: URLSearchParams | Record<string, string | string[] | number | boolean | undefined>,
): { url: URL; host: string; cacheKey: string } {
  const normalizedBase = baseUrl.replace(/\/+$/, "");
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);

  const pairs: Array<[string, string]> = [];
  if (params instanceof URLSearchParams) {
    for (const [k, v] of params.entries()) {
      pairs.push([k, v]);
    }
  } else if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v === undefined) continue;
      if (Array.isArray(v)) {
        for (const item of v) pairs.push([k, String(item)]);
      } else {
        pairs.push([k, String(v)]);
      }
    }
  }
  pairs.sort(([ka, va], [kb, vb]) => ka.localeCompare(kb) || va.localeCompare(vb));
  for (const [k, v] of pairs) {
    url.searchParams.append(k, v);
  }

  return {
    url,
    host: url.host,
    cacheKey: `${url.host}${url.pathname}?${url.searchParams.toString()}`,
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

export async function providerFetch<T = unknown>(
  baseUrl: string,
  path: string,
  params?: URLSearchParams | Record<string, string | string[] | number | boolean | undefined>,
  opts: ProviderFetchOptions = {},
): Promise<ProviderFetchResult<T>> {
  const db = opts.db ?? getDb();
  const fetchFn = opts.fetchImpl ?? fetch;
  const timeoutMs = opts.timeoutMs ?? Number(process.env.PROVIDER_TIMEOUT_MS ?? 8000);
  const maxStaleMs = opts.maxStaleMs ?? 24 * 60 * 60 * 1000;
  const baseBackoffMs = opts.baseBackoffMs ?? 500;
  const { url, host, cacheKey } = buildCacheKey(baseUrl, path, params);
  const startedAt = Date.now();

  const cached = await db.getProviderCache(cacheKey);
  if (cached && opts.freshMs && Date.now() - Date.parse(cached.fetchedAt) <= opts.freshMs) {
    logger.debug({ host, path, status: cached.status, ms: Date.now() - startedAt, cacheHit: true, retries: 0 }, "provider cache hit");
    return {
      data: JSON.parse(cached.body) as T,
      status: cached.status,
      stale: false,
      cacheHit: true,
      fetchedAt: cached.fetchedAt,
    };
  }

  const circuit = getCircuit(host);
  const serveStaleOrThrow = (err: Error): ProviderFetchResult<T> => {
    if (cached && Date.now() - Date.parse(cached.fetchedAt) <= maxStaleMs) {
      logger.warn(
        { host, path, err: err.message, staleFetchedAt: cached.fetchedAt },
        "serving stale provider cache",
      );
      return {
        data: JSON.parse(cached.body) as T,
        status: cached.status,
        stale: true,
        cacheHit: true,
        fetchedAt: cached.fetchedAt,
      };
    }
    throw err;
  };

  if (circuit.openUntil > Date.now()) {
    return serveStaleOrThrow(new Error(`Circuit open for ${host}`));
  }

  const publicBase = process.env.PUBLIC_BASE_URL ?? "http://localhost:3000";
  const userAgent = `SwipeMarkets/0.1 (+${publicBase})`;

  let lastError: Error = new Error("Unknown provider error");
  let retries = 0;

  for (let attempt = 0; attempt <= 2; attempt += 1) {
    retries = attempt;
    if (attempt > 0) {
      const jitter = Math.floor(Math.random() * 250);
      await sleep(baseBackoffMs * Math.pow(2, attempt - 1) + jitter);
    }

    await getHostBucket(host).acquire();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetchFn(url.toString(), {
        signal: controller.signal,
        headers: {
          "User-Agent": userAgent,
          Accept: "application/json",
        },
      });
      clearTimeout(timer);

      if (res.ok) {
        const text = await res.text();
        const parsed = JSON.parse(text) as T;
        const fetchedAt = new Date().toISOString();
        circuit.failures = 0;
        circuit.openUntil = 0;

        await db.setProviderCache({
          key: cacheKey,
          body: text,
          status: res.status,
          fetchedAt,
        });

        logger.info(
          { host, path, status: res.status, ms: Date.now() - startedAt, cacheHit: false, retries },
          "provider fetch ok",
        );

        return {
          data: parsed,
          status: res.status,
          stale: false,
          cacheHit: false,
          fetchedAt,
        };
      }

      lastError = new Error(`Provider ${host}${path} returned HTTP ${res.status}`);
      const retryable = res.status === 429 || res.status >= 500;
      if (!retryable) {
        logger.warn(
          { host, path, status: res.status, ms: Date.now() - startedAt, cacheHit: false, retries },
          "provider non-retryable 4xx",
        );
        break;
      }
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err : new Error(String(err));
    }
  }

  circuit.failures += 1;
  if (circuit.failures >= CIRCUIT_FAILURE_THRESHOLD) {
    circuit.openUntil = Date.now() + CIRCUIT_OPEN_MS;
    logger.error({ host, failures: circuit.failures }, "provider circuit opened");
  }

  logger.warn(
    { host, path, ms: Date.now() - startedAt, cacheHit: false, retries, err: lastError.message },
    "provider fetch failed",
  );
  return serveStaleOrThrow(lastError);
}
