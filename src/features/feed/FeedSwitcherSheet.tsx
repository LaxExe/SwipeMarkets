"use client";

import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import type { CustomFeedView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { BottomSheet } from "@/components/ui/BottomSheet";

export function FeedSwitcherSheet({
  open,
  activeTab,
  activeFeedId,
  onClose,
  onNewFeed,
}: {
  open: boolean;
  activeTab?: string;
  activeFeedId?: string;
  onClose: () => void;
  onNewFeed: () => void;
}) {
  const router = useRouter();
  const feedsQuery = useQuery<{ feeds: CustomFeedView[] }>({
    queryKey: ["custom-feeds"],
    queryFn: async () => {
      const res = await fetch("/api/feeds");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { feeds: CustomFeedView[] };
    },
    enabled: open,
  });

  const feeds = feedsQuery.data?.feeds ?? [];

  return (
    <BottomSheet open={open} onClose={onClose} title="Feeds" initialSnap="half">
      <div className="divide-y" style={{ borderColor: "var(--line)" }}>
        <button
          type="button"
          onClick={() => {
            onClose();
            router.push("/");
          }}
          className="flex h-14 w-full items-center justify-between text-left text-[15px]"
          style={{ color: "var(--text)" }}
        >
          <span>{copy.tabForYou}</span>
          {!activeFeedId && activeTab !== "trending" && <Check size={16} />}
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            router.push("/trending");
          }}
          className="flex h-14 w-full items-center justify-between text-left text-[15px]"
          style={{ color: "var(--text)", borderColor: "var(--line)" }}
        >
          <span>Top &amp; Trending</span>
          {activeTab === "trending" && <Check size={16} />}
        </button>

        {feeds.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              onClose();
              router.push(`/feed/${encodeURIComponent(f.id)}`);
            }}
            className="flex h-14 w-full items-center justify-between text-left text-[15px]"
            style={{ color: "var(--text)", borderColor: "var(--line)" }}
          >
            <span className="truncate">{f.name}</span>
            {activeFeedId === f.id && <Check size={16} />}
          </button>
        ))}

        <button
          type="button"
          onClick={() => {
            onClose();
            onNewFeed();
          }}
          className="flex h-14 w-full items-center text-left text-[15px]"
          style={{ color: "var(--text-2)", borderColor: "var(--line)" }}
        >
          New feed
        </button>

        <button
          type="button"
          onClick={() => {
            onClose();
            router.push("/profile");
          }}
          className="flex h-14 w-full items-center text-left text-[15px]"
          style={{ color: "var(--text-2)", borderColor: "var(--line)" }}
        >
          Edit feeds
        </button>
      </div>
    </BottomSheet>
  );
}
