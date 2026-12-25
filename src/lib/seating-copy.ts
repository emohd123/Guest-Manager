/** Words on the buyers' seat map and 3D room, in English and Arabic. */

const ARABIC: Record<string, string> = {
  // Buttons and messages
  "Building the room in 3D…": "جارٍ تجهيز القاعة ثلاثية الأبعاد…",
  "3D view is not supported on this device. Use the map view instead.": "العرض ثلاثي الأبعاد غير مدعوم على هذا الجهاز. استخدم الخريطة بدلاً منه.",
  "Back to the whole room": "العودة إلى القاعة كاملة",
  "View from my seat": "المنظر من مقعدي",
  "Pick a seat to see its view": "اختر مقعداً لرؤية المنظر منه",
  "See the view from your seat": "شاهد المنظر من مقعدك",
  "Pick a seat or table first": "اختر مقعداً أو طاولة أولاً",
  "Whole room": "القاعة كاملة",
  "Show the whole room again": "عرض القاعة كاملة مرة أخرى",
  "Tour": "جولة",
  "Stop tour": "إيقاف الجولة",
  "Your view from": "المنظر من",
  "drag to look around": "اسحب للنظر حولك",
  "Drag to turn · scroll or pinch to zoom · right-drag to move": "اسحب للتدوير · مرّر أو قرّب بإصبعين للتكبير · اسحب بالزر الأيمن للتحريك",
  "Continue": "متابعة",
  "selected": "مختار",
  "Close full seat map": "إغلاق خريطة المقاعد",
  "Event details": "تفاصيل الفعالية",
  "Exit full seat map": "الخروج من خريطة المقاعد",
  "Open full seat map": "فتح خريطة المقاعد كاملة",
  "Exit full screen": "الخروج من ملء الشاشة",
  "Exit full map": "إغلاق الخريطة",
  "Open full map": "فتح الخريطة كاملة",
  "Map": "الخريطة",
  "3D": "ثلاثي الأبعاد",
  "Show the room in 3D": "عرض القاعة بشكل ثلاثي الأبعاد",
  "Zoom in": "تكبير",
  "Zoom out": "تصغير",
  "Fit": "ملاءمة",
  "Fit map to view": "ملاءمة الخريطة للشاشة",
  "Remove": "إزالة",
  "Rows go up like stairs": "الصفوف مرتفعة كالدرج",
  "raised rows": "صفوف مرتفعة",
  "Your table": "طاولتك",
  "Your seats": "مقاعدك",
  "Seat total": "المجموع",
  // Seat details
  "table": "طاولة",
  "seat": "مقعد",
  "Seat": "مقعد",
  "Row": "صف",
  "Whole table": "الطاولة كاملة",
  "Wheelchair space": "مكان لكرسي متحرك",
  "All ages unless organizer states otherwise": "لجميع الأعمار ما لم يذكر المنظم غير ذلك",
  "HIGH": "مرتفعة",
  "Sold": "مباع",
  "Not available": "غير متاح",
  "Held": "محجوز مؤقتاً",
  "Unavailable": "غير متاح",
  "Available": "متاح",
  "Selected": "مختار",
};

/** Names the seating map maker fills in by itself. Names an organizer typed stay as typed. */
const ARABIC_DEFAULT_NAMES: Record<string, string> = {
  "stage": "المسرح",
  "bar": "البار",
  "dj": "دي جي",
  "dj booth": "دي جي",
  "entrance": "المدخل",
  "dance floor": "ساحة الرقص",
  "area": "منطقة",
  "hall": "القاعة",
  "main floor": "الطابق الرئيسي",
  "tables": "الطاولات",
  "long tables": "طاولات طويلة",
  "vip": "كبار الشخصيات",
  "regular": "عادي",
  "standard": "عادي",
  "premium": "مميز",
  "front": "الأمامي",
  "left": "اليسار",
  "center": "الوسط",
  "centre": "الوسط",
  "middle": "الوسط",
  "right": "اليمين",
};

export function seatingText(text: string, locale?: string): string {
  return locale === "ar" ? ARABIC[text] ?? text : text;
}

/** A table, section, price group, floor or label name, as shown to buyers. */
export function seatingName(name: string, locale?: string): string {
  if (locale !== "ar" || !name) return name;
  const known = ARABIC_DEFAULT_NAMES[name.trim().toLowerCase()];
  if (known) return known;
  return name
    .replace(/^Tables for (\d+)$/i, "طاولات لـ $1")
    .replace(/^Table (\d+)/i, "طاولة $1")
    .replace(/^Floor (\d+)$/i, "الطابق $1")
    .replace(/^Section (\d+)$/i, "القسم $1");
}

export function seatCountText(count: number, locale?: string): string {
  if (locale !== "ar") return `${count} seats`;
  if (count === 1) return "مقعد واحد";
  if (count === 2) return "مقعدان";
  const lastTwo = count % 100;
  return `${count} ${lastTwo >= 3 && lastTwo <= 10 ? "مقاعد" : "مقعداً"}`;
}
