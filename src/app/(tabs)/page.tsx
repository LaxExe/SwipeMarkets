import { ReelsView } from "@/features/feed/ReelsView";

export default async function ForYouPage({
  searchParams,
}: {
  searchParams: Promise<{ startAt?: string }>;
}) {
  const params = await searchParams;
  return <ReelsView tab="foryou" startAt={params.startAt} />;
}
