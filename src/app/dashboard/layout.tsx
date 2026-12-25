import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { DashboardProvider } from "@/components/dashboard/DashboardProvider";
import { DashboardShell } from "@/components/dashboard/DashboardShell";
import { SIDEBAR_HIDDEN_COOKIE } from "@/lib/constants";

export default async function DashboardLayout({ children }: { children: ReactNode }) {
  // Read the sidebar preference on the server so a hidden sidebar is rendered
  // hidden from the first paint (no expand/collapse flash after hydration).
  const cookieStore = await cookies();
  const initialSidebarHidden = cookieStore.get(SIDEBAR_HIDDEN_COOKIE)?.value === "1";

  return (
    <DashboardProvider>
      <DashboardShell initialSidebarHidden={initialSidebarHidden}>{children}</DashboardShell>
    </DashboardProvider>
  );
}
