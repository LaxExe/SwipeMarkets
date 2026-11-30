"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Compass, Home, Newspaper, Trophy, UserCircle } from "lucide-react";
import { copy } from "@/shared/copy";

const TABS = [
  { href: "/", label: copy.tabForYou, icon: Home },
  { href: "/explore", label: copy.tabExplore, icon: Compass },
  { href: "/news", label: copy.tabNews, icon: Newspaper },
  { href: "/sports", label: copy.tabSports, icon: Trophy },
  { href: "/profile", label: copy.tabProfile, icon: UserCircle },
] as const;

export function TabBar() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 z-30 flex w-full max-w-[430px] -translate-x-1/2 items-center justify-around border-t"
      style={{
        backgroundColor: "var(--bg)",
        borderColor: "var(--line)",
        height: "calc(56px + env(safe-area-inset-bottom, 0px))",
        paddingBottom: "env(safe-area-inset-bottom, 0px)",
      }}
    >
      {TABS.map(({ href, label, icon: Icon }) => {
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
  );
}
