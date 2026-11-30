import { copy } from "@/shared/copy";

export default function ForYouPage() {
  return (
    <section className="px-5 pt-4">
      <header className="flex h-[52px] items-center justify-between">
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabForYou}
        </h1>
      </header>
      <p className="mt-4 text-[13px] leading-[18px]" style={{ color: "var(--text-2)" }}>
        {copy.footer}
      </p>
    </section>
  );
}
