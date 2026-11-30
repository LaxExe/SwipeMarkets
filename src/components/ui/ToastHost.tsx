"use client";

import { useEffect } from "react";
import { useSession } from "@/stores/session";

export function ToastHost() {
  const toast = useSession((s) => s.toast);
  const clearToast = useSession((s) => s.clearToast);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      clearToast();
    }, toast.durationMs);
    return () => clearTimeout(timer);
  }, [toast, clearToast]);

  return (
    <div
      aria-live="polite"
      aria-atomic="true"
      className="pointer-events-none fixed bottom-[76px] left-1/2 z-50 flex w-full max-w-[390px] -translate-x-1/2 justify-center px-5"
    >
      {toast && (
        <div
          className="pointer-events-auto flex w-full items-center justify-between gap-3 rounded-[10px] border px-4 py-3 text-[15px]"
          style={{
            backgroundColor: "var(--card-2)",
            borderColor: "var(--line)",
            color: "var(--text)",
          }}
        >
          <span className="truncate">{toast.message}</span>
          <div className="flex shrink-0 items-center gap-3">
            {toast.secondaryLabel && (
              <button
                type="button"
                onClick={() => {
                  toast.onSecondary?.();
                  clearToast();
                }}
                className="text-[14px] font-medium"
                style={{ color: "var(--text-2)" }}
              >
                {toast.secondaryLabel}
              </button>
            )}
            {toast.actionLabel && (
              <button
                type="button"
                onClick={() => {
                  toast.onAction?.();
                  clearToast();
                }}
                className="text-[14px] font-semibold"
                style={{ color: "var(--text)" }}
              >
                {toast.actionLabel}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
