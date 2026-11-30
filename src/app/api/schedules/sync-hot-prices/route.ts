import { handleSchedule } from "@vercel/schedules";
import { runSyncHotPrices } from "@/worker/jobs/syncHotPrices";

export const POST = handleSchedule(async (metadata) => {
  await runSyncHotPrices({ owner: `vercel-schedule-${metadata.executionId}` });
});
