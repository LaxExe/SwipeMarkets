import { ReelsView } from "@/features/feed/ReelsView";
import { copy } from "@/shared/copy";

export default async function ExploreReelPage({
  searchParams,
}: {
  searchParams: Promise<{ start?: string; q?: string }>;
}) {
  const params = await searchParams;
  return (
    <ReelsView
      tab="explore"
      startAt={params.start}
      title={params.q ? params.q : copy.tabExplore}
    />
  );
}
