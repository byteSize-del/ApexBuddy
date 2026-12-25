"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isNavActive, NAV_ITEMS } from "./Sidebar";

/** Compact bottom tab bar for phones / tablets (sidebar takes over at lg). */
export function MobileNav() {
  const pathname = usePathname();
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[#0e1013]/98 pb-[env(safe-area-inset-bottom)] lg:hidden"
      aria-label="Dashboard sections"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-7">
        {NAV_ITEMS.map((item) => {
          const active = isNavActive(pathname, item);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                prefetch={true}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex flex-col items-center gap-1 px-0.5 pb-2.5 pt-3 text-[9px] font-medium transition min-[420px]:text-[10px]",
                  active ? "text-volt" : "text-muted hover:text-ink",
                )}
              >
                {active && (
                  <span className="absolute left-1/2 top-0 h-[2px] w-8 -translate-x-1/2 rounded-b-full bg-volt shadow-[0_0_10px_rgba(255,176,0,0.9)]" />
                )}
                <Icon className="h-[18px] w-[18px]" />
                <span className="truncate">{item.shortLabel}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
