import { headers } from "next/headers";
import { getAppUrl } from "@/lib/app-urls";
import type { WhatsOnGuide } from "@/lib/whats-on";
import type { MarketplaceDiscoveryResponse } from "@/types/marketplace";

async function readPublic<T>(path: string, empty: T, options: { revalidate: number; tags?: string[] }): Promise<T> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? "http";
  const origin = host ? `${protocol}://${host}` : getAppUrl();
  try {
    const response = await fetch(`${origin}${path}`, { next: options });
    return response.ok ? ((await response.json()) as T) : empty;
  } catch {
    return empty;
  }
}

/** Events sold on iTicket, for the public pages. */
export function discoverEvents(locale: string, limit: number) {
  return readPublic<MarketplaceDiscoveryResponse>(`/api/events/discover?limit=${limit}&locale=${locale}`, { events: [], categories: [], total: 0 }, { revalidate: 30, tags: ["public-events"] });
}

/** The "What's on in Bahrain" list and its own categories. */
export function whatsOnGuide() {
  return readPublic<WhatsOnGuide>("/api/mobile/v1/whats-on", { items: [], seasons: [] }, { revalidate: 60 });
}
