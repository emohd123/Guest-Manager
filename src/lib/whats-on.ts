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
  /** All pictures of the event, in order, when it has several, such as a guide with one picture per place. */
  gallery?: string[];
  /** True puts the event before all others in the big featured pictures on the home page, until it ends. */
  featured?: boolean;
  /** Who took or owns the picture, shown with it. */
  imageCredit: string;
  /** True for the event's own poster or photo, false for a stock photo. */
  officialImage: boolean;
  /** Day the details were last checked on the official page. */
  checked: string;
  /** A second category that also lists the event, such as a Christmas brunch under Brunches. */
  alsoCategory?: string;
  /** Shown in place of the dates for weekly events, such as "Every Friday". */
  repeats?: string;
  repeatsAr?: string;
  /** A prize draw that iTicket runs for this event. People enter in the app. */
  draw?: TicketDraw;
  /** Kept in the dashboard, but not shown on the website or in the app. Its draw takes no entries. */
  hidden?: boolean;
};

export type TicketDraw = {
  /** How many tickets the winner gets. */
  tickets: number;
  /** When entries stop, with the time zone: 2027-01-07T23:59:00+03:00. */
  closes: string;
  /** Day the winner is announced, YYYY-MM-DD. */
  announced: string;
  /** An upright video for the top of the event in the app, while the draw is open. The same name with .jpg shows until it plays. */
  video?: string;
};

export function drawIsOpen(item: Pick<WhatsOnItem, "draw">, now = Date.now()) {
  return !!item.draw && Date.parse(item.draw.closes) > now;
}

/** The app in the stores, for things people can only do there. */
export const APP_STORE_URL = "https://apps.apple.com/bh/app/id6846468591";
export const GOOGLE_PLAY_URL = "https://play.google.com/store/apps/details?id=info.iticket.app";

/** What the public pages show: the current events and the guide's own categories that have any. */
export type WhatsOnGuide = { items: WhatsOnItem[]; seasons: SeasonalCategory[] };

export type WhatsOnSettings = { enabled: boolean; items: WhatsOnItem[] };

/** Categories only this guide has. Each one gets its own row, and shows only while it has events. */
export const seasonalCategories = [
  { slug: "family-festivals", label: "Family & Festivals", labelAr: "العائلة والمهرجانات", imageUrl: "/whats-on/cat-family-festivals.jpg" },
  { slug: "festive", label: "Christmas & New Year's Eve", labelAr: "الكريسماس ورأس السنة", imageUrl: "/whats-on/cat-festive.jpg" },
  { slug: "brunches", label: "Brunches", labelAr: "البرانش", imageUrl: "/whats-on/cat-brunches.jpg" },
];
export type SeasonalCategory = (typeof seasonalCategories)[number];

export const whatsOnCategories: { slug: string; label: string; labelAr: string }[] = [
  ...seasonalCategories,
  ...eventCategories.filter((category) => category.kind !== "service"),
];

export function isInCategory(item: Pick<WhatsOnItem, "category" | "alsoCategory">, slug: string) {
  return item.category === slug || item.alsoCategory === slug;
}

