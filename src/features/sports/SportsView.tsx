"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import type { CardView } from "@/shared/types";
import { copy } from "@/shared/copy";
import { formatPricePct, formatVolume } from "@/shared/format";

interface SportGame extends CardView {
  league: string;
  gameStartAt: string | null;
  when: "live" | "today" | "upcoming";
  marketCount: number;
}

const WHEN_TABS = [
  { id: "live", label: "Live" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
] as const;

export function SportsView() {
  const router = useRouter();
  const [league, setLeague] = useState("all");
  const [when, setWhen] = useState<"live" | "today" | "upcoming">("upcoming");
  const tz =
    typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      : "UTC";

  const leaguesQuery = useQuery<{ leagues: Array<{ slug: string; label: string; count: number }> }>({
    queryKey: ["sports-leagues"],
    queryFn: async () => {
      const res = await fetch("/api/sports/leagues");
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { leagues: Array<{ slug: string; label: string; count: number }> };
    },
  });

  const gamesQuery = useQuery<{ games: SportGame[] }>({
    queryKey: ["sports-games", league, when, tz],
    queryFn: async () => {
      const params = new URLSearchParams({ league, when, tz });
      const res = await fetch(`/api/sports?${params.toString()}`);
      if (!res.ok) throw new Error("Failed");
      return (await res.json()) as { games: SportGame[] };
    },
  });

  const leagues = leaguesQuery.data?.leagues ?? [];
  const games = gamesQuery.data?.games ?? [];

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col pb-8 lg:pt-4">
      {/* Top bar */}
      <header className="flex h-[52px] items-center justify-between px-5">
        <h1 className="text-[22px] font-semibold leading-[28px] tracking-[-0.015em]">
          {copy.tabSports}
        </h1>
        <button
          type="button"
          aria-label="Open sports in swipe view"
          onClick={() => router.push("/?tab=sports")}
          className="flex h-11 w-11 items-center justify-end"
          style={{ color: "var(--text)" }}
        >
          <Layers size={20} strokeWidth={1.5} />
        </button>
      </header>

      {/* League text tabs */}
      <div
        className="flex gap-5 overflow-x-auto border-b px-5"
        style={{ borderColor: "var(--line)" }}
      >
        <button
          type="button"
          onClick={() => setLeague("all")}
          className="shrink-0 py-2.5 text-[14px] font-medium"
          style={{
            color: league === "all" ? "var(--text)" : "var(--text-2)",
            borderBottom: league === "all" ? "2px solid var(--text)" : "2px solid transparent",
          }}
        >
          All
        </button>
        {leagues.map((l) => {
          const active = l.slug === league;
          return (
            <button
              key={l.slug}
              type="button"
              onClick={() => setLeague(l.slug)}
              className="shrink-0 py-2.5 text-[14px] font-medium"
              style={{
                color: active ? "var(--text)" : "var(--text-2)",
                borderBottom: active ? "2px solid var(--text)" : "2px solid transparent",
              }}
            >
              {l.label}
            </button>
          );
        })}
      </div>

      {/* Live / Today / Upcoming segmented control */}
      <div className="px-5 pt-3">
        <div
          className="grid grid-cols-3 rounded-[10px] p-1"
          style={{ backgroundColor: "var(--card)" }}
        >
          {WHEN_TABS.map((t) => {
            const active = t.id === when;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setWhen(t.id)}
                className="h-9 rounded-[8px] text-[13px] font-medium"
                style={{
                  backgroundColor: active ? "var(--text)" : "transparent",
                  color: active ? "var(--bg)" : "var(--text-2)",
                }}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex justify-end">
          <span
            className="text-[11px] font-medium uppercase tracking-[0.06em]"
            style={{ color: "var(--text-3)" }}
          >
            {copy.marketPrice}
          </span>
        </div>
      </div>

      {/* Games list */}
      <div className="divide-y px-5" style={{ borderColor: "var(--line)" }}>
        {gamesQuery.isLoading ? (
          <div className="space-y-3 py-4">
            <div className="h-24 rounded-[14px]" style={{ backgroundColor: "var(--card)" }} />
            <div className="h-24 rounded-[14px]" style={{ backgroundColor: "var(--card)" }} />
          </div>
        ) : games.length === 0 ? (
          <p className="py-12 text-center text-[15px]" style={{ color: "var(--text-2)" }}>
            {copy.noMatches}
          </p>
        ) : (
          games.map((g) => (
            <div key={g.eventId} className="py-4" style={{ borderColor: "var(--line)" }}>
              <div className="flex items-center gap-2 text-[13px]" style={{ color: "var(--text-2)" }}>
                {g.when === "live" && (
                  <span
                    className="inline-block h-1.5 w-1.5 rounded-full"
                    style={{ backgroundColor: "var(--down)" }}
                    aria-hidden="true"
                  />
                )}
                <span>
                  {g.when === "live" ? "Live · " : ""}
                  {g.league}
                </span>
              </div>

              <button
                type="button"
                onClick={() => router.push(`/?startAt=${encodeURIComponent(g.eventId)}`)}
                className="mt-2 block w-full text-left"
              >
                <div className="space-y-1.5">
                  {g.outcomes.slice(0, 2).map((o) => (
                    <div
                      key={`${o.marketId}-${o.label}`}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <span className="truncate text-[17px]" style={{ color: "var(--text)" }}>
                        {o.label}
                      </span>
                      <span
                        className="shrink-0 text-[17px] font-semibold tabular-nums"
                        style={{ color: "var(--text)" }}
                      >
                        {formatPricePct(o.price)}
                      </span>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[13px] tabular-nums" style={{ color: "var(--text-2)" }}>
                  {g.gameStartAt
                    ? new Date(g.gameStartAt).toLocaleTimeString([], {
                        hour: "numeric",
                        minute: "2-digit",
                      })
                    : "Time TBA"}
                  {" · "}
                  {formatVolume(g.volume24h)}
                  {g.marketCount > 1 ? ` · +${g.marketCount - 1} markets` : ""}
                </p>
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}
