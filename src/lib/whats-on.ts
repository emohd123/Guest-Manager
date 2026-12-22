import { eventCategories } from "@/lib/marketplace";

/**
 * "What's on in Bahrain": a guide to public events run by other organizers.
 * iTicket does not organize or sell these, so every item keeps its official
 * page and the date its details were last checked.
 */
export type WhatsOnItem = {
  id: string;
  title: string;
  titleAr: string;
  /** Slug from eventCategories. */
  category: string;
  /** Bahrain calendar days, YYYY-MM-DD. */
  from: string;
  to: string;
  hours: string;
  hoursAr: string;
  venue: string;
  venueAr: string;
  free: boolean;
  /** Official page of the event. */
  url: string;
  /** Picture address: a path on this site or a full https address. */
  imageUrl: string;
  /** Who took or owns the picture, shown with it. */
  imageCredit: string;
  /** True only when the organizer allowed us to use their own picture. */
  officialImage: boolean;
  /** Day the details were last checked on the official page. */
  checked: string;
};

export type WhatsOnSettings = { enabled: boolean; items: WhatsOnItem[] };

export const whatsOnCategories = eventCategories.filter((category) => category.kind !== "service");

const CHECKED = "2026-12-22";
const base = { hours: "", hoursAr: "", free: false, officialImage: false, checked: CHECKED };
const alDana = { ...base, category: "concerts", venue: "Beyon Al Dana Amphitheatre", venueAr: "مدرج بيون الدانة" };
const ewb = { ...base, venue: "Exhibition World Bahrain", venueAr: "مركز البحرين العالمي للمعارض" };
const circuit = { ...base, category: "sports", venue: "Bahrain International Circuit", venueAr: "حلبة البحرين الدولية" };

