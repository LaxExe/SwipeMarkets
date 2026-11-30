import { ExploreView } from "@/features/explore/ExploreView";

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const params = await searchParams;
  return <ExploreView initialQuery={params.q ?? ""} />;
}
