"use client";

import { Suspense, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { MarketingNavbar } from "@/components/layout/marketing-navbar";
import { MarketingFooter } from "@/components/layout/marketing-footer";
import { PublicShortcutDock } from "@/components/layout/public-shortcut-dock";

export function MarketingShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const isConferencePortal = pathname.startsWith("/private-event/portal/");
  return <>
    {!isConferencePortal && <Suspense fallback={<div className="fixed inset-x-0 top-0 h-16 border-b border-border bg-background" />}><MarketingNavbar /></Suspense>}
    <main className="flex-1"><Suspense fallback={<div className="min-h-screen animate-pulse bg-muted/40" />}>{children}</Suspense></main>
    {!isConferencePortal && <><Suspense fallback={null}><MarketingFooter /></Suspense><Suspense fallback={null}><PublicShortcutDock /></Suspense></>}
  </>;
}
