export interface BucketConfig {
  capacity: number;
  windowMs: number;
  minIntervalMs?: number;
}

export class TokenBucket {
  private timestamps: number[] = [];
  private lastGrantAt = -Infinity;
  private queue: Promise<void> = Promise.resolve();

  constructor(
    private readonly config: BucketConfig,
    private readonly nowFn: () => number = () => Date.now(),
    private readonly sleepFn: (ms: number) => Promise<void> = (ms) =>
      new Promise((r) => setTimeout(r, ms)),
  ) {}

  async acquire(): Promise<void> {
    const task = this.queue.then(() => this.acquireInternal());
    this.queue = task.catch(() => {});
    return task;
  }

  private async acquireInternal(): Promise<void> {
    while (true) {
      const now = this.nowFn();
      const cutoff = now - this.config.windowMs;
      while (this.timestamps.length > 0 && this.timestamps[0]! <= cutoff) {
        this.timestamps.shift();
      }

      let waitMs = 0;
      if (this.config.minIntervalMs && this.lastGrantAt !== -Infinity) {
        const sinceLast = now - this.lastGrantAt;
        if (sinceLast < this.config.minIntervalMs) {
          waitMs = Math.max(waitMs, this.config.minIntervalMs - sinceLast);
        }
      }

      if (this.timestamps.length >= this.config.capacity) {
        const oldest = this.timestamps[0]!;
        waitMs = Math.max(waitMs, oldest + this.config.windowMs - now + 1);
      }

      if (waitMs <= 0) {
        this.timestamps.push(now);
        this.lastGrantAt = now;
        return;
      }

      await this.sleepFn(waitMs);
    }
  }
}

const DEFAULT_HOST_BUCKETS: Record<string, BucketConfig> = {
  "gamma-api.polymarket.com": { capacity: 100, windowMs: 10_000 },
  "data-api.polymarket.com": { capacity: 60, windowMs: 10_000 },
  "clob.polymarket.com": { capacity: 60, windowMs: 10_000 },
  "api.gdeltproject.org": {
    capacity: 1,
    windowMs: 5_000,
    minIntervalMs: Number(process.env.NEWS_MIN_INTERVAL_MS ?? 5000),
  },
};

const buckets = new Map<string, TokenBucket>();

export function getHostBucket(host: string): TokenBucket {
  let bucket = buckets.get(host);
  if (!bucket) {
    const cfg = DEFAULT_HOST_BUCKETS[host] ?? { capacity: 60, windowMs: 10_000 };
    bucket = new TokenBucket(cfg);
    buckets.set(host, bucket);
  }
  return bucket;
}

export function resetHostBucketsForTest(): void {
  buckets.clear();
}
