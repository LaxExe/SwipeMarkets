import { copy } from "@/shared/copy";

export default function ProfilePage() {
  return (
    <section className="px-5 pt-4">
      <header className="flex h-[52px] items-center">
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabProfile}
        </h1>
      </header>
    </section>
  );
}
