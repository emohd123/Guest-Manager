import type { DiscoverEvent } from "../types";
import { formatCurrency, formatDate } from "./format";

export type AppLocale = "en" | "ar";

export function nativeEventDate(value: string, locale: AppLocale, timezone?: string | null, includeTime = false) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return locale === "ar" ? "سيتم الإعلان عن الموعد" : "Date to be announced";
  const options: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric", ...(includeTime ? { hour: "numeric", minute: "2-digit" } : {}) };
  try { return formatDate(date, locale === "ar" ? "ar-BH" : "en-BH", { ...options, timeZone: timezone || "Asia/Bahrain" }); }
  catch { return formatDate(date, locale === "ar" ? "ar-BH" : "en-BH", { ...options, timeZone: "Asia/Bahrain" }); }
}

export function normalizeNativeBarcode(value: string) {
  const raw = value.trim();
  try {
    const payload = JSON.parse(raw);
    if (payload?.v === 1 && typeof payload.ticket === "string") return payload.ticket.trim();
  } catch { /* Older tickets contain the barcode directly. */ }
  return raw;
}

export function checkoutAmounts(items: Array<{ price: number; quantity: number }>) {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return { subtotal, fee: subtotal * 0.1, total: subtotal * 1.1 };
}

export function eventTitle(event: DiscoverEvent, locale: AppLocale) {
  return locale === "ar" ? event.titleAr || event.title : event.title;
}

/** Lower case, without accents, Arabic vowel marks or punctuation, so "barcelo" finds "Barceló" and "new years" finds "New Year's". */
export function searchable(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640'’‘`]/g, "").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
}

/** True when every typed word is somewhere in the texts of `owner`, the event they belong to. */
export function matchesSearch(owner: object, texts: () => Array<string | null | undefined>, query: string) {
  // Cleaning up the texts is the slow part, so it is done once per event and not on every typed letter.
  let text = searchTexts.get(owner);
  if (text === undefined) { text = searchable(texts().filter(Boolean).join(" ")); searchTexts.set(owner, text); }
  return searchable(query).split(" ").every((word) => text.includes(word));
}
const searchTexts = new WeakMap<object, string>();

export function filterEvents(events: DiscoverEvent[], query: string, saved?: string[]) {
  return events.filter((event) => (!saved || saved.includes(event.id)) &&
    (!query.trim() || matchesSearch(event, () => [event.title, event.titleAr, event.venueName, event.venueNameAr,
      event.companyName, event.category, event.categoryAr, event.locationText], query)));
}

// All embedded pages stay on the configured iTicket origin. A discovery response
// must never send an authenticated WebView to an unrelated website.
export function appPageUrl(base: string, path: string, locale: AppLocale) {
  const origin = new URL(base).origin;
  const url = new URL(path, `${origin}/`);
  if (url.origin !== origin || !["https:", "http:"].includes(url.protocol)) {
    throw new Error("This page is not an iTicket page.");
  }
  url.searchParams.set("mobile_app", "1");
  url.searchParams.set("locale", locale);
  return url.toString();
}

export function eventPrice(event: DiscoverEvent, locale: AppLocale) {
  if (event.minPrice === null) return locale === "ar" ? "عرض التفاصيل" : "View details";
  if (event.minPrice === 0) return locale === "ar" ? "مجاني" : "Free";
  // The existing website/API stores hundredths, including BHD (not ISO fils).
  // Match the website's formatMoney contract rather than assuming major units.
  const currency = event.currency || "BHD";
  let amount: string;
  try {
    amount = formatCurrency(event.minPrice / 100, locale === "ar" ? "ar-BH" : "en-BH", currency);
  } catch { amount = `${currency} ${(event.minPrice / 100).toFixed(3)}`; }
  // "From" only when there is more than one price. Older server answers have no maxPrice.
  const highest = event.maxPrice ?? Math.max(event.minPrice, ...(event.ticketTypes ?? []).map((ticket) => ticket.price));
  if (highest <= event.minPrice) return amount;
  return `${locale === "ar" ? "من" : "From"} ${amount}`;
}
