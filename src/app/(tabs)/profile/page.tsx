import Link from "next/link";
import { copy } from "@/shared/copy";
import { InterestsList } from "@/features/profile/InterestsList";

export default function ProfilePage() {
  return (
    <section className="px-5 pt-2">
      <header className="flex h-[52px] items-center justify-between">
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabProfile}
        </h1>
        <Link href="/welcome" className="text-[13px]" style={{ color: "var(--text-2)" }}>
          Categories
        </Link>
      </header>

      <div className="border-b" style={{ borderColor: "var(--line)" }}>
        <span
          className="inline-block py-2.5 text-[14px] font-medium"
          style={{ color: "var(--text)", borderBottom: "2px solid var(--text)" }}
        >
          Following
        </span>
      </div>

      <InterestsList />

      <p className="mt-8 pb-4 text-[11px] leading-[15px]" style={{ color: "var(--text-3)" }}>
        {copy.disclaimer}
      </p>
    </section>
  );
}
