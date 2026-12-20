import type { LucideIcon } from "lucide-react";
import { Building2, Presentation, Ticket, Users } from "lucide-react";

type Copy = { en: string; ar: string };

export type ServiceInfo = {
  slug: string;
  /** English name, also used in the email subject when someone sends a request. */
  name: string;
  icon: LucideIcon;
  title: Copy;
  short: Copy;
  intro: Copy;
  points: Array<{ title: Copy; body: Copy }>;
};

export const services: ServiceInfo[] = [
  {
    slug: "corporate-events",
    name: "Corporate Events",
    icon: Building2,
    title: { en: "Corporate Events", ar: "فعاليات الشركات" },
    short: { en: "Conferences, gala dinners, launches and company events, run end to end.", ar: "مؤتمرات وحفلات عشاء وإطلاق منتجات وفعاليات شركات، ندير كل التفاصيل." },
    intro: {
      en: "From the invitation to the last guest at the door, we help your company run events that feel smooth for guests and are easy for your team to follow.",
      ar: "من الدعوة حتى دخول آخر ضيف، نساعد شركتك على تنظيم فعاليات سلسة للضيوف وسهلة المتابعة لفريقك.",
    },
    points: [
      { title: { en: "Invitations and guest lists", ar: "الدعوات وقوائم الضيوف" }, body: { en: "Private guest lists, sign-up links and access codes so only invited guests can register.", ar: "قوائم ضيوف خاصة وروابط تسجيل ورموز دخول حتى يسجّل المدعوون فقط." } },
      { title: { en: "Seating and table plans", ar: "مخططات المقاعد والطاولات" }, body: { en: "We draw your venue's tables and seats so guests can see and pick their place in 3D.", ar: "نرسم طاولات ومقاعد قاعتك ليختار الضيوف أماكنهم ويروها بتقنية ثلاثية الأبعاد." } },
      { title: { en: "QR tickets and door check-in", ar: "تذاكر QR وتسجيل الدخول" }, body: { en: "Every guest gets a QR ticket. Your team scans them at the door with the iTicket app.", ar: "يحصل كل ضيف على تذكرة QR، ويمسحها فريقك عند الباب بتطبيق iTicket." } },
      { title: { en: "Live reports", ar: "تقارير مباشرة" }, body: { en: "See who registered and who arrived, and download the full list as Excel.", ar: "اعرف من سجّل ومن حضر، ونزّل القائمة كاملة بصيغة Excel." } },
    ],
  },
  {
    slug: "exhibitions",
    name: "Exhibitions",
    icon: Presentation,
    title: { en: "Exhibitions", ar: "المعارض" },
    short: { en: "Visitor registration, QR entry and staff for exhibitions and expos.", ar: "تسجيل الزوار والدخول برمز QR وطواقم العمل للمعارض." },
    intro: {
      en: "We handle visitor registration and entry for exhibitions, so your stands stay busy and your doors never queue.",
      ar: "نتولى تسجيل الزوار ودخولهم إلى المعارض، لتبقى أجنحتك مزدحمة وأبوابك بلا طوابير.",
    },
    points: [
      { title: { en: "Online visitor registration", ar: "تسجيل الزوار عبر الإنترنت" }, body: { en: "A branded event page where visitors register or buy tickets before they arrive.", ar: "صفحة فعالية باسمك يسجّل فيها الزوار أو يشترون التذاكر قبل وصولهم." } },
      { title: { en: "Fast entry at every door", ar: "دخول سريع من كل باب" }, body: { en: "Scan QR tickets on phones at several doors at the same time.", ar: "امسح تذاكر QR بالهواتف على عدة أبواب في نفس الوقت." } },
      { title: { en: "Ushers and registration staff", ar: "منظمون وطاقم تسجيل" }, body: { en: "Trained ushers, hosts and promoters for your entrance and stands.", ar: "منظمون ومضيفون ومروّجون مدرَّبون للمدخل والأجنحة." } },
      { title: { en: "Visitor numbers", ar: "أعداد الزوار" }, body: { en: "Follow registrations and arrivals live, and download the visitor list after the show.", ar: "تابع التسجيلات والحضور مباشرة، ونزّل قائمة الزوار بعد المعرض." } },
    ],
  },
  {
    slug: "ticketing",
    name: "Ticketing Services",
    icon: Ticket,
    title: { en: "Ticketing Services", ar: "خدمات التذاكر" },
    short: { en: "Sell tickets online on iTicket with local payments and QR entry.", ar: "بيع التذاكر على iTicket مع الدفع المحلي والدخول برمز QR." },
    intro: {
      en: "List your concert, show or party on iTicket and sell tickets on the website and the iTicket app.",
      ar: "اعرض حفلك أو عرضك أو سهرتك على iTicket وبع التذاكر عبر الموقع وتطبيق iTicket.",
    },
    points: [
      { title: { en: "Your event page", ar: "صفحة فعاليتك" }, body: { en: "Photos, video, details and ticket types on one page in English and Arabic.", ar: "صور وفيديو وتفاصيل وأنواع تذاكر في صفحة واحدة بالعربية والإنجليزية." } },
      { title: { en: "Local payments", ar: "دفع محلي" }, body: { en: "Buyers pay with BENEFIT debit cards or Visa and Mastercard.", ar: "يدفع المشترون ببطاقات بنفت أو فيزا وماستركارد." } },
      { title: { en: "Seats and tables", ar: "المقاعد والطاولات" }, body: { en: "Sell general entry, or let buyers choose their exact seat or table on a map.", ar: "بع تذاكر الدخول العام أو دع المشترين يختارون مقعدهم أو طاولتهم من الخريطة." } },
      { title: { en: "Door scanning and sales reports", ar: "مسح التذاكر وتقارير المبيعات" }, body: { en: "Scan tickets with the iTicket app and follow your sales and arrivals live.", ar: "امسح التذاكر بتطبيق iTicket وتابع مبيعاتك والحضور مباشرة." } },
    ],
  },
  {
    slug: "staffing",
    name: "Staffing",
    icon: Users,
    title: { en: "Staffing", ar: "توفير طواقم العمل" },
    short: { en: "Promoters, ushers, hosts and models for events in Bahrain.", ar: "مروّجون ومنظمون ومضيفون وعارضون للفعاليات في البحرين." },
    intro: {
      en: "Through OneStone Ads we provide trained event staff who represent your brand well, from one promoter to a full team.",
      ar: "عبر ون ستون للإعلان نوفّر طواقم فعاليات مدرَّبة تمثّل علامتك التجارية بأفضل صورة، من مروّج واحد إلى فريق كامل.",
    },
    points: [
      { title: { en: "Promoters", ar: "مروّجون" }, body: { en: "Brand promoters for launches, sampling, malls and activations.", ar: "مروّجون للعلامات التجارية في الإطلاقات والتذوق والمجمعات والفعاليات الترويجية." } },
      { title: { en: "Ushers and hosts", ar: "منظمون ومضيفون" }, body: { en: "Welcome desks, registration, guiding guests and VIP hosting.", ar: "مكاتب الاستقبال والتسجيل وإرشاد الضيوف واستضافة كبار الزوار." } },
      { title: { en: "Models", ar: "عارضون" }, body: { en: "Models for fashion shows, shoots and brand events.", ar: "عارضون لعروض الأزياء والتصوير وفعاليات العلامات التجارية." } },
      { title: { en: "Team supervision", ar: "إشراف على الفريق" }, body: { en: "A supervisor on site so your team arrives on time and follows your brief.", ar: "مشرف في الموقع ليصل الفريق في الوقت ويتبع تعليماتك." } },
    ],
  },
];

export function findService(slug: string) {
  return services.find((service) => service.slug === slug);
}
