import { handleSchedule } from "@vercel/schedules";
import { runSyncTags } from "@/worker/jobs/syncTags";

export const POST = handleSchedule(async (metadata) => {
  await runSyncTags({ owner: `vercel-schedule-${metadata.executionId}` });
});
