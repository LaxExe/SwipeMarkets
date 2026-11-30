"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import type { CustomFeedView } from "@/shared/types";
import { BottomSheet } from "@/components/ui/BottomSheet";
import { useSession } from "@/stores/session";

export function FeedEditorSheet({
  open,
  initialFeed,
  onClose,
}: {
  open: boolean;
  initialFeed?: CustomFeedView | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const showToast = useSession((s) => s.showToast);

  const [name, setName] = useState("");
  const [include, setInclude] = useState<string[]>([]);
  const [exclude, setExclude] = useState<string[]>([]);
  const [incInput, setIncInput] = useState("");
  const [excInput, setExcInput] = useState("");
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setName(initialFeed?.name ?? "");
    setInclude(initialFeed?.include ?? []);
    setExclude(initialFeed?.exclude ?? []);
    setIncInput("");
    setExcInput("");
    setPreviewCount(null);
  }, [open, initialFeed]);

  useEffect(() => {
    if (!open || include.length === 0) {
      setPreviewCount(null);
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/feeds/preview", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ include, exclude }),
        });
        if (res.ok) {
          const data = (await res.json()) as { count: number };
          setPreviewCount(data.count);
        }
      } catch {
        // ignore
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [open, include, exclude]);

  const commitChip = (
    raw: string,
    list: string[],
    setList: (v: string[]) => void,
    clear: () => void,
  ) => {
    const cleaned = raw.replace(/,/g, "").trim();
    if (cleaned.length < 2 || cleaned.length > 40 || list.length >= 10) return;
    if (!list.some((x) => x.toLowerCase() === cleaned.toLowerCase())) {
      setList([...list, cleaned]);
    }
    clear();
  };

  const handleSave = async () => {
    const finalInclude = incInput.trim().length >= 2 ? [...include, incInput.trim()] : include;
    const finalExclude = excInput.trim().length >= 2 ? [...exclude, excInput.trim()] : exclude;
    if (!name.trim() || finalInclude.length === 0) return;

    setSaving(true);
    try {
      const url = initialFeed ? `/api/feeds/${encodeURIComponent(initialFeed.id)}` : "/api/feeds";
      const method = initialFeed ? "PATCH" : "POST";
      const res = await fetch(url, {
        method,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          include: finalInclude.slice(0, 10),
          exclude: finalExclude.slice(0, 10),
        }),
      });
      if (res.ok) {
        showToast({ message: "Feed saved" });
        await queryClient.invalidateQueries({ queryKey: ["custom-feeds"] });
        onClose();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!initialFeed) return;
    await fetch(`/api/feeds/${encodeURIComponent(initialFeed.id)}`, { method: "DELETE" });
    showToast({ message: "Feed deleted" });
    await queryClient.invalidateQueries({ queryKey: ["custom-feeds"] });
    onClose();
  };

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={initialFeed ? "Edit feed" : "New feed"}
      initialSnap="full"
      footer={
        <div className="flex items-center justify-between gap-3">
          <span className="text-[13px]" style={{ color: "var(--text-2)" }}>
            {previewCount === null
              ? "Add terms to preview"
              : previewCount === 0
                ? "No matches. Try broader words."
                : `${previewCount} markets`}
          </span>
          <div className="flex items-center gap-3">
            {initialFeed && (
              <button
                type="button"
                onClick={() => void handleDelete()}
                className="text-[14px]"
                style={{ color: "var(--down)" }}
              >
                Delete
              </button>
            )}
            <button
              type="button"
              disabled={!name.trim() || (include.length === 0 && incInput.trim().length < 2) || saving}
              onClick={() => void handleSave()}
              className="h-10 rounded-[10px] px-5 text-[14px] font-semibold disabled:opacity-35"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Save
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-5 py-2">
        <div>
          <label className="block text-[13px]" style={{ color: "var(--text-2)" }}>
            Name
          </label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={60}
            placeholder="F1 + Bank of Canada"
            className="mt-1.5 h-11 w-full rounded-[10px] border px-3 text-[15px]"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--line)",
              color: "var(--text)",
            }}
          />
        </div>

        <div>
          <label className="block text-[13px]" style={{ color: "var(--text-2)" }}>
            Include
          </label>
          <div
            className="mt-1.5 flex flex-wrap items-center gap-2 rounded-[10px] border p-2.5"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)" }}
          >
            {include.map((term) => (
              <span
                key={term}
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px]"
                style={{ backgroundColor: "var(--card-2)", color: "var(--text)" }}
              >
                {term}
                <button
                  type="button"
                  aria-label={`Remove ${term}`}
                  onClick={() => setInclude(include.filter((x) => x !== term))}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={incInput}
              onChange={(e) => setIncInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  commitChip(incInput, include, setInclude, () => setIncInput(""));
                }
              }}
              onBlur={() => commitChip(incInput, include, setInclude, () => setIncInput(""))}
              placeholder="Add term…"
              className="min-w-[120px] flex-1 bg-transparent text-[15px] outline-none"
              style={{ color: "var(--text)" }}
            />
          </div>
        </div>

        <div>
          <label className="block text-[13px]" style={{ color: "var(--text-2)" }}>
            Exclude
          </label>
          <div
            className="mt-1.5 flex flex-wrap items-center gap-2 rounded-[10px] border p-2.5"
            style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)" }}
          >
            {exclude.map((term) => (
              <span
                key={term}
                className="inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[13px]"
                style={{ backgroundColor: "var(--card-2)", color: "var(--text)" }}
              >
                {term}
                <button
                  type="button"
                  aria-label={`Remove ${term}`}
                  onClick={() => setExclude(exclude.filter((x) => x !== term))}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            <input
              type="text"
              value={excInput}
              onChange={(e) => setExcInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === ",") {
                  e.preventDefault();
                  commitChip(excInput, exclude, setExclude, () => setExcInput(""));
                }
              }}
              onBlur={() => commitChip(excInput, exclude, setExclude, () => setExcInput(""))}
              placeholder="Add excluded term…"
              className="min-w-[120px] flex-1 bg-transparent text-[15px] outline-none"
              style={{ color: "var(--text)" }}
            />
          </div>
        </div>
      </div>
    </BottomSheet>
  );
}
