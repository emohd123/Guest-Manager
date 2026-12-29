"use client";

import { useSyncExternalStore } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";

interface BrandMarkProps {
  className?: string;
}

// New Year logo: shows until the end of January 7 in Bahrain, then the normal logo returns by itself.
const NEW_YEAR_ENDS = Date.parse("2027-01-08T00:00:00+03:00");
const noChanges = () => () => {};

/**
 * iTicket brand mark — the gradient ticket logo. Transparent PNG, so no chip
 * background; just a gentle hover lift and glow.
 */
export function BrandMark({ className }: BrandMarkProps) {
  // Decided in the browser, because saved pages can be older than the end date.
  const newYear = useSyncExternalStore(noChanges, () => Date.now() < NEW_YEAR_ENDS, () => false);
  return (
    <span
      className={cn(
        "relative inline-flex h-11 w-11 shrink-0 items-center justify-center transition-transform duration-300 will-change-transform hover:scale-[1.06]",
        className
      )}
    >
      <Image
        src={newYear ? "/iticket-mark-new-year.png" : "/iticket-mark.png"}
        alt="iTicket"
        fill
        sizes="64px"
        priority
        className="object-contain drop-shadow-[0_6px_18px_rgba(99,60,235,0.45)]"
      />
    </span>
  );
}
