"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Settings } from "lucide-react";
import type { CardView, CustomFeedView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatPricePct } from "@/shared/format";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useSession } from "@/stores/session";
import { InterestsList } from "./InterestsList";
import { FeedEditorSheet } from "./FeedEditorSheet";

export function ProfileView() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const showToast = useSession((s) => s.showToast);

  const [tab, setTab] = useState<"saved" | "following" | "hidden">("saved");
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingFeed, setEditingFeed] = useState<CustomFeedView | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const feedsQuery = useQuery<{ feeds: CustomFeedView[] }>({
    queryKey: ["custom-feeds"],
    queryFn: async () => {
      const res = await fetch("/api/feeds");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { feeds: CustomFeedView[] };
    },
  });

  const savedQuery = useQuery<{ items: CardView[] }>({
    queryKey: ["saved"],
    queryFn: async () => {
      const res = await fetch("/api/saved");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { items: CardView[] };
    },
  });

  const hiddenQuery = useQuery<{
    topics: Array<{ id: string; label: string }>;
    markets: Array<{ id: string; title: string }>;
  }>({
    queryKey: ["hidden"],
    queryFn: async () => {
      const res = await fetch("/api/hidden");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as {
        topics: Array<{ id: string; label: string }>;
        markets: Array<{ id: string; title: string }>;
      };
    },
  });

  const feeds = feedsQuery.data?.feeds ?? [];
  const saved = savedQuery.data?.items ?? [];
  const hiddenTopics = hiddenQuery.data?.topics ?? [];
  const hiddenMarkets = hiddenQuery.data?.markets ?? [];

  const handleUnhide = async (type: "event" | "topic", id: string) => {
    await fetch(`/api/hidden/${type}/${encodeURIComponent(id)}`, { method: "DELETE" });
    await queryClient.invalidateQueries({ queryKey: ["hidden"] });
    await queryClient.invalidateQueries({ queryKey: ["feed"] });
    showToast({ message: "Unhidden" });
  };

  const handleClearAll = async () => {
    await fetch("/api/device", { method: "DELETE" });
    try {
      window.localStorage.clear();
      window.sessionStorage.clear();
    } catch {
      // ignore
    }
    setConfirmClear(false);
    setSettingsOpen(false);
    await queryClient.invalidateQueries();
    showToast({ message: "Device data cleared" });
  };

  return (
    <section className="mx-auto w-full max-w-[720px] px-5 pt-2 pb-8 lg:pt-4">
      {/* Top bar */}
      <header className="flex h-[52px] items-center justify-between">
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabProfile}
        </h1>
        <button
          type="button"
          aria-label="Settings"
          onClick={() => setSettingsOpen(true)}
          className="flex h-11 w-11 items-center justify-end"
          style={{ color: "var(--text)" }}
        >
          <Settings size={20} strokeWidth={1.5} />
        </button>
      </header>

      {/* Custom feeds highlight circles (§5.7) */}
      <div className="flex gap-4 overflow-x-auto py-3">
        {feeds.map((f) => (
          <div key={f.id} className="flex shrink-0 flex-col items-center gap-1.5">
            <button
              type="button"
              onClick={() => router.push(`/feed/${encodeURIComponent(f.id)}`)}
              onContextMenu={(e) => {
                e.preventDefault();
                setEditingFeed(f);
                setEditorOpen(true);
              }}
              className="flex h-[60px] w-[60px] items-center justify-center rounded-full border text-[20px] font-semibold"
              style={{
                backgroundColor: "var(--card)",
                borderColor: "var(--line)",
                color: "var(--text)",
              }}
            >
              {f.name.slice(0, 1).toUpperCase()}
            </button>
            <span
              className="max-w-[64px] truncate text-[11px]"
              style={{ color: "var(--text-2)" }}
            >
              {f.name}
            </span>
          </div>
        ))}

        <div className="flex shrink-0 flex-col items-center gap-1.5">
          <button
            type="button"
            aria-label="New feed"
            onClick={() => {
              setEditingFeed(null);
              setEditorOpen(true);
            }}
            className="flex h-[60px] w-[60px] items-center justify-center rounded-full border"
            style={{
              backgroundColor: "var(--card)",
              borderColor: "var(--line)",
              color: "var(--text)",
            }}
          >
            <Plus size={22} strokeWidth={1.5} />
          </button>
          <span className="text-[11px]" style={{ color: "var(--text-2)" }}>
            New
          </span>
        </div>
      </div>

      {/* Text tabs: Saved · Following · Hidden */}
      <div className="mt-2 flex gap-6 border-b" style={{ borderColor: "var(--line)" }}>
        {(
          [
            { id: "saved", label: `Saved ${saved.length}` },
            { id: "following", label: "Following" },
            { id: "hidden", label: "Hidden" },
          ] as const
        ).map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className="py-2.5 text-[14px] font-medium"
              style={{
                color: active ? "var(--text)" : "var(--text-2)",
                borderBottom: active ? "2px solid var(--text)" : "2px solid transparent",
              }}
            >
              {t.label}
            </button>
          );
        })}
      </div>

      {/* Saved 3-column square grid */}
      {tab === "saved" && (
        <div className="pt-3">
          {saved.length === 0 ? (
            <p className="py-10 text-center text-[15px]" style={{ color: "var(--text-2)" }}>
              No saved markets.
            </p>
          ) : (
            <div className="grid grid-cols-3 gap-0.5">
              {saved.map((item) => (
                <button
                  key={item.eventId}
                  type="button"
                  onClick={() => router.push(`/?startAt=${encodeURIComponent(item.eventId)}`)}
                  className="flex aspect-square flex-col justify-between p-2.5 text-left"
                  style={{ backgroundColor: "var(--card)" }}
                >
                  <span
                    className="line-clamp-3 text-[12px] leading-[16px]"
                    style={{ color: "var(--text)" }}
                  >
                    {item.question}
                  </span>
                  {item.outcomes[0] && (
                    <span
                      className="text-[13px] font-semibold tabular-nums"
                      style={{ color: "var(--text)" }}
                    >
                      {formatPricePct(item.outcomes[0].price)}
                    </span>
                  )}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Following */}
      {tab === "following" && <InterestsList />}

      {/* Hidden */}
      {tab === "hidden" && (
        <div className="space-y-6 py-4">
          <div>
            <h2 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Topics
            </h2>
            {hiddenTopics.length === 0 ? (
              <p className="mt-2 text-[14px]" style={{ color: "var(--text-3)" }}>
                None
              </p>
            ) : (
              <ul className="mt-2 divide-y" style={{ borderColor: "var(--line)" }}>
                {hiddenTopics.map((t) => (
                  <li
                    key={t.id}
                    className="flex h-12 items-center justify-between"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span className="text-[15px]">{t.label}</span>
                    <button
                      type="button"
                      onClick={() => void handleUnhide("topic", t.id)}
                      className="text-[13px]"
                      style={{ color: "var(--text-2)" }}
                    >
                      Unhide
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h2 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Markets
            </h2>
            {hiddenMarkets.length === 0 ? (
              <p className="mt-2 text-[14px]" style={{ color: "var(--text-3)" }}>
                None
              </p>
            ) : (
              <ul className="mt-2 divide-y" style={{ borderColor: "var(--line)" }}>
                {hiddenMarkets.map((m) => (
                  <li
                    key={m.id}
                    className="flex min-h-[48px] items-center justify-between gap-3 py-2"
                    style={{ borderColor: "var(--line)" }}
                  >
                    <span className="line-clamp-1 text-[14px]">{m.title}</span>
                    <button
                      type="button"
                      onClick={() => void handleUnhide("event", m.id)}
                      className="shrink-0 text-[13px]"
                      style={{ color: "var(--text-2)" }}
                    >
                      Unhide
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Feed editor sheet */}
      <FeedEditorSheet
        open={editorOpen}
        initialFeed={editingFeed}
        onClose={() => setEditorOpen(false)}
      />

      {/* Settings sheet (§5.7) */}
      <BottomSheet
        open={settingsOpen}
        onClose={() => {
          setSettingsOpen(false);
          setConfirmClear(false);
        }}
        title="Settings"
        initialSnap="full"
      >
        <div className="space-y-6 py-2">
          <div>
            <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              About {copy.appName}
            </h3>
            <p className="mt-2 text-[14px] leading-[20px]" style={{ color: "var(--text)" }}>
              {copy.readOnly}
            </p>
            <p className="mt-2 text-[13px] leading-[19px]" style={{ color: "var(--text-2)" }}>
              {copy.disclaimer}
            </p>
            <p className="mt-2 text-[12px]" style={{ color: "var(--text-3)" }}>
              Market data via Polymarket public APIs. News via GDELT Project.
            </p>
          </div>

          <div>
            <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Keyboard shortcuts
            </h3>
            <ul className="mt-2 space-y-1.5 text-[13px]" style={{ color: "var(--text-2)" }}>
              <li>↑ / ↓ or J / K — Previous / next market</li>
              <li>→ / L — Interested</li>
              <li>← / H — Not interested</li>
              <li>S — Save</li>
              <li>Enter / Space — Details</li>
              <li>M — Quick menu</li>
              <li>Esc — Close sheet</li>
            </ul>
          </div>

          <div>
            <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
              Data on this device
            </h3>
            {confirmClear ? (
              <div className="mt-2 space-y-3">
                <p className="text-[14px]" style={{ color: "var(--text)" }}>
                  Clear all saved markets, feeds, followed topics and history on this device?
                </p>
                <div className="flex gap-3">
                  <button
                    type="button"
                    onClick={() => void handleClearAll()}
                    className="h-10 flex-1 rounded-[10px] text-[14px] font-semibold"
                    style={{ backgroundColor: "var(--down)", color: "#fff" }}
                  >
                    Clear data
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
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
                onClick={() => setConfirmClear(true)}
                className="mt-2 text-[14px]"
                style={{ color: "var(--down)" }}
              >
                Clear data on this device
              </button>
            )}
          </div>

          <p className="text-[12px]" style={{ color: "var(--text-3)" }}>
            Version 0.1.0
          </p>
        </div>
      </BottomSheet>
    </section>
  );
}
