import { ReelsView } from "@/features/feed/ReelsView";

export default async function CustomFeedPage({
  params,
}: {
  params: Promise<{ feedId: string }>;
}) {
  const { feedId } = await params;
  return <ReelsView tab="custom" feedId={feedId} title="Custom feed" />;
}
