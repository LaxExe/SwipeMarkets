import { handleSchedule } from "@vercel/schedules";
import { runSyncEvents } from "@/worker/jobs/syncEvents";

export const POST = handleSchedule(async (metadata) => {
  await runSyncEvents({ owner: `vercel-schedule-${metadata.executionId}` });
});