/** Starting list, used until the first change is saved from the dashboard. */
export const defaultWhatsOnItems: WhatsOnItem[] = [
  { ...base, id: "hawa-al-manama", title: "Hawa Al Manama", titleAr: "هوى المنامة", category: "family", from: "2026-12-25", to: "2027-01-23", hours: "From 5:00 PM", hoursAr: "من 5:00 مساءً", venue: "Manama Souq", venueAr: "سوق المنامة", free: true, url: "https://www.bahrain.com/en/hawa-al-manama", imageUrl: "/whats-on/hawa.jpg", imageCredit: "Manama. Photo: Aritra Roy / Unsplash" },
  { ...base, id: "ajwa-al-harbour", title: "Ajwa Al Harbour", titleAr: "أجواء الهاربر", category: "family", from: "2026-12-15", to: "2027-01-03", hours: "5:00 PM to 10:00 PM, weekends to midnight", hoursAr: "من 5:00 إلى 10:00 مساءً، وحتى منتصف الليل في نهاية الأسبوع", venue: "Harbour Heights, Manama", venueAr: "هاربر هايتس، المنامة", free: true, url: "https://www.bahrain.com/en/ajwa-al-harbour", imageUrl: "/whats-on/ajwa.jpg", imageCredit: "Manama waterfront. Photo: Charles-Adrien Fournier / Unsplash" },
  { ...base, id: "muharraq-nights-2026", title: "Muharraq Nights", titleAr: "ليالي المحرق", category: "attractions", from: "2026-12-01", to: "2026-12-30", hours: "Thursday to Saturday, 5:00 PM to 10:00 PM", hoursAr: "من الخميس إلى السبت، 5:00 إلى 10:00 مساءً", venue: "Pearling Path, Muharraq", venueAr: "مسار اللؤلؤ، المحرق", url: "https://www.bahrain.com/en/muharraq-nights-2026", imageUrl: "/whats-on/muharraq.jpg", imageCredit: "Traditional house. Photo: raeda Alkhalaifat / Unsplash" },
  { ...base, id: "farmers-market-2026", title: "Farmers' Market", titleAr: "سوق المزارعين", category: "family", from: "2026-12-05", to: "2027-02-13", hours: "Every Saturday, 8:00 AM to 2:00 PM", hoursAr: "كل سبت، 8:00 صباحًا إلى 2:00 ظهرًا", venue: "Budaiya Botanical Gardens", venueAr: "حديقة البديع النباتية", free: true, url: "https://www.bahrain.com/en/farmer-market", imageUrl: "/whats-on/farmers.jpg", imageCredit: "Photo: Jacopo Maiarelli / Unsplash" },
  { ...ewb, id: "disco-misr-2026", title: "Disco Misr", titleAr: "ديسكو مصر", category: "concerts", from: "2026-12-28", to: "2026-12-28", hours: "7:00 PM to 9:00 PM", hoursAr: "7:00 إلى 9:00 مساءً", url: "https://www.ewbahrain.com/Events/2026/DiscoMisr", imageUrl: "/whats-on/disco.jpg", imageCredit: "Photo: Unsplash" },
  { ...alDana, id: "fadel-chaker-2027", title: "Fadel Chaker & Mohamed Chaker", titleAr: "فضل شاكر ومحمد شاكر", from: "2027-01-08", to: "2027-01-08", url: "https://www.beyonaldana.com.bh/event/fadel-chaker/", imageUrl: "/whats-on/fadel.jpg", imageCredit: "Photo: Unsplash" },
  { ...circuit, id: "darts-masters-2027", title: "Bahrain Darts Masters", titleAr: "بطولة البحرين ماسترز للسهام", from: "2027-01-14", to: "2027-01-15", url: "https://www.bahraingp.com/blog/events/bahrain-darts-masters-2/", imageUrl: "/whats-on/darts.jpg", imageCredit: "Photo: Anastase Maragos / Unsplash" },
  { ...ewb, id: "autumn-fair-2027", title: "Autumn Fair", titleAr: "معرض الخريف", category: "exhibitions", from: "2027-01-24", to: "2027-02-02", url: "https://www.ewbahrain.com/Events/2027/AutumnFair", imageUrl: "/whats-on/autumn.jpg", imageCredit: "Photo: Zoshua Colah / Unsplash" },
  { ...circuit, id: "bahrain-gp-2027", title: "Bahrain Grand Prix 2027", titleAr: "جائزة البحرين الكبرى 2027", from: "2027-03-12", to: "2027-03-14", url: "https://www.bahraingp.com/blog/events/f1-2027/", imageUrl: "/whats-on/gp.jpg", imageCredit: "Photo: Matys Ouvrard / Unsplash" },
  { ...alDana, id: "andre-rieu-2027", title: "André Rieu", titleAr: "أندريه ريو", from: "2027-03-19", to: "2027-03-19", url: "https://www.beyonaldana.com.bh/event/andre-rieu-2/", imageUrl: "/whats-on/rieu.jpg", imageCredit: "Photo: Manuel Nägeli / Unsplash" },
  { ...ewb, id: "garden-show-2027", title: "Bahrain International Garden Show", titleAr: "معرض البحرين الدولي للحدائق", category: "exhibitions", from: "2027-03-25", to: "2027-03-28", url: "https://www.ewbahrain.com/Events/2027/BahrainInternationalGardenShow", imageUrl: "/whats-on/garden.jpg", imageCredit: "Photo: Anastasios Kara / Unsplash" },
  { ...alDana, id: "naika-2027", title: "Naïka", titleAr: "نايكا", from: "2027-03-26", to: "2027-03-26", venue: "The Desert Garden, Beyon Al Dana", venueAr: "ذا ديزرت غاردن، بيون الدانة", url: "https://www.beyonaldana.com.bh/event/naika/", imageUrl: "/whats-on/naika.jpg", imageCredit: "Photo: Unsplash" },
];

/** Today's date in Bahrain, YYYY-MM-DD. */
export function bahrainToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Events that have not ended, soonest first. */
export function currentWhatsOn(items: WhatsOnItem[], today = bahrainToday()) {
  return items.filter((item) => item.to >= today).sort((a, b) => a.from.localeCompare(b.from) || a.title.localeCompare(b.title));
}

/** "This week" is anything already running or starting within seven days. */
export function splitWhatsOn(items: WhatsOnItem[], today = bahrainToday()) {
  const limit = addDays(today, 7);
  return { now: items.filter((item) => item.from <= limit), later: items.filter((item) => item.from > limit) };
}

export function whatsOnDay(day: string, locale: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T09:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", ...options });
}

export function whatsOnDates(item: Pick<WhatsOnItem, "from" | "to">, locale: string) {
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  if (item.from === item.to) return whatsOnDay(item.from, locale, full);
  return `${whatsOnDay(item.from, locale, { day: "numeric", month: "short" })} – ${whatsOnDay(item.to, locale, full)}`;
}

export function whatsOnSource(url: string) {
  try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
}
