"use client";

import { create } from "zustand";
import type { CardView } from "@/shared/types";

export interface ToastState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  secondaryLabel?: string;
  onSecondary?: () => void;
  durationMs: number;
}

export interface UndoItem {
  swipeId: string;
  card: CardView;
  index: number;
}

interface SessionStore {
  sessionId: string;
  toast: ToastState | null;
  undoItem: UndoItem | null;
  detailEventId: string | null;
  widened: boolean;
  showToast: (t: Omit<ToastState, "id" | "durationMs"> & { durationMs?: number }) => void;
  clearToast: () => void;
  setUndoItem: (item: UndoItem | null) => void;
  setDetailEventId: (id: string | null) => void;
  setWidened: (widened: boolean) => void;
}

function getOrCreateSessionId(): string {
  if (typeof window === "undefined") return "s_ssr";
  try {
    const existing = window.sessionStorage.getItem("sm.session.v1");
    if (existing) return existing;
    const fresh = `s_${Math.random().toString(36).slice(2, 10)}`;
    window.sessionStorage.setItem("sm.session.v1", fresh);
    return fresh;
  } catch {
    return `s_${Math.random().toString(36).slice(2, 10)}`;
  }
}

let toastSeq = 0;

export const useSession = create<SessionStore>((set) => ({
  sessionId: getOrCreateSessionId(),
  toast: null,
  undoItem: null,
  detailEventId: null,
  widened: false,
  showToast: (t) => {
    toastSeq += 1;
    set({
      toast: {
        id: toastSeq,
        message: t.message,
        actionLabel: t.actionLabel,
        onAction: t.onAction,
        secondaryLabel: t.secondaryLabel,
        onSecondary: t.onSecondary,
        durationMs: t.durationMs ?? 4000,
      },
    });
  },
  clearToast: () => set({ toast: null }),
  setUndoItem: (undoItem) => set({ undoItem }),
  setDetailEventId: (detailEventId) => set({ detailEventId }),
  setWidened: (widened) => set({ widened }),
}));
