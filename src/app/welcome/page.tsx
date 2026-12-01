"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { CATEGORIES, type Category } from "@/shared/types";
import { copy } from "@/shared/copy";
import { CategoryIcon } from "@/components/ui/CategoryIcon";

export default function WelcomePage() {
  const router = useRouter();
  const [picked, setPicked] = useState<Category[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const toggle = (cat: Category) => {
    setPicked((prev) =>
      prev.includes(cat) ? prev.filter((c) => c !== cat) : [...prev, cat],
    );
  };

  const submit = async (skipped: boolean) => {
    setSubmitting(true);
    try {
      await fetch("/api/onboarding", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ categories: skipped ? [] : picked, skipped }),
      });
      router.replace("/feed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="mx-auto flex min-h-[100dvh] w-full max-w-[430px] flex-col justify-between px-5 pt-10 pb-8"
      style={{ backgroundColor: "var(--bg)" }}
    >
      <div>
        <p
          className="text-[15px] font-semibold tracking-[-0.01em]"
          style={{ color: "var(--text-2)" }}
        >
          {copy.appName}
        </p>

        <h1
          className="mt-6 text-[30px] font-semibold leading-[34px] tracking-[-0.022em]"
          style={{ color: "var(--text)" }}
        >
          What do you follow?
        </h1>
        <p className="mt-1.5 text-[15px] leading-[21px]" style={{ color: "var(--text-2)" }}>
          Pick three or more.
        </p>

        <ul className="mt-6 divide-y" style={{ borderColor: "var(--line)" }}>
          {CATEGORIES.map((cat) => {
            const selected = picked.includes(cat);
            return (
              <li key={cat} style={{ borderColor: "var(--line)" }}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  onClick={() => toggle(cat)}
                  className="flex h-14 w-full items-center justify-between text-left"
                >
                  <span className="flex items-center gap-3.5">
                    <span style={{ color: "var(--text-2)" }}>
                      <CategoryIcon category={cat} size={20} />
                    </span>
                    <span className="text-[17px]" style={{ color: "var(--text)" }}>
                      {cat}
                    </span>
                  </span>
                  <span
                    className="flex h-6 w-6 items-center justify-center rounded-full border"
                    style={{
                      backgroundColor: selected ? "var(--text)" : "transparent",
                      borderColor: selected ? "var(--text)" : "var(--text-3)",
                      color: "var(--bg)",
                    }}
                  >
                    {selected && <Check size={14} strokeWidth={2.5} aria-hidden="true" />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <button
          type="button"
          disabled={picked.length < 3 || submitting}
          onClick={() => void submit(false)}
          className="h-12 w-full rounded-[10px] text-[15px] font-semibold disabled:opacity-35"
          style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
        >
          Continue
        </button>
        <button
          type="button"
          disabled={submitting}
          onClick={() => void submit(true)}
          className="h-10 px-4 text-[15px]"
          style={{ color: "var(--text-2)" }}
        >
          Skip
        </button>
      </div>
    </div>
  );
}
