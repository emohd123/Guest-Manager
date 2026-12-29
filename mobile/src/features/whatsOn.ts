import { formatDate } from "./format";
import type { AppLocale } from "./nativeMarketplace";

/** A public event by another organizer. A guide only: iTicket does not sell these. */
export type WhatsOnItem = {
  id: string; title: string; titleAr: string; category: string;
  /** Bahrain calendar days, YYYY-MM-DD. */
  from: string; to: string;
  hours: string; hoursAr: string; venue: string; venueAr: string; free: boolean;
  url: string; imageUrl: string; imageCredit: string;
  /** All pictures of the event, in order, when it has several. */
  gallery?: string[];
  /** True puts the event before all others in the featured cards, until it ends. */
  featured?: boolean;
  /** False when the picture only illustrates the event. */
  officialImage: boolean;
  checked: string;
  /** A second category that also lists the event, such as a Christmas brunch under Brunches. */
  alsoCategory?: string;
  /** Shown in place of the dates for weekly events, such as "Every Friday". */
  repeats?: string; repeatsAr?: string;
  /** A prize draw that iTicket runs for this event. closes has its time zone; announced is a Bahrain day. */
  draw?: { tickets: number; closes: string; announced: string; /** Upright video for the top of the event. The same name with .jpg shows until it plays. */ video?: string };
};

export function drawIsOpen(item: Pick<WhatsOnItem, "draw">) {
  return !!item.draw && Date.parse(item.draw.closes) > Date.now();
}

/** A category only this guide has, such as Brunches. The server sends it only while it has events. */
export type WhatsOnSeason = { slug: string; label: string; labelAr: string; imageUrl: string };
export type WhatsOnGuide = { items: WhatsOnItem[]; seasons: WhatsOnSeason[] };

export function whatsOnDay(day: string, locale: AppLocale, options: Intl.DateTimeFormatOptions) {
  return formatDate(new Date(`${day}T09:00:00Z`), locale === "ar" ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", ...options });
}
export function whatsOnDates(item: Pick<WhatsOnItem, "from" | "to" | "repeats" | "repeatsAr">, locale: AppLocale) {
  const repeats = (locale === "ar" && item.repeatsAr) || item.repeats;
  if (repeats) return repeats;
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  if (item.from === item.to) return whatsOnDay(item.from, locale, full);
  return `${whatsOnDay(item.from, locale, { day: "numeric", month: "short" })} – ${whatsOnDay(item.to, locale, full)}`;
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** True when the event runs on that day (YYYY-MM-DD), including weekly events and days it is closed. */
export function isOnDay(item: Pick<WhatsOnItem, "from" | "to" | "hours" | "repeats">, day: string) {
  if (day < item.from || day > item.to) return false;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const text = `${item.repeats || item.hours}`.toLowerCase();
  if (item.hours.toLowerCase().includes(`closed on ${WEEKDAYS[weekday]}`)) return false;
  // Only a text that starts with the days limits them: "Every Friday and Saturday", "Thursday to Saturday, from 5:00 PM".
  const found = /^(?:every )?(\w+day)(?: (and|to) (\w+day))?(?:,|$)/.exec(text);
  const first = WEEKDAYS.indexOf(found?.[1] ?? "");
  if (first < 0) return true;
  const last = WEEKDAYS.indexOf(found?.[3] ?? "");
  if (last < 0) return weekday === first;
  return found?.[2] === "to" ? (weekday - first + 7) % 7 <= (last - first + 7) % 7 : weekday === first || weekday === last;
}
