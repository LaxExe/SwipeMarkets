import { SampleDataBadge } from "@/components/SampleDataBadge";
import { TabBar } from "@/components/TabBar";

export default function TabsLayout({ children }: { children: React.ReactNode }) {
  const isFixtures = process.env.DATA_MODE === "fixtures";

  return (
    <div
      className="flex min-h-[100dvh] w-full flex-col lg:pl-[216px]"
      style={{ backgroundColor: "var(--bg-desktop)" }}
    >
      {isFixtures && (
        <div
          className="flex items-center px-5 pt-2 lg:hidden"
          style={{
            backgroundColor: "var(--bg)",
            paddingTop: "max(8px, env(safe-area-inset-top, 8px))",
          }}
        >
          <SampleDataBadge show={isFixtures} />
        </div>
      )}
      <main className="flex-1 pb-[56px] lg:pb-0">{children}</main>
      <TabBar isFixtures={isFixtures} />
    </div>
  );
}