/** Lower case, without accents, Arabic vowel marks or punctuation, so "barcelo" finds "Barceló" and "new years" finds "New Year's". */
export function searchable(text: string) {
  return text.normalize("NFD").replace(/[\u0300-\u036f\u064b-\u065f\u0670\u0640'’‘`]/g, "").replace(/ة/g, "ه").replace(/ى/g, "ي").replace(/[^\p{L}\p{N}]+/gu, " ").toLowerCase().trim();
}

/** True when every typed word is somewhere in the texts. */
export function matchesSearch(texts: Array<string | null | undefined>, query: string) {
  const text = searchable(texts.filter(Boolean).join(" "));
  return searchable(query).split(" ").every((word) => text.includes(word));
}

const WEEKDAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];

/** True when the event runs on that day (YYYY-MM-DD), including weekly events and days it is closed. */
export function isOnDay(item: Pick<WhatsOnItem, "from" | "to" | "hours" | "repeats">, day: string) {
  if (day < item.from || day > item.to) return false;
  const weekday = new Date(`${day}T00:00:00Z`).getUTCDay();
  const text = `${item.repeats || item.hours}`.toLowerCase();
  if (new RegExp(`closed on ${WEEKDAYS[weekday]}`).test(item.hours.toLowerCase())) return false;
  // Only a text that starts with the days limits them: "Every Friday and Saturday", "Thursday to Saturday, from 5:00 PM".
  const found = /^(?:every )?(\w+day)(?: (and|to) (\w+day))?(?:,|$)/.exec(text);
  const first = WEEKDAYS.indexOf(found?.[1] ?? "");
  if (first < 0) return true;
  const last = WEEKDAYS.indexOf(found?.[3] ?? "");
  if (last < 0) return weekday === first;
  return found?.[2] === "to" ? (weekday - first + 7) % 7 <= (last - first + 7) % 7 : weekday === first || weekday === last;
}

/** The guide's own categories that have events right now. */
export function currentSeasons(items: WhatsOnItem[]) {
  return seasonalCategories.filter((season) => items.some((item) => isInCategory(item, season.slug)));
}

const CHECKED = "2026-12-22";
const base = { hours: "", hoursAr: "", free: false, officialImage: true, checked: CHECKED };
const alDana = { ...base, category: "concerts", venue: "Beyon Al Dana Amphitheatre", venueAr: "مدرج بيون الدانة" };
const ewb = { ...base, venue: "Exhibition World Bahrain", venueAr: "مركز البحرين العالمي للمعارض" };
const circuit = { ...base, category: "sports", venue: "Bahrain International Circuit", venueAr: "حلبة البحرين الدولية" };
const christmas = { ...base, category: "festive", from: "2026-12-25", to: "2026-12-25" };
/** Weekly brunches, listed until the last Friday before Ramadan 2027. */
const brunch = { ...base, category: "brunches", from: "2026-12-25", to: "2027-02-05", repeats: "Every Friday", repeatsAr: "كل جمعة", url: "https://fact-magazine.com/the-best-brunches-in-bahrain-2026-17-to-try/" };
const nye = { ...base, category: "festive", from: "2026-12-31", to: "2026-12-31" };

/** Starting list, used until the first change is saved from the dashboard. */
export const defaultWhatsOnItems: WhatsOnItem[] = [
  { ...base, id: "hawa-al-manama", title: "Hawa Al Manama", titleAr: "هوى المنامة", category: "family-festivals", alsoCategory: "family", from: "2026-12-25", to: "2027-01-23", hours: "From 5:00 PM", hoursAr: "من 5:00 مساءً", venue: "Manama Souq", venueAr: "سوق المنامة", free: true, url: "https://www.bahrain.com/en/hawa-al-manama", imageUrl: "/whats-on/hawa.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "ajwa-al-harbour", title: "Ajwa Al Harbour", titleAr: "أجواء الهاربر", category: "family-festivals", alsoCategory: "family", from: "2026-12-15", to: "2027-01-03", hours: "5:00 PM to 10:00 PM, weekends to midnight", hoursAr: "من 5:00 إلى 10:00 مساءً، وحتى منتصف الليل في نهاية الأسبوع", venue: "Harbour Heights, Manama", venueAr: "هاربر هايتس، المنامة", free: true, url: "https://www.bahrain.com/en/ajwa-al-harbour", imageUrl: "/whats-on/ajwa.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "winter-village-2026", title: "Winter Village at The Avenues", titleAr: "القرية الشتوية في الأفنيوز", category: "family-festivals", alsoCategory: "family", from: "2026-11-05", to: "2026-12-31", hours: "4:00 PM to 10:00 PM, Thursday to Saturday to midnight", hoursAr: "من 4:00 إلى 10:00 مساءً، ومن الخميس إلى السبت حتى منتصف الليل", venue: "The Avenues, Bahrain", venueAr: "الأفنيوز، البحرين", free: true, url: "https://www.bahrain.com/en/winter-village-returns-to-the-avenues", imageUrl: "/whats-on/winter-village.jpg", imageCredit: "The Avenues, Bahrain" },
  { ...base, id: "heritage-village-2026", title: "Heritage Village Festival", titleAr: "مهرجان القرية التراثية", category: "family-festivals", alsoCategory: "attractions", from: "2026-12-03", to: "2026-12-26", hours: "From 4:00 PM", hoursAr: "من 4:00 مساءً", venue: "Heritage Village, Askar", venueAr: "القرية التراثية، عسكر", url: "https://www.bahrain.com/en/heritage-village-festival", imageUrl: "/whats-on/heritage.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "muharraq-nights-2026", title: "Muharraq Nights", titleAr: "ليالي المحرق", category: "family-festivals", alsoCategory: "attractions", from: "2026-12-01", to: "2026-12-30", hours: "Thursday to Saturday, from 5:00 PM", hoursAr: "من الخميس إلى السبت، من 5:00 مساءً", venue: "Pearling Path, Muharraq", venueAr: "مسار اللؤلؤ، المحرق", url: "https://www.bahrain.com/en/muharraq-nights-2026", imageUrl: "/whats-on/muharraq.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "farmers-market-2026", title: "Farmers' Market", titleAr: "سوق المزارعين", category: "family-festivals", alsoCategory: "family", from: "2026-12-05", to: "2027-02-13", hours: "Every Saturday, 8:00 AM to 2:00 PM", hoursAr: "كل سبت، 8:00 صباحًا إلى 2:00 ظهرًا", venue: "Budaiya Botanical Gardens", venueAr: "حديقة البديع النباتية", free: true, url: "https://www.bahrain.com/en/farmer-market", imageUrl: "/whats-on/farmers.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "mouj-w-majlis-2026", title: "Mouj w Majlis", titleAr: "موج ومجلس", category: "family-festivals", alsoCategory: "family", from: "2026-12-14", to: "2026-12-31", hours: "4:00 PM to midnight. Live music 8:00 PM to 10:00 PM on some nights", hoursAr: "من 4:00 مساءً حتى منتصف الليل. موسيقى حية من 8:00 إلى 10:00 مساءً في بعض الليالي", venue: "Marassi Galleria", venueAr: "مراسي جاليريا", free: true, url: "https://www.bahrain.com/en/mouj-w-majlis", imageUrl: "/whats-on/mouj.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "aali-mall-2026", title: "National Day Celebrations at Al Aali Mall", titleAr: "احتفالات العيد الوطني في مجمع العالي", category: "family-festivals", alsoCategory: "family", from: "2026-12-15", to: "2027-01-01", hours: "6:00 PM to midnight", hoursAr: "من 6:00 مساءً حتى منتصف الليل", venue: "Al Aali Mall, Seef", venueAr: "مجمع العالي، السيف", free: true, url: "https://www.bahrain.com/en/national-day-celebrations-at-al-aali-mall", imageUrl: "/whats-on/aali-mall.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "awali-exhibition-2026", title: "Awali Exhibition", titleAr: "معرض العوالي", category: "family-festivals", alsoCategory: "exhibitions", from: "2026-10-10", to: "2026-12-31", hours: "9:00 AM to 6:00 PM, closed on Tuesdays", hoursAr: "من 9:00 صباحًا إلى 6:00 مساءً، مغلق يوم الثلاثاء", venue: "Bahrain National Museum", venueAr: "متحف البحرين الوطني", free: true, url: "https://www.bahrain.com/en/awali-exhibition", imageUrl: "/whats-on/awali.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority" },
  { ...base, id: "lady-in-red-2026", title: "Lady in Red at Sitara", titleAr: "ليدي إن ريد في ستارة", category: "nightlife", from: "2026-12-28", to: "2026-12-28", hours: "Show 10:00 PM to 11:30 PM. Ages 21 and over", hoursAr: "العرض من 10:00 إلى 11:30 مساءً. للأعمار 21 فما فوق", venue: "Sitara, Manama", venueAr: "ستارة، المنامة", url: "https://www.instagram.com/sitara.bahrain/", imageUrl: "/whats-on/lady-in-red.jpg", imageCredit: "Sitara Bahrain", checked: "2026-12-23" },
  { ...ewb, id: "disco-misr-2026", title: "Disco Misr", titleAr: "ديسكو مصر", category: "concerts", from: "2026-12-28", to: "2026-12-28", hours: "Doors 8:00 PM, show 9:00 PM", hoursAr: "فتح الأبواب 8:00 مساءً، والعرض 9:00 مساءً", url: "https://www.ewbahrain.com/Events/2026/DiscoMisr", imageUrl: "/whats-on/disco.jpg", imageCredit: "Pop Events" },

  { ...christmas, id: "xmas-hawar-2026", title: "A Little Christmas Wonderland", titleAr: "عالم الكريسماس الصغير", from: "2026-12-24", to: "2026-12-29", hours: "10:00 AM to 6:00 PM. Santa arrives 25 December, 11:00 AM", hoursAr: "من 10:00 صباحًا إلى 6:00 مساءً. وصول سانتا 25 ديسمبر، 11:00 صباحًا", venue: "Hawar Resort by Mantis", venueAr: "منتجع حوار من مانتيس", url: "https://www.bahrain-confidential.com/festive-season-hawar-resort-mantis-26/", imageUrl: "/whats-on/xmas-hawar.jpg", imageCredit: "Hawar Resort by Mantis" },
  { ...christmas, id: "xmas-barcelo-2026", alsoCategory: "brunches", title: "Christmas Day Brunch at Barceló", titleAr: "برانش يوم الكريسماس في برشلو", hours: "1:00 PM to 4:00 PM, with Santa's visit and kids' activities", hoursAr: "من 1:00 إلى 4:00 مساءً، مع زيارة سانتا وأنشطة للأطفال", venue: "Souk Restaurant, Barceló Hotel", venueAr: "مطعم سوق، فندق برشلو", url: "https://allevents.in/al-manamah/christmas-day-brunch-at-souk-restaurant-bahrain/2600031251950734", imageUrl: "/whats-on/xmas-barcelo.jpg", imageCredit: "Barceló Hotel & Residences" },
  { ...christmas, id: "xmas-aqua-vista-2026", alsoCategory: "brunches", title: "Christmas Brunch on the Waterfront", titleAr: "برانش الكريسماس على الواجهة البحرية", hours: "12:30 PM to 4:00 PM", hoursAr: "من 12:30 إلى 4:00 مساءً", venue: "Waterfront Restaurant, Aqua Vista", venueAr: "مطعم ووترفرونت، أكوا فيستا", url: "https://allevents.in/al-manamah/christmas-brunch-at-waterfront-restaurant-aqua-vista-bahrain/2600031243220539", imageUrl: "/whats-on/xmas-aqua-vista.jpg", imageCredit: "Aqua Vista Bahrain" },
  { ...christmas, id: "xmas-rayes-2026", alsoCategory: "brunches", title: "Christmas Brunch by the Bay", titleAr: "برانش الكريسماس على الخليج", hours: "12:00 PM to 5:00 PM", hoursAr: "من 12:00 ظهرًا إلى 5:00 مساءً", venue: "Rayés Restaurant, Coral Bay", venueAr: "مطعم ريس، كورال باي", url: "https://allevents.in/al-manamah/christmas-brunch-at-rayes-resturant-coral-bay-bahrain/2600031289905930", imageUrl: "/whats-on/xmas-rayes.jpg", imageCredit: "Rayés, Coral Bay" },
  { ...christmas, id: "xmas-nebos-2026", alsoCategory: "brunches", title: "Christmas Brunch at Nebo's", titleAr: "برانش الكريسماس في نيبوز", hours: "3:00 PM to 7:00 PM", hoursAr: "من 3:00 إلى 7:00 مساءً", venue: "Nebo's Lounge, Manama", venueAr: "نيبوز لاونج، المنامة", url: "https://allevents.in/al-manamah/christmas-brunch-at-nebos-bahrain/2600031278064449", imageUrl: "/whats-on/xmas-nebos.jpg", imageCredit: "Nebo's" },
  { ...christmas, id: "xmas-hilton-garden-2026", alsoCategory: "brunches", title: "Candyland Christmas Brunch", titleAr: "برانش الكريسماس كاندي لاند", hours: "12:30 PM to 4:00 PM. Book: 3353 3371", hoursAr: "من 12:30 إلى 4:00 مساءً. للحجز: 3353 3371", venue: "Together & Co, Hilton Garden Inn Bahrain Bay", venueAr: "توغذر آند كو، هيلتون جاردن إن خليج البحرين", url: "https://www.newsofbahrain.com/en/article/a-season-of-sweet-surprises", imageUrl: "/whats-on/xmas-hilton-garden.jpg", imageCredit: "Hilton Garden Inn Bahrain Bay" },
  { ...christmas, id: "xmas-cut-2026", title: "Christmas at CUT by Wolfgang Puck", titleAr: "الكريسماس في كت من وولفغانغ بوك", hours: "Festive specials 23 to 26 December", hoursAr: "أطباق احتفالية خاصة من 23 إلى 26 ديسمبر", venue: "Four Seasons Hotel Bahrain Bay", venueAr: "فندق فورسيزونز خليج البحرين", url: "https://www.fourseasons.com/bahrain/seasonal/christmas/", imageUrl: "/whats-on/xmas-cut.jpg", imageCredit: "Four Seasons Hotel Bahrain Bay" },

  { ...nye, id: "nye-celebrate-bahrain-2026", alsoCategory: "family-festivals", featured: true, title: "Celebrate Bahrain Fireworks Guide", titleAr: "دليل عروض الألعاب النارية لختام أعياد البحرين", hours: "At midnight", hoursAr: "عند منتصف الليل", venue: "7 places: Bahrain World Trade Center, Bahrain Harbour, Bahrain Bay, Bahrain Bay 1, Four Seasons Bahrain Bay, Marassi Al Bahrain, The Avenues", venueAr: "7 مواقع: مركز البحرين التجاري العالمي، البحرين هاربر، خليج البحرين، خليج البحرين 1، فورسيزونز خليج البحرين، مراسي البحرين، الأفنيوز", free: true, url: "https://www.instagram.com/p/Dhc8W6MlYrn/", imageUrl: "/whats-on/nye-celebrate.jpg", gallery: [1, 2, 3, 4, 5, 6, 7, 8].map((number) => `/whats-on/fireworks-guide-${number}.jpg`), imageCredit: "Calendar Bahrain, Bahrain Tourism and Exhibitions Authority", checked: "2026-12-28" },
  { ...nye, id: "nye-bling-bling-2026", title: "The Royal Dynasty: New Year's Eve with DJ Salem", titleAr: "السلالة الملكية: ليلة رأس السنة مع دي جي سالم", hours: "Book: 3355 2252", hoursAr: "للحجز: 3355 2252", venue: "Bling Bling, The Elite Waves", venueAr: "بلينغ بلينغ، ذا إيليت ويفز", url: "https://www.instagram.com/reel/Dg7rSAsxQ_a/", imageUrl: "/whats-on/nye-bling-bling.jpg", imageCredit: "Bling Bling", checked: "2026-12-28" },
  { ...nye, id: "nye-stage-2026", title: "The Grand Finale New Year's Eve with DJ Abdullah Al Eissa", titleAr: "الختام الكبير: ليلة رأس السنة مع دي جي عبدالله العيسى", hours: "From 9:00 PM. Book: 3355 2271", hoursAr: "من 9:00 مساءً. للحجز: 3355 2271", venue: "Stage Bahrain", venueAr: "ستيج البحرين", url: "https://www.instagram.com/reel/DgiJZDCqbb7/", imageUrl: "/whats-on/nye-stage.jpg", imageCredit: "Stage Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-sofitel-2026", title: "One Thousand & One Nights New Year's Eve Gala Dinner", titleAr: "عشاء رأس السنة: ألف ليلة وليلة", hours: "9:00 PM to 3:00 AM. Book: 1763 6363", hoursAr: "من 9:00 مساءً إلى 3:00 صباحًا. للحجز: 1763 6363", venue: "Sofitel Bahrain Zallaq", venueAr: "سوفيتل البحرين الزلاق", url: "https://www.instagram.com/p/DgPcoviEZtq/", imageUrl: "/whats-on/nye-sofitel.jpg", imageCredit: "Sofitel Bahrain Zallaq", checked: "2026-12-28" },
  { ...nye, id: "nye-byblos-2026", title: "White Sensation New Year's Eve at Byblos", titleAr: "ليلة رأس السنة البيضاء في بيبلوس", hours: "9:00 PM to 2:00 AM. Book: 1711 5500", hoursAr: "من 9:00 مساءً إلى 2:00 صباحًا. للحجز: 1711 5500", venue: "Byblos, Four Seasons Hotel Bahrain Bay", venueAr: "بيبلوس، فندق فورسيزونز خليج البحرين", url: "https://fsbahrain.hflip.co/festive-season.html", imageUrl: "/whats-on/nye-byblos.jpg", imageCredit: "Four Seasons Hotel Bahrain Bay", checked: "2026-12-28" },
  { ...nye, id: "nye-raffles-2026", title: "A Refined Farewell to the Year", titleAr: "وداع راقٍ للعام", hours: "From 7:30 PM. Book: 1784 5000", hoursAr: "من 7:30 مساءً. للحجز: 1784 5000", venue: "Palma, Raffles Al Areen Palace Bahrain", venueAr: "بالما، رافلز قصر العرين البحرين", url: "https://www.instagram.com/p/DgW9yp8ET4_/", imageUrl: "/whats-on/nye-raffles.jpg", imageCredit: "Raffles Al Areen Palace Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-sushisamba-2026", title: "Sambazonia Tokyo Glow New Year's Eve", titleAr: "سامبازونيا طوكيو جلو: ليلة رأس السنة", hours: "From 9:00 PM. Book: 3377 9979", hoursAr: "من 9:00 مساءً. للحجز: 3377 9979", venue: "SUSHISAMBA, Conrad Bahrain", venueAr: "سوشيسامبا، كونراد البحرين", url: "https://www.instagram.com/reel/Dg96TXHIEzm/", imageUrl: "/whats-on/nye-sushisamba.jpg", imageCredit: "SUSHISAMBA Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-hawar-2026", title: "New Year's Eve Gala at Hawar Resort", titleAr: "حفل رأس السنة في منتجع حوار", hours: "8:00 PM to 2:00 AM. Book: 7799 9922", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا. للحجز: 7799 9922", venue: "Hawar Resort by Mantis", venueAr: "منتجع حوار من مانتيس", url: "https://online.fliphtml5.com/HawarResortbyMantis/Festive-Brochure/", imageUrl: "/whats-on/nye-hawar.jpg", imageCredit: "Hawar Resort by Mantis", checked: "2026-12-28" },
  { ...nye, id: "nye-cocoluna-2026", title: "New Year's Eve at Cocoluna", titleAr: "ليلة رأس السنة في كوكولونا", hours: "7:00 PM to 1:00 AM. Book: 3369 2013", hoursAr: "من 7:00 مساءً إلى 1:00 صباحًا. للحجز: 3369 2013", venue: "Cocoluna Lounge, Hilton Bahrain, Juffair", venueAr: "كوكولونا لاونج، هيلتون البحرين، الجفير", url: "https://www.instagram.com/p/DhS6sGaCCiy/", imageUrl: "/whats-on/nye-cocoluna.jpg", imageCredit: "Hilton Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-k-lounge-2026", title: "New Year's Eve Masquerade Party", titleAr: "حفلة رأس السنة التنكرية", hours: "From 8:00 PM. Book: 3602 1846", hoursAr: "من 8:00 مساءً. للحجز: 3602 1846", venue: "The K Lounge, The K Hotel", venueAr: "ذا كي لاونج، فندق ذا كي", url: "https://www.instagram.com/p/DfzjJMWCB-d/", imageUrl: "/whats-on/nye-k-lounge.jpg", imageCredit: "The K Hotel", checked: "2026-12-28" },
  { ...nye, id: "nye-opa-2026", title: "OPA! A Greek New Year's Eve", titleAr: "أوبا! ليلة رأس السنة اليونانية", hours: "From 7:00 PM, party from 10:00 PM. Book: 3355 5244", hoursAr: "من 7:00 مساءً، والحفلة من 10:00 مساءً. للحجز: 3355 5244", venue: "OPA Bahrain", venueAr: "أوبا البحرين", url: "https://www.instagram.com/reel/Dguyk7rNbmQ/", imageUrl: "/whats-on/nye-opa.jpg", imageCredit: "OPA Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-jumeirah-2026", title: "New Year's Eve Celestial Gala Dinner", titleAr: "عشاء سيليستيال لرأس السنة", hours: "8:00 PM to 1:00 AM. Book: 3366 3464", hoursAr: "من 8:00 مساءً إلى 1:00 صباحًا. للحجز: 3366 3464", venue: "Obab Al Bahar, Jumeirah Gulf of Bahrain", venueAr: "عباب البحر، جميرا خليج البحرين", url: "https://www.jumeirah.com/en/stay/bahrain/jumeirah-gulf-of-bahrain/exclusive-offers/offer/dine/new-years-eve-gala", imageUrl: "/whats-on/nye-jumeirah.jpg", imageCredit: "Jumeirah Gulf of Bahrain", checked: "2026-12-28" },
  { ...nye, id: "nye-gulf-hotel-2026", title: "Viva La Fiesta New Year's Eve", titleAr: "فيفا لا فييستا: ليلة رأس السنة", hours: "Book: 1774 6425", hoursAr: "للحجز: 1774 6425", venue: "Al Waha, Gulf Hotel Bahrain", venueAr: "الواحة، فندق الخليج البحرين", url: "https://www.bahrain-confidential.com/new-years-eve-in-bahrain-2026/", imageUrl: "/whats-on/nye-gulf-hotel.jpg", imageCredit: "Gulf Hotel Bahrain", checked: "2026-12-28" },
  { ...base, id: "isa-al-kabeer-2026", category: "exhibitions", from: "2026-10-21", to: "2027-04-21", title: "Isa Al Kabeer Exhibition", titleAr: "معرض عيسى الكبير", hours: "9:00 AM to 6:00 PM, closed on Tuesdays", hoursAr: "من 9:00 صباحًا إلى 6:00 مساءً، مغلق أيام الثلاثاء", venue: "Bahrain National Museum", venueAr: "متحف البحرين الوطني", url: "https://www.bahrain.com/en/isa-al-kabeer-exhibition", imageUrl: "/whats-on/isa-al-kabeer.jpg", imageCredit: "Bahrain Tourism and Exhibitions Authority", checked: "2026-12-28" },
  { ...base, id: "drag-racing-3-2027", category: "sports", from: "2027-01-07", to: "2027-01-08", title: "Bahrain Drag Racing Championship, Round 3", titleAr: "بطولة البحرين لسباقات السرعة، الجولة 3", hours: "4:00 PM to 11:00 PM", hoursAr: "من 4:00 مساءً إلى 11:00 مساءً", venue: "Bahrain International Circuit", venueAr: "حلبة البحرين الدولية", url: "https://www.bahraingp.com/blog/events/bahrain-drag-racing-championship/", imageUrl: "/whats-on/drag-racing.jpg", imageCredit: "Bahrain International Circuit", checked: "2026-12-28" },
  { ...base, id: "touring-car-4-2027", category: "sports", from: "2027-01-15", to: "2027-01-15", title: "Bahrain Touring Car Challenge, Round 4", titleAr: "تحدي البحرين للسيارات السياحية، الجولة 4", hours: "Daytime", hoursAr: "خلال النهار", venue: "Bahrain International Circuit", venueAr: "حلبة البحرين الدولية", url: "https://www.bahraingp.com/blog/events/bahrain-touring-car-challenge/", imageUrl: "/whats-on/touring-car.jpg", imageCredit: "Bahrain International Circuit", checked: "2026-12-28" },
  { ...base, id: "touring-car-5-2027", category: "sports", from: "2027-01-29", to: "2027-01-29", title: "Bahrain Touring Car Challenge, Round 5", titleAr: "تحدي البحرين للسيارات السياحية، الجولة 5", hours: "Daytime", hoursAr: "خلال النهار", venue: "Bahrain International Circuit", venueAr: "حلبة البحرين الدولية", url: "https://www.bahraingp.com/blog/events/bahrain-touring-car-challenge/", imageUrl: "/whats-on/touring-car.jpg", imageCredit: "Bahrain International Circuit", checked: "2026-12-28" },
  { ...base, id: "sooraj-santhosh-2027", category: "concerts", from: "2027-01-16", to: "2027-01-16", title: "Sooraj Santhosh Live", titleAr: "سوراج سانتوش مباشرة", hours: "", hoursAr: "", venue: "Gulf Convention Centre, Gulf Hotel Bahrain", venueAr: "مركز الخليج للمؤتمرات، فندق الخليج البحرين", url: "https://allevents.in/al-manamah/sooraj-santhosh-live-in-bahrain/2600031360952058", imageUrl: "/whats-on/sooraj-santhosh.jpg", imageCredit: "C2GR", checked: "2026-12-28" },
  { ...base, id: "drama-factory-2027", category: "comedy", from: "2027-01-27", to: "2027-01-27", title: "Drama Factory with Imran Al Aradi", titleAr: "دراما فاكتوري مع عمران العرادي", hours: "Doors 6:30 PM, show 7:30 PM. 21+", hoursAr: "الأبواب 6:30 مساءً، العرض 7:30 مساءً. 21+", venue: "Downtown Bar, InterContinental Bahrain", venueAr: "داون تاون بار، إنتركونتيننتال البحرين", url: "https://www.imrancomedy.com/", imageUrl: "/whats-on/drama-factory.jpg", imageCredit: "Imran Al Aradi", checked: "2026-12-28" },
  { ...base, id: "bollyverse-2027", category: "nightlife", from: "2027-01-29", to: "2027-01-29", title: "Bollyverse Outdoor Fest", titleAr: "مهرجان بوليفيرس في الهواء الطلق", hours: "From 3:00 PM. Book: 3325 0007", hoursAr: "من 3:00 مساءً. للحجز: 3325 0007", venue: "Captain Jack's, Elite Seef Residence & Hotel", venueAr: "كابتن جاكس، فندق إيليت السيف", url: "https://allevents.in/al-manamah/bollyverse-outdoor-fest-2027-at-captain-jacks-elite-seef-residence-hotel-bahrain/2600031360952707", imageUrl: "/whats-on/bollyverse.jpg", imageCredit: "Captain Jack's", checked: "2026-12-28" },
  { ...base, id: "factory-run-2027", category: "sports", from: "2027-02-06", to: "2027-02-06", alsoCategory: "family-festivals", title: "The Factory Run", titleAr: "ذا فاكتوري رن", hours: "10K, team relay, kids and family runs", hoursAr: "10 كم، سباق التتابع، سباقات الأطفال والعائلة", venue: "Exhibition World Bahrain, Sakhir", venueAr: "مركز البحرين العالمي للمعارض، الصخير", url: "https://www.instagram.com/p/DcjR9ScgBBs/", imageUrl: "/whats-on/factory-run.jpg", imageCredit: "The Factory Run", checked: "2026-12-28" },
  { ...nye, id: "nye-ritz-2026", title: "Open Air NYE Celebration", titleAr: "احتفال رأس السنة في الهواء الطلق", hours: "From 8:00 PM", hoursAr: "من 8:00 مساءً", venue: "The Ritz-Carlton, Bahrain", venueAr: "فندق الريتز كارلتون، البحرين", url: "https://www.bahrain-confidential.com/new-years-eve-in-bahrain-2026/", imageUrl: "/whats-on/nye-ritz.jpg", imageCredit: "The Ritz-Carlton, Bahrain" },
  { ...nye, id: "nye-address-2026", title: "NYE Fireworks Gala Dinner", titleAr: "عشاء رأس السنة مع الألعاب النارية", hours: "8:00 PM to midnight", hoursAr: "من 8:00 مساءً حتى منتصف الليل", venue: "Address Beach Resort Bahrain", venueAr: "منتجع العنوان بيتش البحرين", url: "https://www.addresshotels.com/en/offers/new-years-eve-fireworks-gala-dinner-at-address-beach-resort-bahrain-2/", imageUrl: "/whats-on/nye-address.jpg", imageCredit: "Address Hotels" },
  { ...nye, id: "nye-diplomat-2026", title: "NYE Viva La Fiesta!", titleAr: "فيفا لا فييستا: ليلة رأس السنة", hours: "8:00 PM to 2:00 AM", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا", venue: "The Diplomat Radisson Blu, Manama", venueAr: "فندق الدبلومات راديسون بلو، المنامة", url: "https://www.bahrain-confidential.com/new-years-eve-in-bahrain-2026/", imageUrl: "/whats-on/nye-diplomat.jpg", imageCredit: "The Diplomat Radisson Blu" },
  { ...nye, id: "nye-intercontinental-2026", title: "Electric Fantasy NYE Party", titleAr: "حفلة إلكتريك فانتسي لرأس السنة", hours: "From 9:00 PM", hoursAr: "من 9:00 مساءً", venue: "InterContinental Bahrain", venueAr: "فندق إنتركونتيننتال البحرين", url: "https://www.bahrain-confidential.com/new-years-eve-in-bahrain-2026/", imageUrl: "/whats-on/nye-intercontinental.jpg", imageCredit: "InterContinental Bahrain" },
  { ...nye, id: "nye-movenpick-2026", title: "Disco Fever NYE Gala Dinner", titleAr: "ديسكو فيفر: عشاء رأس السنة", hours: "8:00 PM to 2:00 AM", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا", venue: "Mövenpick Hotel Bahrain", venueAr: "فندق موفنبيك البحرين", url: "https://fact-magazine.com/2027-nye-in-bahrain-dine-and-party-in-style-at-these-venues/", imageUrl: "/whats-on/nye-movenpick.jpg", imageCredit: "Mövenpick Hotel Bahrain" },
  { ...nye, id: "nye-palavra-2026", title: "New Year's Eve Gala Dinner at Palavra", titleAr: "عشاء رأس السنة في بالافرا", hours: "8:00 PM to 2:00 AM", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا", venue: "Palavra Resort, Reef Island", venueAr: "منتجع بالافرا، جزيرة الريف", url: "https://www.instagram.com/palavraresortbahrain/", imageUrl: "/whats-on/nye-palavra.jpg", imageCredit: "Palavra Resort" },
  { ...nye, id: "nye-oliveto-2026", title: "New Year's Eve with Eddy Deeb", titleAr: "ليلة رأس السنة مع إيدي ديب", hours: "Doors 8:30 PM, show 10:30 PM. Ages 18 and over", hoursAr: "فتح الأبواب 8:30 مساءً، والعرض 10:30 مساءً. للأعمار 18 فما فوق", venue: "Oliveto, Adliya", venueAr: "أوليفيتو، العدلية", url: "https://www.instagram.com/olivetobahrain/", imageUrl: "/whats-on/nye-oliveto.jpg", imageCredit: "Oliveto" },
  { ...nye, id: "nye-art-hotel-2026", title: "Beach Sparks NYE Party", titleAr: "حفلة بيتش سباركس لرأس السنة", hours: "8:00 PM to 2:00 AM", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا", venue: "The Art Hotel & Resort, Amwaj Islands", venueAr: "فندق ومنتجع آرت، جزر أمواج", url: "https://allevents.in/muharraq/beach-sparks-nye-party-at-the-beach-the-art-hotel-and-resort-amwaj-islands/2600031128195731", imageUrl: "/whats-on/nye-art-hotel.jpg", imageCredit: "The Art Hotel & Resort" },
  { ...nye, id: "nye-four-seasons-2026", title: "A Sky-High New Year's Eve", titleAr: "ليلة رأس السنة من الطابق الخمسين", hours: "From 7:00 PM", hoursAr: "من 7:00 مساءً", venue: "re/Asian Cuisine, Four Seasons Bahrain Bay", venueAr: "مطعم ري/إيجن، فورسيزونز خليج البحرين", url: "https://www.fourseasons.com/bahrain/seasonal/new-year/", imageUrl: "/whats-on/nye-four-seasons.jpg", imageCredit: "Four Seasons Hotel Bahrain Bay" },
  { ...nye, id: "nye-dublin-2026", title: "New Year's Countdown at Dublin Lounge", titleAr: "العد التنازلي لرأس السنة في دبلن لاونج", hours: "Doors 9:00 PM", hoursAr: "فتح الأبواب 9:00 مساءً", venue: "Dublin Lounge, Juffair", venueAr: "دبلن لاونج، الجفير", url: "https://www.instagram.com/rameepalace/", imageUrl: "/whats-on/nye-dublin.jpg", imageCredit: "Dublin Lounge" },
  { ...nye, id: "nye-klub360-2026", title: "NYE 2027 at Klub360", titleAr: "ليلة رأس السنة في كلوب 360", hours: "Doors 8:00 PM", hoursAr: "فتح الأبواب 8:00 مساءً", venue: "Klub360, Elite Crystal Hotel, Juffair", venueAr: "كلوب 360، فندق إيليت كريستال، الجفير", url: "https://www.instagram.com/klub360/", imageUrl: "/whats-on/nye-klub360.jpg", imageCredit: "Klub360" },
  { ...nye, id: "nye-azul-2026", title: "Azul's New Year's Eve with Nada Basnaly", titleAr: "رأس السنة في أزول مع ندى بسنلي", hours: "Doors 7:00 PM. Ages 21 and over", hoursAr: "فتح الأبواب 7:00 مساءً. للأعمار 21 فما فوق", venue: "Azul Beach", venueAr: "شاطئ أزول", url: "https://www.instagram.com/azulbeachbahrain/", imageUrl: "/whats-on/nye-azul.jpg", imageCredit: "Azul Beach" },
  { ...nye, id: "nye-sinaloa-2026", title: "Carnaval de Medianoche at Sinaloa", titleAr: "كرنفال منتصف الليل في سينالوا", hours: "Doors 8:00 PM. Ages 21 and over", hoursAr: "فتح الأبواب 8:00 مساءً. للأعمار 21 فما فوق", venue: "Sinaloa by ElChapo Rooftop Lounge", venueAr: "سينالوا إل تشابو روف توب لاونج", url: "https://eatapp.co/el-chapo-e4a458", imageUrl: "/whats-on/nye-sinaloa.jpg", imageCredit: "Sinaloa by ElChapo" },
  { ...nye, id: "nye-zyra-2026", title: "New Year's Eve at Zyra with DJ Antika", titleAr: "رأس السنة في زيرا مع دي جي أنتيكا", hours: "From 8:00 PM. Ages 21 and over", hoursAr: "من 8:00 مساءً. للأعمار 21 فما فوق", venue: "Zyra Lounge, Adliya", venueAr: "زيرا لاونج، العدلية", url: "https://www.instagram.com/zyrabahrain/", imageUrl: "/whats-on/nye-zyra.jpg", imageCredit: "Zyra Lounge" },
  { ...nye, id: "nye-society-2026", title: "Bollywood Nights New Year's Eve", titleAr: "ليلة بوليوود لرأس السنة", hours: "9:00 PM to 2:00 AM", hoursAr: "من 9:00 مساءً إلى 2:00 صباحًا", venue: "Society Club Lounge, Hilton Bahrain, Juffair", venueAr: "سوسايتي كلوب لاونج، هيلتون البحرين، الجفير", url: "https://allevents.in/al-manamah/bollywood-nights-new-years-eve-2027-at-society-club-lounge-by-hilton-juffair/2600031278065303", imageUrl: "/whats-on/nye-society.jpg", imageCredit: "Society Club Lounge" },
  { ...nye, id: "nye-teres-2026", title: "OFF Presents: NYE with Lamache", titleAr: "أوف تقدم: رأس السنة مع لاماش", hours: "Doors 8:00 PM. Ages 21 and over", hoursAr: "فتح الأبواب 8:00 مساءً. للأعمار 21 فما فوق", venue: "Teres, JJ's Irish Restaurant, Adliya", venueAr: "تيريس، جي جيز، العدلية", url: "https://www.instagram.com/teresbahrain/", imageUrl: "/whats-on/nye-teres.jpg", imageCredit: "OFF / Teres" },
  { ...nye, id: "nye-solymar-2026", title: "New Year's Eve at Solymar Beach", titleAr: "رأس السنة في شاطئ سوليمار", hours: "8:00 PM to 2:00 AM. Ages 21 and over", hoursAr: "من 8:00 مساءً إلى 2:00 صباحًا. للأعمار 21 فما فوق", venue: "Solymar Beach, Amwaj Islands", venueAr: "شاطئ سوليمار، جزر أمواج", url: "https://solymarbahrain.com/event/new-years-eve-party-2027", imageUrl: "/whats-on/nye-solymar.jpg", imageCredit: "Solymar Beach" },
  { ...nye, id: "nye-ourania-2026", title: "Mykonos Midnight at Ourania", titleAr: "ليلة ميكونوس في أورانيا", hours: "Doors 8:00 PM", hoursAr: "فتح الأبواب 8:00 مساءً", venue: "Ourania Greek Rooftop Lounge", venueAr: "أورانيا روف توب لاونج", url: "https://allevents.in/al-manamah/mykonos-midnight-new-years-eve-at-ourania-rooftop-bahrain/2600031303468225", imageUrl: "/whats-on/nye-ourania.jpg", imageCredit: "Ourania Rooftop" },
  { ...nye, id: "nye-nebos-2026", title: "New Year's Eve at Nebo's", titleAr: "رأس السنة في نيبوز", hours: "Doors 9:00 PM. Ages 21 and over", hoursAr: "فتح الأبواب 9:00 مساءً. للأعمار 21 فما فوق", venue: "Nebo's Lounge, Manama", venueAr: "نيبوز لاونج، المنامة", url: "https://www.instagram.com/nebosbahrain/", imageUrl: "/whats-on/nye-nebos.jpg", imageCredit: "Nebo's" },
  { ...nye, id: "nye-hilton-garden-2026", title: "New Year's Eve Dinner at Hilton Garden Inn", titleAr: "عشاء رأس السنة في هيلتون جاردن إن", hours: "7:00 PM to 1:00 AM. Book: 3353 3371", hoursAr: "من 7:00 مساءً إلى 1:00 صباحًا. للحجز: 3353 3371", venue: "Together & Co, Hilton Garden Inn Bahrain Bay", venueAr: "توغذر آند كو، هيلتون جاردن إن خليج البحرين", url: "https://www.newsofbahrain.com/en/article/a-season-of-sweet-surprises", imageUrl: "/whats-on/nye-hilton-garden.jpg", imageCredit: "Hilton Garden Inn Bahrain Bay" },
  { ...nye, id: "nye-hilton-juffair-2026", title: "Hollywood New Year's Eve Party", titleAr: "حفلة هوليوود لرأس السنة", hours: "Live band, DJ and midnight countdown. Book: 3369 2013", hoursAr: "فرقة حية ودي جي وعد تنازلي لمنتصف الليل. للحجز: 3369 2013", venue: "Origin Kitchen & Culture, Hilton Bahrain, Juffair", venueAr: "أوريجن كيتشن، هيلتون البحرين، الجفير", url: "https://www.bahrainnights.com/events/hollywood-new-years-eve-party-mxwwzena", imageUrl: "/whats-on/nye-hilton-juffair.webp", imageCredit: "Origin Kitchen & Culture, Hilton Bahrain", checked: "2026-12-25" },

  { ...brunch, id: "brunch-four-seasons", title: "Bay Kitchen Family Brunch", titleAr: "برانش العائلة في باي كيتشن", hours: "1:00 PM to 4:00 PM. Book: 1711 5500", hoursAr: "من 1:00 إلى 4:00 مساءً. للحجز: 1711 5500", venue: "Four Seasons Hotel Bahrain Bay", venueAr: "فندق فورسيزونز خليج البحرين", imageUrl: "/whats-on/brunch-four-seasons.jpg", imageCredit: "Four Seasons Hotel Bahrain Bay" },
  { ...brunch, id: "brunch-ritz", title: "Bella Italia Brunch at Primavera", titleAr: "برانش بيلا إيطاليا في بريمافيرا", hours: "12:30 PM to 4:00 PM. Book: 1758 6452", hoursAr: "من 12:30 إلى 4:00 مساءً. للحجز: 1758 6452", venue: "The Ritz-Carlton, Bahrain", venueAr: "فندق الريتز كارلتون، البحرين", imageUrl: "/whats-on/brunch-ritz.jpg", imageCredit: "The Ritz-Carlton, Bahrain" },
  { ...brunch, id: "brunch-sushisamba", title: "SUSHISAMBA Brunch", titleAr: "برانش سوشي سامبا", repeats: "Every Friday and Saturday", repeatsAr: "كل جمعة وسبت", hours: "1:00 PM to 4:00 PM. Book: 3377 9979", hoursAr: "من 1:00 إلى 4:00 مساءً. للحجز: 3377 9979", venue: "SUSHISAMBA, Conrad Bahrain", venueAr: "سوشي سامبا، فندق كونراد البحرين", imageUrl: "/whats-on/brunch-sushisamba.jpg", imageCredit: "SUSHISAMBA Bahrain" },
  { ...brunch, id: "brunch-roka", title: "ROKA Family Brunch", titleAr: "برانش العائلة في روكا", repeats: "Every Friday and Saturday", repeatsAr: "كل جمعة وسبت", hours: "From 12:00 PM. Book: 1334 3334", hoursAr: "من 12:00 ظهرًا. للحجز: 1334 3334", venue: "ROKA, Bahrain Harbour", venueAr: "روكا، مرفأ البحرين", imageUrl: "/whats-on/brunch-roka.jpg", imageCredit: "ROKA Bahrain" },
  { ...brunch, id: "brunch-jumeirah", title: "J Brunch at Obab Al Bahar", titleAr: "جي برانش في عباب البحر", hours: "1:00 PM to 5:00 PM. Book: 3366 3464", hoursAr: "من 1:00 إلى 5:00 مساءً. للحجز: 3366 3464", venue: "Jumeirah Gulf of Bahrain", venueAr: "جميرا خليج البحرين", imageUrl: "/whats-on/brunch-jumeirah.jpg", imageCredit: "Jumeirah Gulf of Bahrain" },
  { ...brunch, id: "brunch-legendz", title: "Legendz Tableside Brunch", titleAr: "برانش ليجندز", hours: "12:00 PM to 4:00 PM. Book: 1722 7777", hoursAr: "من 12:00 ظهرًا إلى 4:00 مساءً. للحجز: 1722 7777", venue: "InterContinental Bahrain", venueAr: "فندق إنتركونتيننتال البحرين", imageUrl: "/whats-on/brunch-legendz.jpg", imageCredit: "InterContinental Bahrain" },
  { ...brunch, id: "brunch-movenpick", title: "Friday Brunch at Silk's", titleAr: "برانش الجمعة في سيلكس", hours: "12:30 PM to 4:00 PM. Book: 3364 0032", hoursAr: "من 12:30 إلى 4:00 مساءً. للحجز: 3364 0032", venue: "Mövenpick Hotel Bahrain", venueAr: "فندق موفنبيك البحرين", imageUrl: "/whats-on/brunch-movenpick.jpg", imageCredit: "Mövenpick Hotel Bahrain" },
  { ...brunch, id: "brunch-sofitel", title: "Saraya Friday Brunch", titleAr: "برانش الجمعة في سرايا", hours: "12:00 PM to 4:00 PM. Book: 3888 5789", hoursAr: "من 12:00 ظهرًا إلى 4:00 مساءً. للحجز: 3888 5789", venue: "Sofitel Bahrain Zallaq", venueAr: "سوفيتيل البحرين الزلاق", imageUrl: "/whats-on/brunch-sofitel.jpg", imageCredit: "Sofitel Bahrain Zallaq" },
  { ...brunch, id: "brunch-hilton", title: "Friday Brunch at Origin Kitchen", titleAr: "برانش الجمعة في أوريجن كيتشن", hours: "1:00 PM to 7:00 PM. Book: 3369 2013", hoursAr: "من 1:00 إلى 7:00 مساءً. للحجز: 3369 2013", venue: "Hilton Bahrain, Juffair", venueAr: "هيلتون البحرين، الجفير", imageUrl: "/whats-on/brunch-hilton.jpg", imageCredit: "Hilton Bahrain" },
  { ...brunch, id: "brunch-claw", title: "CLAW BBQ Friday Brunch", titleAr: "برانش الجمعة في كلو باربكيو", hours: "12:30 PM to 4:00 PM. Book: 3320 8408", hoursAr: "من 12:30 إلى 4:00 مساءً. للحجز: 3320 8408", venue: "CLAW BBQ, Hilton Bahrain, Juffair", venueAr: "كلو باربكيو، هيلتون البحرين، الجفير", imageUrl: "/whats-on/brunch-claw.jpg", imageCredit: "CLAW BBQ" },
  { ...brunch, id: "brunch-cut", title: "CUT Friday Brunch", titleAr: "برانش الجمعة في كت", hours: "12:30 PM to 3:30 PM. Book: 1711 5044", hoursAr: "من 12:30 إلى 3:30 مساءً. للحجز: 1711 5044", venue: "CUT by Wolfgang Puck, Four Seasons Bahrain Bay", venueAr: "كت من وولفغانغ بوك، فورسيزونز خليج البحرين", imageUrl: "/whats-on/brunch-cut.jpg", imageCredit: "CUT by Wolfgang Puck" },
  { ...brunch, id: "brunch-cantina", title: "Cantina Kahlo Brunch", titleAr: "برانش كانتينا كاهلو", repeats: "Every Friday and Saturday", repeatsAr: "كل جمعة وسبت", hours: "1:00 PM to 4:00 PM. Book: 1758 6401", hoursAr: "من 1:00 إلى 4:00 مساءً. للحجز: 1758 6401", venue: "Cantina Kahlo, The Ritz-Carlton", venueAr: "كانتينا كاهلو، الريتز كارلتون", imageUrl: "/whats-on/brunch-cantina.jpg", imageCredit: "The Ritz-Carlton, Bahrain" },
  { ...brunch, id: "brunch-bushido", title: "Bushido Friday Brunch", titleAr: "برانش الجمعة في بوشيدو", hours: "12:30 PM to 3:30 PM. Book: 1758 3555", hoursAr: "من 12:30 إلى 3:30 مساءً. للحجز: 1758 3555", venue: "Bushido by Buddha-Bar, Seef", venueAr: "بوشيدو من بوذا بار، السيف", imageUrl: "/whats-on/brunch-bushido.jpg", imageCredit: "Bushido by Buddha-Bar" },
  { ...brunch, id: "brunch-kaya", title: "Kaya Brunch", titleAr: "برانش كايا", repeats: "Every Friday and Saturday", repeatsAr: "كل جمعة وسبت", hours: "Friday 1:00 PM to 5:00 PM, Saturday 3:00 PM to 7:00 PM. Book: 1717 1722", hoursAr: "الجمعة من 1:00 إلى 5:00 مساءً، السبت من 3:00 إلى 7:00 مساءً. للحجز: 1717 1722", venue: "Kaya Restaurant & Lounge", venueAr: "مطعم ولاونج كايا", imageUrl: "/whats-on/brunch-kaya.jpg", imageCredit: "Kaya Restaurant & Lounge" },
  { ...brunch, id: "brunch-mcgettigans", title: "McGettigan's Friday Brunch", titleAr: "برانش الجمعة في ماكجيتيجانز", hours: "12:00 PM to 4:00 PM. Book: 3214 2229", hoursAr: "من 12:00 ظهرًا إلى 4:00 مساءً. للحجز: 3214 2229", venue: "McGettigan's, Adliya", venueAr: "ماكجيتيجانز، العدلية", imageUrl: "/whats-on/brunch-mcgettigans.jpg", imageCredit: "McGettigan's Bahrain" },

  { ...alDana, id: "fadel-chaker-2027", hidden: true, featured: true, draw: { tickets: 2, closes: "2027-01-07T23:59:00+03:00", announced: "2027-01-08", video: "/whats-on/fadel-draw.mp4" }, title: "Fadel Chaker & Mohamed Chaker", titleAr: "فضل شاكر ومحمد شاكر", from: "2027-01-08", to: "2027-01-08", url: "https://www.beyonaldana.com.bh/event/fadel-chaker/", imageUrl: "/whats-on/fadel.jpg", imageCredit: "Beyon Al Dana Amphitheatre" },
  { ...circuit, id: "darts-masters-2027", title: "Bahrain Darts Masters", titleAr: "بطولة البحرين ماسترز للسهام", from: "2027-01-14", to: "2027-01-15", url: "https://www.bahraingp.com/blog/events/bahrain-darts-masters-2/", imageUrl: "/whats-on/darts.jpg", imageCredit: "Bahrain International Circuit" },
  { ...ewb, id: "autumn-fair-2027", title: "Autumn Fair", titleAr: "معرض الخريف", category: "family-festivals", alsoCategory: "exhibitions", from: "2027-01-24", to: "2027-02-02", url: "https://www.ewbahrain.com/Events/2027/AutumnFair", imageUrl: "/whats-on/autumn.jpg", imageCredit: "Exhibition World Bahrain" },
  { ...circuit, id: "bahrain-gp-2027", title: "Bahrain Grand Prix 2027", titleAr: "جائزة البحرين الكبرى 2027", from: "2027-03-12", to: "2027-03-14", url: "https://www.bahraingp.com/blog/events/f1-2027/", imageUrl: "/whats-on/gp.jpg", imageCredit: "Bahrain International Circuit" },
  { ...alDana, id: "andre-rieu-2027", title: "André Rieu", titleAr: "أندريه ريو", from: "2027-03-19", to: "2027-03-19", url: "https://www.beyonaldana.com.bh/event/andre-rieu-2/", imageUrl: "/whats-on/rieu.jpg", imageCredit: "Beyon Al Dana Amphitheatre" },
  { ...ewb, id: "garden-show-2027", title: "Bahrain International Garden Show", titleAr: "معرض البحرين الدولي للحدائق", category: "family-festivals", alsoCategory: "exhibitions", from: "2027-03-25", to: "2027-03-28", url: "https://www.ewbahrain.com/Events/2027/BahrainInternationalGardenShow", imageUrl: "/whats-on/garden.jpg", imageCredit: "Exhibition World Bahrain" },
  { ...alDana, id: "naika-2027", title: "Naïka", titleAr: "نايكا", from: "2027-03-26", to: "2027-03-26", venue: "The Desert Garden, Beyon Al Dana", venueAr: "ذا ديزرت غاردن، بيون الدانة", url: "https://www.beyonaldana.com.bh/event/naika/", imageUrl: "/whats-on/naika.jpg", imageCredit: "Beyon Al Dana Amphitheatre" },
];

/** Pictures in public/whats-on without writing on them. The app may crop these to fill the whole screen; it shows every other one whole. */
const photosWithoutWriting = new Set(["aali-mall", "ajwa", "autumn", "darts", "drag-racing", "farmers", "garden", "gp", "hawa", "heritage", "isa-al-kabeer", "mouj", "muharraq", "nye-address", "nye-celebrate", "nye-jumeirah", "touring-car", "xmas-hawar"]);
export function isPhotoWithoutWriting(item: Pick<WhatsOnItem, "imageUrl">) {
  return photosWithoutWriting.has(/\/whats-on\/([\w-]+)\.jpg$/.exec(item.imageUrl)?.[1] ?? "");
}

/** Today's date in Bahrain, YYYY-MM-DD. */
export function bahrainToday(now = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function addDays(day: string, days: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** The name of an event's main category. */
export function whatsOnCategoryLabel(item: Pick<WhatsOnItem, "category">, locale: string) {
  const found = whatsOnCategories.find((entry) => entry.slug === item.category);
  return locale === "ar" ? found?.labelAr : found?.label;
}

/** Events that have not ended: those already running, then the soonest. Ties keep their order in the list. */
export function currentWhatsOn(items: WhatsOnItem[], today = bahrainToday()) {
  const next = (item: WhatsOnItem) => (item.from > today ? item.from : today);
  return items.filter((item) => !item.hidden && item.to >= today).sort((a, b) => next(a).localeCompare(next(b)));
}

/** "This week" is anything already running or starting within seven days. */
export function splitWhatsOn(items: WhatsOnItem[], today = bahrainToday()) {
  const limit = addDays(today, 7);
  return { now: items.filter((item) => item.from <= limit), later: items.filter((item) => item.from > limit) };
}

export function whatsOnDay(day: string, locale: string, options: Intl.DateTimeFormatOptions) {
  return new Date(`${day}T09:00:00Z`).toLocaleDateString(locale === "ar" ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", ...options });
}

export function whatsOnDates(item: Pick<WhatsOnItem, "from" | "to" | "repeats" | "repeatsAr">, locale: string) {
  const repeats = (locale === "ar" && item.repeatsAr) || item.repeats;
  if (repeats) return repeats;
  const full = { day: "numeric", month: "short", year: "numeric" } as const;
  if (item.from === item.to) return whatsOnDay(item.from, locale, full);
  return `${whatsOnDay(item.from, locale, { day: "numeric", month: "short" })} – ${whatsOnDay(item.to, locale, full)}`;
}
