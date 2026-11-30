"use client";

import { useState } from "react";
import type { Headline } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatRelativeTime } from "@/shared/format";

function domainInitials(domain: string): string {
  const host = domain.replace(/^www\./, "");
  const parts = host.split(".");
  const main = parts[0] ?? "N";
  return main.slice(0, 2).toUpperCase();
}

export function HeadlinesSection({
  eventId,
  headlines,
  terms,
  loading,
  stale,
  onOpenArticle,
  onTermsUpdated,
}: {
  eventId: string;
  headlines: Headline[];
  terms: string[];
  loading: boolean;
  stale?: boolean;
  onOpenArticle: () => void;
  onTermsUpdated: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(terms.join(", "));
  const [saving, setSaving] = useState(false);

  const saveTerms = async () => {
    const nextTerms = draft
      .split(",")
      .map((s) => s.trim())
      .filter((s) => s.length >= 2)
      .slice(0, 4);
    if (nextTerms.length === 0) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/events/${encodeURIComponent(eventId)}/news-terms`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ terms: nextTerms }),
      });
      if (res.ok) {
        setEditing(false);
        onTermsUpdated();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[13px] font-semibold" style={{ color: "var(--text-2)" }}>
          News
        </h3>
        {!editing && (
          <button
            type="button"
            onClick={() => {
              setDraft(terms.join(", "));
              setEditing(true);
            }}
            className="text-[13px]"
            style={{ color: "var(--text-2)" }}
          >
            {copy.editTerms}
          </button>
        )}
      </div>

      {editing && (
        <div
          className="mb-3 rounded-[10px] border p-3"
          style={{ backgroundColor: "var(--card-2)", borderColor: "var(--line)" }}
        >
          <input
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            aria-label="Search terms"
            placeholder="Comma-separated terms"
            className="h-10 w-full rounded-[8px] border px-3 text-[14px]"
            style={{
              backgroundColor: "var(--bg)",
              borderColor: "var(--line)",
              color: "var(--text)",
            }}
          />
          <div className="mt-2.5 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setEditing(false)}
              className="text-[13px]"
              style={{ color: "var(--text-2)" }}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void saveTerms()}
              className="rounded-[8px] px-3 py-1.5 text-[13px] font-semibold"
              style={{ backgroundColor: "var(--text)", color: "var(--bg)" }}
            >
              Save
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="space-y-2.5">
          <div className="h-10 rounded" style={{ backgroundColor: "var(--card-2)" }} />
          <div className="h-10 rounded" style={{ backgroundColor: "var(--card-2)" }} />
        </div>
      ) : headlines.length === 0 ? (
        <div className="flex items-center justify-between py-2">
          <p className="text-[14px]" style={{ color: "var(--text-2)" }}>
            {stale ? "News unavailable" : copy.noHeadlines}
          </p>
        </div>
      ) : (
        <div className="divide-y" style={{ borderColor: "var(--line)" }}>
          {headlines.map((h) => (
            <a
              key={h.url}
              href={h.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              onClick={onOpenArticle}
              className="flex items-start gap-3 py-3"
              style={{ borderColor: "var(--line)" }}
            >
              <span
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold"
                style={{ backgroundColor: "var(--card-2)", color: "var(--text)" }}
                aria-hidden="true"
              >
                {domainInitials(h.domain)}
              </span>
              <span className="min-w-0 flex-1">
                <span
                  className="line-clamp-2 block text-[15px] leading-[20px]"
                  style={{ color: "var(--text)" }}
                >
                  {h.title}
                </span>
                <span className="mt-0.5 block text-[13px]" style={{ color: "var(--text-2)" }}>
                  {h.domain} · {formatRelativeTime(h.publishedAt)}
                </span>
              </span>
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
