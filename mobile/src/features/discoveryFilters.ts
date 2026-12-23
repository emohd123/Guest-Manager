import type { DiscoverEvent } from "../types";
export const discoveryCategories = [
  ["", "All categories", "كل الفئات"], ["concerts", "Concerts", "حفلات"], ["comedy", "Comedy", "كوميديا"], ["theatre", "Theatre", "مسرح"], ["sports", "Sports", "رياضة"], ["nightlife", "Nightlife", "حياة ليلية"], ["dining", "Dining", "مطاعم"], ["family", "Family", "عائلي"], ["exhibitions", "Exhibitions", "معارض"], ["workshops", "Workshops", "ورش عمل"], ["attractions", "Attractions", "وجهات"],
] as const;

/** Group by the category supplied by the dashboard/API, never by a guessed title. */
export function eventCategoryKey(event: DiscoverEvent) {
  return (event.categorySlug?.trim() || event.category?.trim() || "uncategorized").toLowerCase();
}
export function eventCategorySections(events: DiscoverEvent[], locale: "en" | "ar") {
  const groups = new Map<string, { key: string; title: string; items: DiscoverEvent[] }>();
  for (const event of events) {
    const key = eventCategoryKey(event);
    let group = groups.get(key);
    if (!group) {
      const known = discoveryCategories.find(([slug]) => slug === key);
      const title = locale === "ar" ? event.categoryAr?.trim() || known?.[2] || event.category?.trim() : event.category?.trim() || known?.[1];
      group = { key, title: title || (locale === "ar" ? "فعاليات أخرى" : "Other events"), items: [] };
      groups.set(key, group);
    }
    group.items.push(event);
  }
  return [...groups.values()];
}
/** The complete public catalogue remains visible even before events are added. */
export function homeCategorySections(events: DiscoverEvent[], locale: "en" | "ar") {
  const assigned = eventCategorySections(events, locale);
  const standard = discoveryCategories.filter(([key]) => key !== "").map(([key, en, ar]) => ({
    key: key as string, title: locale === "ar" ? ar : en,
    items: assigned.find((section) => section.key === key)?.items || [],
  }));
  return [...standard, ...assigned.filter((section) => section.key !== "uncategorized" && !standard.some((item) => item.key === section.key))];
}

/** Temporary demo merchandising, not a claim of measured sales/popularity.
 * Keep it separate from the real category catalogue used by the circles.
 */
export function previewHomeSections(events: DiscoverEvent[], locale: "en" | "ar") {
  if (!events.length) return [];
  const ar = locale === "ar";
  const rotated = [...events.slice(1), events[0]];
  return [
    { key: "popular", title: ar ? "الفعاليات الرائجة" : "Popular events", items: events.slice(0, 8) },
    { key: "new", title: ar ? "الجديد" : "What's new", items: rotated.slice(0, 8) },
    { key: "upcoming", title: ar ? "الفعاليات القادمة" : "Coming up", items: [...events].sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt)).slice(0, 8) },
  ];
}
export function bahrainDate(value: Date) {
  const parts = new Intl.DateTimeFormat("en", { timeZone: "Asia/Bahrain", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(value);
  return ["year", "month", "day"].map((key) => parts.find((part) => part.type === key)?.value).join("-");
}
const addDays = (day: string, count: number) => new Date(Date.parse(`${day}T00:00:00Z`) + count * 86400000).toISOString().slice(0, 10);

/** The filters on the search page. An empty text or false means the filter is off. */
export type SearchFilters = { category: string; day: string; free: boolean; onSale: boolean };
export const noFilters: SearchFilters = { category: "", day: "", free: false, onSale: false };
export const filterCount = (filters: SearchFilters) => [filters.category, filters.day, filters.free, filters.onSale].filter(Boolean).length;

/** True for the choices that show their events under each date. */
export const isWeek = (day: string) => day === "this-week" || day === "next-week";

/** The Bahrain days (YYYY-MM-DD) behind a choice such as "next-week". A chosen date is already the day itself. */
export function chosenDays(day: string, now = new Date()) {
  const today = bahrainDate(now);
  if (day === "today") return [today];
  if (day === "tomorrow") return [addDays(today, 1)];
  if (isWeek(day)) {
    // Weeks run from Sunday to Saturday. This week starts today, because the days before it are over.
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const first = day === "this-week" ? 0 : 7 - weekday, last = first + (day === "this-week" ? 6 - weekday : 6);
    return Array.from({ length: last - first + 1 }, (_, index) => addDays(today, first + index));
  }
  return [day];
}
export function discoveryMatches(event: DiscoverEvent, filters: SearchFilters, now = new Date()) {
  if (filters.category && eventCategoryKey(event) !== filters.category.toLowerCase()) return false;
  if (filters.free && event.minPrice !== 0) return false;
  if (!filters.day) return true;
  const date = new Date(event.startsAt);
  if (!Number.isFinite(date.getTime())) return false;
  return chosenDays(filters.day, now).includes(bahrainDate(date));
}
