import type { Metadata } from "next";
import { getLocalizedText, normalizeLocale } from "@/lib/marketplace";
import type { DesignSettings } from "@/types/event";
import { readPublicEvent } from "./event-data";
import { PublicEventPage } from "./event-page";

type Props = {
  params: Promise<{ companySlug: string; eventSlug: string }>;
  searchParams: Promise<{ locale?: string }>;
};

/** The event's own name and picture for browser tabs, Google, and links shared on WhatsApp or Instagram. */
export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const [{ companySlug, eventSlug }, query] = await Promise.all([params, searchParams]);
  const event = (await readPublicEvent(companySlug, eventSlug))?.event;
  if (!event) return { title: "Event" };
  const locale = normalizeLocale(query.locale);
  const settings = (event.settings ?? {}) as DesignSettings & { localized?: Record<string, unknown> };
  const arabic = (field: string) => (locale === "ar" ? getLocalizedText(settings.localized?.[field], "ar", "") : "");
  const title = arabic("title") || event.title;
  const text = arabic("shortDescription") || event.shortDescription || arabic("description") || event.description || "";
  const description = text.replace(/\s+/g, " ").trim().slice(0, 200) || undefined;
  const images = event.coverImageUrl ? [event.coverImageUrl] : undefined;
  return {
    title,
    description,
    alternates: { canonical: `/e/${companySlug}/${eventSlug}` },
    openGraph: { title, description, images, type: "website", siteName: "iTicket" },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

export default async function EventPageRoute({ params }: Props) {
  const { companySlug, eventSlug } = await params;
  const initial = await readPublicEvent(companySlug, eventSlug);
  return <PublicEventPage companySlug={companySlug} eventSlug={eventSlug} initial={initial} />;
}
