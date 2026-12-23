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
/** Turns "today" and "tomorrow" into the day itself. */
export function chosenDay(day: string, now = new Date()) {
  return day === "today" ? bahrainDate(now) : day === "tomorrow" ? bahrainDate(new Date(now.getTime() + 86400000)) : day;
}
export function discoveryMatches(event: DiscoverEvent, category: string, day: string, now = new Date()) {
  if (category && eventCategoryKey(event) !== category.toLowerCase()) return false;
  if (!day) return true;
  const date = new Date(event.startsAt);
  if (!Number.isFinite(date.getTime())) return false;
  return bahrainDate(date) === chosenDay(day, now);
}
