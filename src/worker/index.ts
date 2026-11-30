import "dotenv/config";
import { logger } from "@/server/logger";
import { runSyncEvents } from "./jobs/syncEvents";
import { runSyncHotPrices } from "./jobs/syncHotPrices";
import { runSyncTags } from "./jobs/syncTags";
import { runCleanup } from "./jobs/cleanup";

function withJitter(baseMs: number, jitterMs: number): number {
  return baseMs + Math.floor((Math.random() * 2 - 1) * jitterMs);
}

async function main() {
  if (process.env.DATA_MODE === "fixtures") {
    logger.info("DATA_MODE=fixtures; worker idle (run pnpm db:seed to load fixtures)");
    return;
  }

  logger.info("Starting local SwipeMarkets sync worker");

  // Initial boot sync
  await runSyncTags();
  await runSyncEvents();

  const scheduleLoop = (name: string, baseMs: number, jitterMs: number, fn: () => Promise<unknown>) => {
    const tick = async () => {
      try {
        await fn();
      } catch (err) {
        logger.error({ job: name, err }, "worker job threw");
      } finally {
        setTimeout(tick, withJitter(baseMs, jitterMs));
      }
    };
    setTimeout(tick, withJitter(baseMs, jitterMs));
  };

  scheduleLoop("syncEvents", 5 * 60 * 1000, 20_000, () => runSyncEvents());
  scheduleLoop("syncHotPrices", 30_000, 3_000, () => runSyncHotPrices());
  scheduleLoop("syncTags", 6 * 60 * 60 * 1000, 60_000, () => runSyncTags());
  scheduleLoop("cleanup", 24 * 60 * 60 * 1000, 120_000, () => runCleanup());
}

main().catch((err) => {
  logger.error({ err }, "worker fatal error");
  process.exit(1);
});
