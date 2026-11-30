import { SampleDataBadge } from "@/components/SampleDataBadge";
import { TabBar } from "@/components/TabBar";

export default function TabsLayout({ children }: { children: React.ReactNode }) {
  const isFixtures = process.env.DATA_MODE === "fixtures";

  return (
    <div
      className="mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col"
      style={{ backgroundColor: "var(--bg)" }}
    >
      {isFixtures && (
        <div
          className="flex items-center px-5 pt-2"
          style={{ paddingTop: "max(8px, env(safe-area-inset-top, 8px))" }}
        >
          <SampleDataBadge show={isFixtures} />
        </div>
      )}
      <main className="flex-1 pb-[72px]">{children}</main>
      <TabBar />
    </div>
  );
}
