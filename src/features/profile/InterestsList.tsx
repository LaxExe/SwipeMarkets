"use client";

import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pin, Trash2, X } from "lucide-react";
import type { InterestView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { useSession } from "@/stores/session";

function StrengthMeter({ weight }: { weight: number }) {
  if (weight < 0) {
    return (
      <span
        className="inline-flex items-center justify-center"
        style={{ color: "var(--text-3)" }}
        aria-label="Negative weight"
      >
        <X size={14} strokeWidth={1.75} />
      </span>
    );
  }
  const filled = weight >= 12 ? 4 : weight >= 6 ? 3 : weight >= 2.5 ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Strength ${filled} of 4`}>
      {[1, 2, 3, 4].map((seg) => (
        <span
          key={seg}
          className="h-2.5 w-1.5 rounded-[1px]"
          style={{
            backgroundColor: seg <= filled ? "var(--text)" : "var(--card-2)",
          }}
        />
      ))}
    </span>
  );
}

export function InterestsList() {
  const queryClient = useQueryClient();
  const showToast = useSession((s) => s.showToast);
  const [confirmReset, setConfirmReset] = useState(false);

  const query = useQuery<{ interests: InterestView[] }>({
    queryKey: ["interests"],
    queryFn: async () => {
      const res = await fetch("/api/interests");
      if (!res.ok) throw new Error("Failed to load interests");
      return (await res.json()) as { interests: InterestView[] };
    },
  });

  const interests = (query.data?.interests ?? []).filter((i) => !i.hidden);

  const mutateInterest = async (body: Record<string, unknown>) => {
    await fetch("/api/interests", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    await queryClient.invalidateQueries({ queryKey: ["interests"] });
    await queryClient.invalidateQueries({ queryKey: ["feed"] });
  };

  const handleTogglePin = (item: InterestView) => {
    void mutateInterest({ action: "pin", key: item.key, pinned: !item.pinned });
  };

  const handleRemove = (item: InterestView) => {
    void mutateInterest({ action: "remove", key: item.key });
    showToast({
      message: `Removed ${item.label}`,
      actionLabel: copy.undo,
      durationMs: 5000,
      onAction: () => {
        void mutateInterest({
          action: "upsert",
          key: item.key,
          label: item.label,
          weight: item.weight,
          pinned: item.pinned,
        });
      },
    });
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= interests.length) return;
    const item = interests[index]!;
    const neighbor = interests[targetIdx]!;
    const beyond = interests[targetIdx + direction];
    const nextWeight = beyond
      ? Number(((neighbor.weight + beyond.weight) / 2).toFixed(2))
      : Number((neighbor.weight + (direction === -1 ? 1 : -1)).toFixed(2));
    void mutateInterest({
      action: "upsert",
      key: item.key,
      label: item.label,
      weight: Math.max(-10, Math.min(20, nextWeight)),
      pinned: item.pinned,
    });
  };

  const handleReset = async () => {
    await fetch("/api/interests/reset", { method: "POST" });
    setConfirmReset(false);
    showToast({ message: "Recommendations reset" });
    await queryClient.invalidateQueries({ queryKey: ["interests"] });
    await queryClient.invalidateQueries({ queryKey: ["feed"] });
  };

  if (query.isLoading) {
    return (
      <div className="space-y-3 py-4">
        <div className="h-12 rounded" style={{ backgroundColor: "var(--card)" }} />
        <div className="h-12 rounded" style={{ backgroundColor: "var(--card)" }} />
      </div>
    );
  }

  return (
    <div className="py-2">
      {interests.length === 0 ? (
        <p className="py-8 text-center text-[15px]" style={{ color: "var(--text-2)" }}>
          No topics followed yet.
        </p>
      ) : (
        <ul className="divide-y" style={{ borderColor: "var(--line)" }}>
          {interests.map((item, idx) => (
            <li
              key={item.key}
              className="flex min-h-[56px] items-center justify-between gap-2 py-2"
              style={{ borderColor: "var(--line)" }}
            >
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <span className="truncate text-[15px]" style={{ color: "var(--text)" }}>
                  {item.label}
                </span>
                {item.pinned && (
                  <Pin size={13} style={{ color: "var(--text-2)" }} aria-label="Pinned" />
                )}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <StrengthMeter weight={item.weight} />
                <button
                  type="button"
                  aria-label={`Move ${item.label} up`}
                  disabled={idx === 0}
                  onClick={() => handleMove(idx, -1)}
                  className="flex h-8 w-8 items-center justify-center disabled:opacity-25"
                  style={{ color: "var(--text-2)" }}
                >
                  <ArrowUp size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`Move ${item.label} down`}
                  disabled={idx === interests.length - 1}
                  onClick={() => handleMove(idx, 1)}
                  className="flex h-8 w-8 items-center justify-center disabled:opacity-25"
                  style={{ color: "var(--text-2)" }}
                >
                  <ArrowDown size={15} />
                </button>
                <button
                  type="button"
                  aria-label={item.pinned ? `Unpin ${item.label}` : `Pin ${item.label}`}
                  onClick={() => handleTogglePin(item)}
                  className="flex h-8 w-8 items-center justify-center"
                  style={{ color: item.pinned ? "var(--text)" : "var(--text-3)" }}
                >
                  <Pin size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${item.label}`}
                  onClick={() => handleRemove(item)}
                  className="flex h-8 w-8 items-center justify-center"
                  style={{ color: "var(--text-2)" }}
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-6">
        {confirmReset ? (
          <div
            className="rounded-[14px] border p-4"
            style={{ backgroundColor: "var(--card)", borderColor: "var(--line)" }}
          >
            <p className="text-[14px] leading-[20px]" style={{ color: "var(--text)" }}>
              Reset recommendations? Clears followed topics, hidden topics and swipe history. Saved
              and feeds stay.
            </p>
            <div className="mt-4 flex gap-3">
              <button
                type="button"
                onClick={() => void handleReset()}
                className="h-10 flex-1 rounded-[10px] text-[14px] font-semibold"
                style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className="h-10 flex-1 rounded-[10px] border text-[14px]"
                style={{ borderColor: "var(--line)", color: "var(--text)" }}
              >
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="text-[14px]"
            style={{ color: "var(--text-2)" }}
          >
            Reset recommendations
          </button>
        )}
      </div>
    </div>
  );
}
