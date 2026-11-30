"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "lucide-react";

interface BottomSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  initialSnap?: "half" | "full";
  children: React.ReactNode;
  footer?: React.ReactNode;
}

export function BottomSheet({
  open,
  onClose,
  title,
  initialSnap = "half",
  children,
  footer,
}: BottomSheetProps) {
  const [expanded, setExpanded] = useState(initialSnap === "full");
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setExpanded(initialSnap === "full");
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, initialSnap, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center"
      role="dialog"
      aria-modal="true"
      aria-label={title ?? "Details"}
    >
      <button
        type="button"
        aria-label="Close"
        onClick={onClose}
        className="fixed inset-0 border-0 p-0"
        style={{ backgroundColor: "var(--scrim)" }}
      />
      <div
        ref={panelRef}
        className="relative z-10 flex w-full max-w-[430px] flex-col overflow-hidden rounded-t-[20px] transition-[height] duration-200"
        style={{
          backgroundColor: "var(--card)",
          height: expanded ? "94dvh" : "66dvh",
          boxShadow: "0 -12px 40px rgba(0,0,0,0.45)",
        }}
      >
        <div
          className="flex shrink-0 cursor-pointer flex-col items-center pt-2.5 pb-2"
          onClick={() => setExpanded((e) => !e)}
        >
          <div
            className="h-1 w-9 rounded-full"
            style={{ backgroundColor: "var(--text-3)" }}
          />
          {title && (
            <div className="mt-2 flex w-full items-center justify-between px-5">
              <span className="text-[15px] font-semibold" style={{ color: "var(--text)" }}>
                {title}
              </span>
              <button
                type="button"
                aria-label="Close"
                onClick={(e) => {
                  e.stopPropagation();
                  onClose();
                }}
                className="flex h-9 w-9 items-center justify-center rounded-full"
                style={{ color: "var(--text-2)" }}
              >
                <X size={20} strokeWidth={1.5} />
              </button>
            </div>
          )}
        </div>

        <div
          className="flex-1 overflow-y-auto px-5 pb-6"
          onScroll={(e) => {
            if (!expanded && e.currentTarget.scrollTop > 24) {
              setExpanded(true);
            }
          }}
        >
          {children}
        </div>

        {footer && (
          <div
            className="shrink-0 border-t px-5 py-3"
            style={{
              borderColor: "var(--line)",
              backgroundColor: "var(--card)",
              paddingBottom: "max(12px, env(safe-area-inset-bottom, 12px))",
            }}
          >
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
