import { Suspense } from "react";
import { MarketingNavbar } from "@/components/layout/marketing-navbar";
import { MarketingFooter } from "@/components/layout/marketing-footer";
import { PublicShortcutDock } from "@/components/layout/public-shortcut-dock";
import { TRPCProvider } from "@/providers/trpc-provider";
import { PublicLocaleSync } from "@/components/layout/public-locale-sync";

export default function PublicEventLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="public-theme-scope flex min-h-screen flex-col overflow-x-clip bg-background">
      <Suspense fallback={null}><PublicLocaleSync /></Suspense>
      <Suspense fallback={<div className="fixed inset-x-0 top-0 h-16 border-b border-border bg-background" />}>
        <MarketingNavbar />
      </Suspense>
      <div className="flex-1"><TRPCProvider>{children}</TRPCProvider></div>
      <Suspense fallback={null}><MarketingFooter /></Suspense>
      <Suspense fallback={null}>
        <PublicShortcutDock />
      </Suspense>
    </div>
  );
}
