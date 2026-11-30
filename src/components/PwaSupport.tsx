"use client";

import { useEffect, useState } from "react";
import { copy } from "@/shared/copy";
import { BottomSheet } from "@/components/ui/BottomSheet";

export function PwaSupport() {
  const [offline, setOffline] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // ignore SW registration failure in restricted environments
      });
    }

    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      if (e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKeyDown);

    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <>
      {offline && (
        <div
          role="status"
          className="fixed top-0 left-1/2 z-50 flex w-full max-w-[430px] -translate-x-1/2 items-center justify-between px-5 py-2 text-[12px] font-medium"
          style={{ backgroundColor: "var(--card-2)", color: "var(--warn)" }}
        >
          <span>Offline</span>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ color: "var(--text)" }}
          >
            {copy.retry}
          </button>
        </div>
      )}

      <BottomSheet
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
        title="Keyboard shortcuts"
        initialSnap="half"
      >
        <ul className="space-y-2.5 py-2 text-[14px]" style={{ color: "var(--text-2)" }}>
          <li>↑ / ↓ or J / K — Previous / next market</li>
          <li>→ / L — Interested</li>
          <li>← / H — Not interested</li>
          <li>S — Save</li>
          <li>Enter / Space — Details</li>
          <li>M — Quick menu</li>
          <li>? — Toggle shortcuts</li>
          <li>Esc — Close sheet</li>
        </ul>
      </BottomSheet>
    </>
  );
}
