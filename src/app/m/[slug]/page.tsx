import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getDb } from "@/server/db";
import { ensureSeededIfFixtures } from "@/server/apiHelpers";
import { ReelsView } from "@/features/feed/ReelsView";
import { TabBar } from "@/components/TabBar";
import { copy } from "@/shared/copy";

const allowIndexing = process.env.ALLOW_INDEXING === "true";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const db = getDb();
  await ensureSeededIfFixtures(db);
  const event = (await db.getEventBySlug(slug)) ?? (await db.getEventById(slug));
  if (!event) {
    return { title: copy.appName, robots: { index: false, follow: false } };
  }
  return {
    title: `${event.title} · ${copy.appName}`,
    description: copy.disclaimer,
    robots: allowIndexing ? { index: true, follow: true } : { index: false, follow: false },
  };
}

export default async function ShareMarketPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const db = getDb();
  await ensureSeededIfFixtures(db);

  const event = (await db.getEventBySlug(slug)) ?? (await db.getEventById(slug));
  if (!event) notFound();

  return (
    <div
      className="mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <main className="flex-1 pb-[56px]">
        <ReelsView tab="foryou" startAt={event.id} />
      </main>
      <TabBar />
    </div>
  );
}
