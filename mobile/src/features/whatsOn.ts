import type { AppLocale } from "./nativeMarketplace";

/** A public event by another organizer. A guide only: iTicket does not sell these. */
export type WhatsOnItem = {
  id: string; title: string; titleAr: string; category: string;
  /** Bahrain calendar days, YYYY-MM-DD. */
  from: string; to: string;
  hours: string; hoursAr: string; venue: string; venueAr: string; free: boolean;
  url: string; imageUrl: string; imageCredit: string;
  /** False when the picture only illustrates the event. */
  officialImage: boolean;
  checked: string;
};

/** A holiday category such as Christmas. The server sends it only while it has events. */
export type WhatsOnSeason = { slug: string; label: string; labelAr: string; imageUrl: string };
export type WhatsOnGuide = { items: WhatsOnItem[]; seasons: WhatsOnSeason[] };

export function whatsOnDay(day: string, locale: AppLocale, options: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T09:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", ...options });
}
export function whatsOnDates(item: Pick<WhatsOnItem, "from" | "to">, locale: AppLocale) {
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  if (item.from === item.to) return whatsOnDay(item.from, locale, full);
  return `${whatsOnDay(item.from, locale, { day: "numeric", month: "short" })} – ${whatsOnDay(item.to, locale, full)}`;
}
export function whatsOnSource(url: string) {
  return /^https?:\/\/(?:www\.)?([^/?#]+)/i.exec(url)?.[1] ?? "";
}
