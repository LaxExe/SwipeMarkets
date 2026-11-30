import { NewsFeed } from "@/features/news/NewsFeed";

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{ topic?: string }>;
}) {
  const params = await searchParams;
  return <NewsFeed initialTopic={params.topic ?? ""} />;
}
