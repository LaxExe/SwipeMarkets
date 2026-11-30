import { handleSchedule } from "@vercel/schedules";
import { runCleanup } from "@/worker/jobs/cleanup";

export const POST = handleSchedule(async (metadata) => {
  await runCleanup({ owner: `vercel-schedule-${metadata.executionId}` });
});
