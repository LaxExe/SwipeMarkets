"use client";

import { useState } from "react";
import type { CardView, FeedReason } from "@/shared/types";
import { copy } from "@/shared/copy";
import { BottomSheet } from "@/components/ui/BottomSheet";

function formatReason(reason: FeedReason): string {
  switch (reason.kind) {
    case "interest":
      return `You follow ${reason.topic}`;
    case "explore":
      return "Popular outside your topics";
    case "new":
      return "New market";
    case "custom":
      return `Matches '${reason.term}'`;
    default:
      return "Popular today";
  }
}

export function QuickMenuSheet({
  card,
  open,
  onClose,
  onNotInterested,
  onHideTopic,
  onFollowTopics,
  onShare,
}: {
  card: CardView | null;
  open: boolean;
  onClose: () => void;
  onNotInterested: () => void;
  onHideTopic: (slug: string, label: string) => void;
  onFollowTopics: () => void;
  onShare: () => void;
}) {
  const [confirmTopic, setConfirmTopic] = useState<{ slug: string; label: string } | null>(null);
  const [showWhy, setShowWhy] = useState(false);

  if (!card) return null;
  const topTopic = card.topics[0];

  const handleClose = () => {
    setConfirmTopic(null);
    setShowWhy(false);
    onClose();
  };

  return (
    <BottomSheet open={open} onClose={handleClose} initialSnap="half">
      {confirmTopic ? (
        <div className="py-4">
          <p className="text-[17px] font-semibold" style={{ color: "var(--text)" }}>
            {copy.showLessPrompt(confirmTopic.label)}
          </p>
          <div className="mt-6 flex gap-3">
            <button
              type="button"
              onClick={() => {
                onHideTopic(confirmTopic.slug, confirmTopic.label);
                handleClose();
              }}
              className="h-12 flex-1 rounded-[10px] text-[15px] font-semibold"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Yes
            </button>
            <button
              type="button"
              onClick={() => setConfirmTopic(null)}
              className="h-12 flex-1 rounded-[10px] border text-[15px]"
              style={{
                backgroundColor: "var(--card-2)",
                borderColor: "var(--line)",
                color: "var(--text)",
              }}
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--line)" }}>
          <button
            type="button"
            onClick={() => {
              onNotInterested();
              handleClose();
            }}
            className="flex h-14 w-full items-center text-left text-[15px]"
            style={{ color: "var(--text)" }}
          >
            {copy.notInterested}
          </button>

          {topTopic && (
            <button
              type="button"
              onClick={() => setConfirmTopic(topTopic)}
              className="flex h-14 w-full items-center text-left text-[15px]"
              style={{ color: "var(--text)", borderColor: "var(--line)" }}
            >
              Less about {topTopic.label}
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowWhy((v) => !v)}
            className="flex min-h-[56px] w-full flex-col justify-center py-2 text-left text-[15px]"
            style={{ color: "var(--text)", borderColor: "var(--line)" }}
          >
            <span>Why this market?</span>
            {showWhy && (
              <span className="mt-1 text-[13px]" style={{ color: "var(--text-2)" }}>
                {formatReason(card.reason)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              handleClose();
              onFollowTopics();
            }}
            className="flex h-14 w-full items-center text-left text-[15px]"
            style={{ color: "var(--text)", borderColor: "var(--line)" }}
          >
            Follow topics…
          </button>

          <button
            type="button"
            onClick={() => {
              onShare();
              handleClose();
            }}
            className="flex h-14 w-full items-center text-left text-[15px]"
            style={{ color: "var(--text)", borderColor: "var(--line)" }}
          >
            {copy.share}
          </button>
        </div>
      )}
    </BottomSheet>
  );
}
