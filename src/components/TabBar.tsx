"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Flame, Home, Newspaper, Trophy, UserCircle } from "lucide-react";
import { copy } from "@/shared/copy";
import { SampleDataBadge } from "@/components/SampleDataBadge";
import { ThemeToggleButton } from "@/components/ThemeToggle";

const DESKTOP_TABS = [
  { href: "/", label: copy.tabForYou, icon: Home },
  { href: "/trending", label: "Top & Trending", icon: Flame },
  { href: "/explore", label: copy.tabExplore, icon: Compass },
  { href: "/news", label: copy.tabNews, icon: Newspaper },
  { href: "/sports", label: copy.tabSports, icon: Trophy },
  { href: "/profile", label: copy.tabProfile, icon: UserCircle },
] as const;

const MOBILE_TABS = [
  { href: "/", label: copy.tabForYou, icon: Home },
  { href: "/explore", label: copy.tabExplore, icon: Compass },
  { href: "/news", label: copy.tabNews, icon: Newspaper },
  { href: "/sports", label: copy.tabSports, icon: Trophy },
  { href: "/profile", label: copy.tabProfile, icon: UserCircle },
] as const;

export function TabBar({ isFixtures = false }: { isFixtures?: boolean }) {
  const pathname = usePathname();

  return (
    <>
      {/* Desktop Left Navigation Rail (>= 1024px) */}
      <aside
        aria-label="Primary navigation"
        className="fixed top-0 bottom-0 left-0 z-30 hidden w-[216px] flex-col justify-between border-r px-4 py-6 lg:flex"
        style={{ backgroundColor: "var(--bg)", borderColor: "var(--line)" }}
      >
        <div>
          <div className="mb-7 flex items-center justify-between px-3">
            <Link
              href="/"
              className="text-[16px] font-semibold tracking-[-0.015em]"
              style={{ color: "var(--text)" }}
            >
              {copy.appName}
            </Link>
          </div>

          <nav className="space-y-1">
            {DESKTOP_TABS.map(({ href, label, icon: Icon }) => {
              const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className="flex h-11 items-center gap-3.5 rounded-[10px] px-3 text-[15px] transition-colors"
                  style={{
                    backgroundColor: active ? "var(--card-2)" : "transparent",
                    color: active ? "var(--text)" : "var(--text-2)",
                    fontWeight: active ? 600 : 400,
                  }}
                >
                  <Icon size={20} strokeWidth={active ? 2 : 1.5} aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3">
          <ThemeToggleButton />
          <div className="space-y-2 px-3">
            {isFixtures && <SampleDataBadge show />}
            <p className="text-[11px] leading-[15px]" style={{ color: "var(--text-3)" }}>
              {copy.footer}
            </p>
          </div>
        </div>
      </aside>

      {/* Mobile Bottom Tab Bar (< 1024px) */}
      <nav
        aria-label="Primary navigation"
        className="fixed right-0 bottom-0 left-0 z-30 flex items-center justify-around border-t lg:hidden"
        style={{
          backgroundColor: "var(--bg)",
          borderColor: "var(--line)",
          height: "calc(56px + env(safe-area-inset-bottom, 0px))",
          paddingBottom: "env(safe-area-inset-bottom, 0px)",
        }}
      >
        {MOBILE_TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className="flex min-h-[44px] min-w-[44px] flex-col items-center justify-center gap-1 px-2"
              style={{ color: active ? "var(--text)" : "var(--text-2)" }}
            >
              <Icon size={22} strokeWidth={active ? 2 : 1.5} aria-hidden="true" />
              <span className="text-[10px] font-medium leading-[12px] tracking-[0.01em]">
                {label}
              </span>
            </Link>
          );
        })}
      </nav>
    </>
  );
}
