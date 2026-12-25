"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Coins,
  LayoutDashboard,
  ListMusic,
  LogOut,
  MessageSquare,
  MonitorPlay,
  ScrollText,
  Settings,
} from "lucide-react";
import { Logo } from "@/components/brand/Logo";
import { ChannelAvatar } from "@/components/ui/ChannelAvatar";
import { CopyButton } from "@/components/ui/CopyButton";
import { useOverlayUrl } from "@/hooks/useOverlayUrl";
import { resolveAvatarSrc } from "@/lib/avatar";
import { LEGAL_DOCS } from "@/lib/legal";
import { cn } from "@/lib/utils";
import { useDashboard } from "./DashboardProvider";

export interface NavItem {
  href: string;
  label: string;
  shortLabel: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/dashboard", label: "Overview / Live Deck", shortLabel: "Deck", icon: LayoutDashboard, exact: true },
  { href: "/dashboard/commands", label: "Commands", shortLabel: "Pads", icon: ListMusic },
  { href: "/dashboard/bot", label: "Chat Bot", shortLabel: "Bot", icon: MessageSquare },
  { href: "/dashboard/points", label: "Viewer Points", shortLabel: "Points", icon: Coins },
  { href: "/dashboard/logs", label: "Activity Log", shortLabel: "Logs", icon: ScrollText },
  { href: "/dashboard/overlay", label: "OBS Overlay Setup", shortLabel: "OBS", icon: MonitorPlay },
  { href: "/dashboard/settings", label: "Account Settings", shortLabel: "More", icon: Settings },
];

export function isNavActive(pathname: string, item: NavItem): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export function Sidebar({ hidden = false }: { hidden?: boolean }) {
  const pathname = usePathname();
  const { profile, user, broadcastStatus, signOut } = useDashboard();
  const overlayUrl = useOverlayUrl(profile?.overlay_key);

  const workspace = NAV_ITEMS.slice(0, 6);
  const system = NAV_ITEMS.slice(6);

  const displayName = profile?.full_name || profile?.yt_channel_title || user?.email?.split("@")[0] || "Streamer";
  const email = profile?.email || user?.email || "";

  const relayLabel = broadcastStatus === "live" ? "Live" : broadcastStatus === "connecting" ? "Linking" : "Offline";
  const relayTone =
    broadcastStatus === "live"
      ? "text-mint"
      : broadcastStatus === "connecting"
        ? "text-volt"
        : "text-crimson";

  return (
    <aside
      id="dashboard-sidebar"
      className={cn(
        "fixed inset-y-0 left-0 z-40 w-[252px] flex-col border-r border-line bg-[#0e1013]",
        hidden ? "hidden" : "hidden lg:flex",
      )}
    >
      <div className="px-5 pb-4 pt-6">
        <Link href="/" className="inline-flex rounded-lg" aria-label="ApexBuddy home">
          <Logo />
        </Link>
        <p className="label-caps mt-4">Studio Console</p>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        <p className="label-caps px-3 pb-2 pt-3">Workspace</p>
        <ul className="space-y-1">
          {workspace.map((item) => (
            <SidebarLink key={item.href} item={item} active={isNavActive(pathname, item)} />
          ))}
        </ul>

        <p className="label-caps px-3 pb-2 pt-7">System</p>
        <ul className="space-y-1">
          {system.map((item) => (
            <SidebarLink key={item.href} item={item} active={isNavActive(pathname, item)} />
          ))}
        </ul>
      </nav>

      <div className="space-y-3 border-t border-line px-4 pb-5 pt-4">
        {/* Realtime relay mini card */}
        <div className="rounded-2xl border border-line bg-surface/80 p-3.5">
          <div className="flex items-center justify-between gap-2">
            <span className="label-caps">OBS Relay</span>
            <span className={cn("inline-flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.14em]", relayTone)}>
              <span className={cn("led bg-current", broadcastStatus === "connecting" && "animate-soft-pulse")} />
              {relayLabel}
            </span>
          </div>
          <p className="mt-2 truncate font-mono text-[10px] text-muted" title={overlayUrl || "Overlay URL"}>
            {profile?.overlay_key ? `/overlay?key=${profile.overlay_key.slice(0, 8)}…` : "Preparing overlay key…"}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <CopyButton text={overlayUrl} label="Copy URL" copiedLabel="Copied!" size="sm" className="flex-1" />
            <Link
              href="/dashboard/overlay"
              prefetch={true}
              title="Open OBS Overlay Setup"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-muted transition hover:border-line-strong hover:text-volt"
            >
              <ArrowUpRight className="h-4 w-4" />
            </Link>
          </div>
        </div>

        {/* Account row */}
        <div className="flex items-center gap-2.5">
          <ChannelAvatar
            src={resolveAvatarSrc(profile?.yt_channel_avatar, user?.user_metadata)}
            name={displayName}
            className="h-9 w-9 text-[11px]"
          />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-semibold leading-tight text-ink">{displayName}</p>
            <p className="truncate text-[11px] leading-tight text-muted">{email}</p>
          </div>
          <button
            type="button"
            onClick={() => void signOut()}
            title="Sign out"
            aria-label="Sign out"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-transparent text-muted transition hover:border-line hover:bg-surface hover:text-crimson"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>

        {/* Legal links */}
        <nav
          aria-label="Legal"
          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[10.5px] text-muted/85"
        >
          {LEGAL_DOCS.map((doc) => (
            <Link key={doc.href} href={doc.href} className="transition hover:text-ink">
              {doc.shortLabel}
            </Link>
          ))}
        </nav>
      </div>
    </aside>
  );
}

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  const Icon = item.icon;
  return (
    <li>
      <Link
        href={item.href}
        prefetch={true}
        aria-current={active ? "page" : undefined}
        className={cn(
          "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
          active ? "bg-raised text-ink" : "text-muted hover:bg-surface hover:text-ink",
        )}
      >
        {active && (
          <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-volt shadow-[0_0_12px_rgba(255,176,0,0.85)]" />
        )}
        <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-volt" : "text-muted group-hover:text-ink")} />
        <span className="truncate">{item.label}</span>
      </Link>
    </li>
  );
}
