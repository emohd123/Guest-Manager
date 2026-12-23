import { parseDbTimestamp } from "@/lib/timezones";
import { addDays, bahrainToday, isInCategory, isOnDay, matchesSearch, whatsOnCategories, type WhatsOnItem } from "@/lib/whats-on";
import type { MarketplaceEvent } from "@/types/marketplace";

/** The filters on the search page, the same as in the app. An empty text or false means the filter is off. */
export type SearchFilters = {
  category: string;
  /** "today", "tomorrow", "this-week", "next-week" or YYYY-MM-DD. */
  day: string;
  free: boolean;
  onSale: boolean;
};

export const noFilters: SearchFilters = { category: "", day: "", free: false, onSale: false };
export const dayChoices = [
  { value: "today", label: "Today", labelAr: "اليوم" },
  { value: "tomorrow", label: "Tomorrow", labelAr: "غدًا" },
  { value: "this-week", label: "This week", labelAr: "هذا الأسبوع" },
  { value: "next-week", label: "Next week", labelAr: "الأسبوع القادم" },
];

export const filterCount = (filters: SearchFilters) => [filters.category, filters.day, filters.free, filters.onSale].filter(Boolean).length;
export const isDate = (day: string) => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(day);
/** True for the choices that show their events under each date. */
export const isWeek = (day: string) => day === "this-week" || day === "next-week";

type Params = Record<string, string | undefined>;

/** Reads the filters from the page address. Unknown values are ignored. */
export function filtersFromParams(params: Params): SearchFilters {
  const day = params.day ?? "";
  return {
    category: params.category ?? "",
    day: isDate(day) || dayChoices.some((choice) => choice.value === day) ? day : "",
    free: params.free === "1",
    onSale: params.sale === "1",
  };
}

/** The search page's address for a language, filters and typed words. */
export function searchHref(locale: string, filters: Partial<SearchFilters> = {}, query = "") {
  const params = new URLSearchParams({ locale });
  if (query.trim()) params.set("q", query.trim());
  if (filters.category) params.set("category", filters.category);
  if (filters.day) params.set("day", filters.day);
  if (filters.free) params.set("free", "1");
  if (filters.onSale) params.set("sale", "1");
  return `/search?${params.toString()}`;
}

/** The Bahrain days (YYYY-MM-DD) behind a choice such as "next-week". A chosen date is already the day itself. */
export function chosenDays(day: string, today = bahrainToday()) {
  if (day === "today") return [today];
  if (day === "tomorrow") return [addDays(today, 1)];
  if (isWeek(day)) {
    // Weeks run from Sunday to Saturday. This week starts today, because the days before it are over.
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const first = day === "this-week" ? 0 : 7 - weekday;
    const length = day === "this-week" ? 7 - weekday : 7;
    return Array.from({ length }, (_, index) => addDays(today, first + index));
  }
  return [day];
}

/** The day an iTicket event starts in Bahrain, or "" when it has no valid date. */
export function eventDay(event: MarketplaceEvent) {
  const start = parseDbTimestamp(event.startsAt);
  return Number.isNaN(start.getTime()) ? "" : bahrainToday(start);
}

/** The events sold on iTicket that fit the filters and typed words. */
export function filterEvents(events: MarketplaceEvent[], filters: SearchFilters, query: string) {
  const days = filters.day ? chosenDays(filters.day) : null;
  return events.filter((event) =>
    (!filters.category || event.categorySlug === filters.category)
    && (!filters.free || event.minPrice === 0)
    && (!days || days.includes(eventDay(event)))
    && (!query.trim() || matchesSearch([event.title, event.titleAr, event.category, event.venueName, event.locationText, event.companyName], query)));
}

/** The What's on events that fit the filters and typed words, the soonest first. */
export function filterGuide(items: WhatsOnItem[], filters: SearchFilters, query: string) {
  // iTicket does not sell these.
  if (filters.onSale) return [];
  const today = bahrainToday();
  const days = filters.day ? chosenDays(filters.day, today) : null;
  const start = (item: WhatsOnItem) => (item.from < today ? today : item.from);
  return items.filter((item) => {
    if (item.to < today) return false;
    if (filters.category && !isInCategory(item, filters.category)) return false;
    if (filters.free && !item.free) return false;
    if (days && !days.some((day) => isOnDay(item, day))) return false;
    if (!query.trim()) return true;
    const labels = whatsOnCategories.filter((entry) => isInCategory(item, entry.slug)).flatMap((entry) => [entry.label, entry.labelAr]);
    return matchesSearch([item.title, item.titleAr, item.venue, item.venueAr, item.repeats, item.repeatsAr, item.imageCredit, ...labels], query);
  }).sort((a, b) => start(a).localeCompare(start(b)) || a.to.localeCompare(b.to));
}
