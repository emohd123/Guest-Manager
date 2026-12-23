import { Suspense } from "react";
import { TRPCProvider } from "@/providers/trpc-provider";
import { PublicLocaleSync } from "@/components/layout/public-locale-sync";

// Walk-in quick buy pages: no menus or footer, so a guest scanning the
// event's QR at the door only sees the event and the buy button.
export default function WalkInLayout({ children }: { children: React.ReactNode }) {
  return <><Suspense fallback={null}><PublicLocaleSync /></Suspense><TRPCProvider>{children}</TRPCProvider></>;
}
