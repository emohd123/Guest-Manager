"use client";

import { usePublicCopy } from "@/lib/use-public-copy";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState } from "react";
import { trpc } from "@/lib/trpc/client";
import { format } from "date-fns";
import { eventLocalTime, parseDbTimestamp } from "@/lib/timezones";
import { arSA } from "date-fns/locale";
import {
  Calendar,
  MapPin,
  Clock,
  Smartphone,
  Share2,
  ShieldCheck,
  ArrowLeft,
  Info,
  ChevronRight,
  Ticket,
  Star,
  Heart,
  CreditCard,
  Headphones,
  CheckCircle2,
  Music2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { TicketWidget } from "@/components/public/TicketWidget";
import { CoverVideo } from "@/components/shared/CoverVideo";
import { readCoverVideos, WIDE_VIDEO } from "@/lib/cover-video";
import { useComputer } from "@/lib/use-computer";
import { EventMediaSlider } from "@/components/public/EventMediaSlider";
import { Skeleton } from "@/components/ui/skeleton";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { DesignSettings, LineupArtist } from "@/types/event";
import { toast } from "sonner";
import {
  formatMoney,
  getLocalizedText,
  marketplaceLocales,
  normalizeLocale,
} from "@/lib/marketplace";
import { Photo } from "@/components/shared/photo";
import { useFavorites } from "@/components/marketplace/use-favorites";
import { clearSeatHold, readSeatHold, saveSeatHold } from "@/lib/seat-hold-storage";
import { readSeatsIoPricing } from "@/lib/seatsio";
import { readSeatsIoChartKey, readSeatsIoEventKey } from "@/lib/seatsio";
import { loadSupabase } from "@/lib/supabase/lazy";
import { LandingPageSkeleton } from "./event-skeleton";
import type { PublicEventData } from "./event-data";

// Only events with a seat map download it.
const mapLoading = () => <Skeleton className="h-28 w-full rounded-2xl" />;
const CustomerHallMap = dynamic(() => import("@/components/seating/CustomerHallMap").then((module) => module.CustomerHallMap), { ssr: false, loading: mapLoading });
const SeatsIoChart = dynamic(() => import("@/components/seating/SeatsIoChart").then((module) => module.SeatsIoChart), { ssr: false, loading: mapLoading });

const CUSTOMER_TERMS = [
  "QR tickets are valid once for the stated event and date.",
  "Entry is subject to venue and organiser safety rules.",
  "Unauthorized resale or copying of tickets is not permitted.",
  "Schedules, performers, and artists may change where necessary.",
  "Refund and transfer requests follow the organiser's policy and applicable law.",
];

const labels = {
  en: {
    eventNotFound: "Event not found",
    eventNotFoundBody:
      "This event may have been moved, deleted, or is not yet published.",
    returnHome: "Return Home",
    notPublic: "This event page is not public yet",
    notPublicBody: "The iTicket team has not published this event page yet.",
    exploreEvents: "Explore Events",
    date: "Date",
    time: "Time",
    access: "Access",
    from: "From",
    freeEvent: "Free Event",
    paid: "Paid",
    free: "Free",
    about: "About this event",
    fallbackDescription:
      "Join us for an unforgettable experience. More event details will be added by the iTicket team soon.",
    location: "Location",
    locationFallback: "Virtual Event or Venue TBD",
    showMap: "Show on map",
    mapUnavailable: "Map unavailable",
    spread: "Spread the word",
    sharePaid: "Share the event page with guests ready to purchase access.",
    shareFree: "Invite friends and colleagues to reserve a free spot.",
    copyLink: "Copy link",
    shareEvent: "Share event",
    addToCalendar: "Add to calendar",
    appTitle: "Get the attendee app",
    appBody:
      "Access live streams, agenda saves, networking, and event updates from your phone.",
    openApp: "Open App Details",
    ticketsAvailable: "Tickets Available",
    freeRegistration: "Free Registration",
    registration: "Registration",
    reservePlace: "Reserve your place",
    paidIntro:
      "Select your tickets and proceed to complete your registration below.",
    freeIntro:
      "Choose your free ticket and submit your details to reserve your place.",
    fullName: "Full name",
    email: "Email address",
    checkout: "Proceed to Checkout",
    reserve: "Reserve Free Spot",
    total: "Total Amount",
    selected: "Selected Tickets",
    secure: "Secure Payments",
    delivery: "Digital Delivery",
    terms:
      "Registration is subject to terms of service. Digital tickets will be sent immediately upon successful payment confirmation.",
  },
  ar: {
    eventNotFound: "لم يتم العثور على الفعالية",
    eventNotFoundBody: "قد تكون هذه الفعالية غير منشورة أو تم نقلها.",
    returnHome: "العودة للرئيسية",
    notPublic: "صفحة الفعالية غير منشورة بعد",
    notPublicBody: "لم ينشر فريق iTicket هذه الصفحة بعد.",
    exploreEvents: "استكشف الفعاليات",
    date: "التاريخ",
    time: "الوقت",
    access: "الدخول",
    from: "من",
    freeEvent: "فعالية مجانية",
    paid: "مدفوعة",
    free: "مجانية",
    about: "عن الفعالية",
    fallbackDescription:
      "انضم إلينا لتجربة مميزة. سيتم إضافة المزيد من التفاصيل قريبا من فريق iTicket.",
    location: "الموقع",
    locationFallback: "فعالية افتراضية أو موقع يحدد لاحقا",
    showMap: "عرض على الخريطة",
    mapUnavailable: "الخريطة غير متاحة",
    spread: "شارك الفعالية",
    sharePaid: "شارك صفحة الفعالية مع الضيوف الراغبين في شراء التذاكر.",
    shareFree: "ادع الأصدقاء والزملاء لحجز مقعد مجاني.",
    copyLink: "نسخ الرابط",
    shareEvent: "مشاركة الفعالية",
    addToCalendar: "إضافة إلى التقويم",
    appTitle: "تطبيق الحضور",
    appBody: "تابع البث المباشر والجدول والتواصل وتحديثات الفعالية من هاتفك.",
    openApp: "تفاصيل التطبيق",
    ticketsAvailable: "التذاكر متاحة",
    freeRegistration: "تسجيل مجاني",
    registration: "التسجيل",
    reservePlace: "احجز مكانك",
    paidIntro: "اختر التذاكر وأكمل التسجيل أدناه.",
    freeIntro: "اختر تذكرتك المجانية وأدخل بياناتك لحجز مكانك.",
    fullName: "الاسم الكامل",
    email: "البريد الإلكتروني",
    checkout: "المتابعة للدفع",
    reserve: "حجز مجاني",
    total: "الإجمالي",
    selected: "التذاكر المختارة",
    secure: "دفع آمن",
    delivery: "تذاكر رقمية",
    terms:
      "يخضع التسجيل للشروط والأحكام. سيتم إرسال التذاكر الرقمية بعد تأكيد الدفع بنجاح.",
  },
} as const;

function localizedValue(value: unknown, locale: "en" | "ar", fallback = "") {
  if (typeof value === "string" && value.trim()) return value;
  return getLocalizedText(value, locale, fallback);
}

function cleanStrings(value: unknown) {
  return Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    : [];
}

/** Arabic text from publicPage.ar when the page is in Arabic, otherwise the English value. */
function pickArabic(locale: "en" | "ar", arabic: unknown, english: unknown) {
  if (locale === "ar" && typeof arabic === "string" && arabic.trim()) return arabic;
  return english;
}

function pickArabicList(locale: "en" | "ar", arabic: unknown, english: unknown) {
  const arabicItems = cleanStrings(arabic);
  return locale === "ar" && arabicItems.length ? arabicItems : cleanStrings(english);
}

function sponsorKindLabel(kind: string | undefined, locale: "en" | "ar") {
  if (kind === "partner") return locale === "ar" ? "شريك" : "Partner";
  if (kind === "exhibitor") return locale === "ar" ? "عارض" : "Exhibitor";
  return locale === "ar" ? "راعٍ" : "Sponsor";
}

export type PublicAgendaItem = { id: string; time: string; title: string; description: string; speaker: string };

/** Schedule built in the Design page's Agenda tab, in the page's language. */
function getAgendaItems(settings: DesignSettings, locale: "en" | "ar"): PublicAgendaItem[] {
  const agenda = (settings as DesignSettings & { agenda?: { items?: unknown } }).agenda;
  const items = Array.isArray(agenda?.items) ? (agenda.items as Record<string, unknown>[]) : [];
  return items
    .map((item, index) => {
      const text = (key: string) => (typeof item[key] === "string" ? (item[key] as string).trim() : "");
      return {
        id: text("id") || `agenda-${index}`,
        time: text("time"),
        title: (locale === "ar" && text("titleAr")) || text("title"),
        description: (locale === "ar" && text("descriptionAr")) || text("description"),
        speaker: text("speaker"),
      };
    })
    .filter((item) => item.title);
}

function getPublicPageSettings(
  settings: DesignSettings,
  hasPaidTickets: boolean,
  locale: "en" | "ar",
) {
  const publicPage = settings.publicPage ?? {};
  const arabic = (publicPage.ar && typeof publicPage.ar === "object" ? publicPage.ar : {}) as NonNullable<NonNullable<DesignSettings["publicPage"]>["ar"]>;
  const arabicLineup = arabic.lineup && typeof arabic.lineup === "object" ? arabic.lineup : {};
  const pageTerms = pickArabicList(locale, arabic.terms, (publicPage as any).terms);
  return {
    enabled: publicPage.enabled !== false,
    // The ticket prices alone decide this, the same way checkout does.
    isPaidEvent: hasPaidTickets,
    heroLabel: localizedValue(
      pickArabic(locale, arabic.heroLabel, publicPage.heroLabel),
      locale,
      locale === "ar" ? "صفحة فعالية" : "Event Page",
    ),
    headline: localizedValue(pickArabic(locale, arabic.headline, publicPage.headline), locale),
    subheadline: localizedValue(pickArabic(locale, arabic.subheadline, publicPage.subheadline), locale),
    venueName: localizedValue(pickArabic(locale, arabic.venueName, publicPage.venueName), locale),
    locationText: localizedValue(pickArabic(locale, arabic.locationText, publicPage.locationText), locale),
    mapUrl: typeof (publicPage as any).mapUrl === "string" ? (publicPage as any).mapUrl : "",
    ctaLabel: localizedValue(pickArabic(locale, arabic.ctaLabel, publicPage.ctaLabel), locale),
    highlights: pickArabicList(locale, arabic.highlights, publicPage.highlights),
    faq: (Array.isArray(publicPage.faq) ? publicPage.faq : [])
      .map((item) => ({
        id: String(item?.id ?? ""),
        question: (locale === "ar" && item?.questionAr?.trim()) || item?.question?.trim() || "",
        answer: (locale === "ar" && item?.answerAr?.trim()) || item?.answer?.trim() || "",
      }))
      .filter((item) => item.id && item.question && item.answer),
    terms: (pageTerms.length ? pageTerms : (locale === "ar" ? [
      "تذاكر QR صالحة للاستخدام مرة واحدة للفعالية والتاريخ المحددين.",
      "يخضع الدخول لقواعد السلامة الخاصة بالمكان والمنظم.",
      "يحظر إعادة البيع أو نسخ التذاكر دون تصريح.",
      "قد تتغير المواعيد والفنانون عند الضرورة.",
      "تخضع طلبات الاسترداد ونقل التذاكر لسياسة المنظم والقانون المعمول به.",
    ] : CUSTOMER_TERMS)) as string[],
    lineup: (Array.isArray(publicPage.lineup) ? publicPage.lineup : [])
      .filter((artist): artist is LineupArtist => Boolean(artist && typeof artist.id === "string" && typeof artist.name === "string" && artist.name.trim()))
      .map((artist) => {
        const ar = locale === "ar" ? arabicLineup[artist.id] : undefined;
        return { ...artist, role: ar?.role?.trim() || artist.role, bio: ar?.bio?.trim() || artist.bio };
      }),
    showAgenda: publicPage.showAgenda !== false,
    showSponsors: publicPage.showSponsors !== false,
    showAppDownload: publicPage.showAppDownload !== false,
  };
}

export function PublicEventPage({
  companySlug,
  eventSlug,
  initial,
}: {
  companySlug: string;
  eventSlug: string;
  /** What the server already read, so the page shows at once. Missing when that failed. */
  initial: PublicEventData | null;
}) {
  const tr = usePublicCopy();
  const searchParams = useSearchParams();
  const locale = normalizeLocale(searchParams.get("locale"));
  const t = labels[locale];
  const dir = marketplaceLocales[locale].dir;
  const favorites = useFavorites();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [selectedSeatIds, setSelectedSeatIds] = useState<string[]>([]);
  const computer = useComputer();
  const [pictureIsUpright, setPictureIsUpright] = useState(false);
  const [activeMediaIndex, setActiveMediaIndex] = useState(0);
  const [expandedMediaIndex, setExpandedMediaIndex] = useState<number | null>(null);
  const mediaSwipeStartX = useRef<number | null>(null);
  const [publicSeating, setPublicSeating] = useState<{
    loaded: boolean;
    plan: any | null;
  }>({ loaded: false, plan: null });
  const takenSignatureRef = useRef<string | null>(null);

  const { data: event, isLoading: eventLoading } =
    trpc.events.getBySlug.useQuery({
      companySlug,
      eventSlug,
    }, initial ? { initialData: initial.event, initialDataUpdatedAt: initial.readAt } : undefined);

  const { data: ticketTypes, isLoading: ticketsLoading } =
    trpc.ticketTypes.listPublic.useQuery(
      { eventId: event?.id as string },
      { enabled: !!event?.id, initialData: initial?.ticketTypes, initialDataUpdatedAt: initial?.readAt },
    );
  const { data: experience } = trpc.eventExperience.publicSummary.useQuery(
    { eventId: event?.id as string },
    { enabled: !!event?.id, initialData: initial?.experience, initialDataUpdatedAt: initial?.readAt },
  );
  const { data: categoryEvents } = trpc.events.relatedByCategory.useQuery(
    { categoryId: event?.categoryId ?? "00000000-0000-0000-0000-000000000000", excludeEventId: event?.id ?? "00000000-0000-0000-0000-000000000000", limit: 3 },
    { enabled: !!event?.id && !!event?.categoryId, initialData: initial?.related, initialDataUpdatedAt: initial?.readAt },
  );
  useEffect(() => {
    if (!event?.id) return;
    let cancelled = false;
    setPublicSeating({ loaded: false, plan: null });
    // Coming back from checkout: keep the buyer's own held seats chosen.
    const savedHold = readSeatHold(event.id);
    const holdQuery = savedHold ? `?hold=${encodeURIComponent(savedHold.token)}` : "";
    void fetch(`/api/events/${event.id}/seating${holdQuery}`, { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Seating map request failed");
        return response.json();
      })
      .then((payload) => {
        if (cancelled) return;
        setPublicSeating({ loaded: true, plan: payload.plan ?? null });
        const takenNow: string[] = [];
        for (const section of payload.plan?.sections ?? [])
          for (const row of section.rows ?? [])
            for (const seat of row.seats ?? []) if (seat.unavailable) takenNow.push(seat.id);
        takenSignatureRef.current = takenNow.sort().join(",");
        if (savedHold && payload.plan) {
          // Pick the buyer's held seats again, unless they were bought meanwhile.
          const open = new Set<string>();
          for (const section of payload.plan.sections ?? [])
            for (const row of section.rows ?? [])
              for (const seat of row.seats ?? []) if (!seat.unavailable) open.add(seat.id);
          setSelectedSeatIds(savedHold.seatIds.filter((id) => open.has(id)));
        }
      })
      .catch(() => {
        if (!cancelled) setPublicSeating({ loaded: true, plan: null });
      });
    return () => {
      cancelled = true;
    };
  }, [event?.id]);

  // Seats picked on the map are held for this buyer straight away (5 minutes),
  // and the map refreshes every few seconds, so two people can never take the
  // same seat or table. The server also refuses a seat that is already held.
  const seatPlanReady = Boolean(publicSeating.plan?.enabled && publicSeating.plan?.sections?.length);
  const selectedSeatsRef = useRef<string[]>([]);
  const refreshSeatsRef = useRef<() => Promise<void>>(async () => undefined);
  useEffect(() => {
  selectedSeatsRef.current = selectedSeatIds;
  refreshSeatsRef.current = async () => {
    if (!event?.id) return;
    const savedHold = readSeatHold(event.id);
    const holdQuery = savedHold ? `?hold=${encodeURIComponent(savedHold.token)}` : "";
    const response = await fetch(`/api/events/${event.id}/seating${holdQuery}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) return;
    const payload = await response.json().catch(() => null);
    if (!payload?.plan) return;
    const taken = new Set<string>();
    for (const section of payload.plan.sections ?? [])
      for (const row of section.rows ?? [])
        for (const seat of row.seats ?? []) if (seat.unavailable) taken.add(seat.id);
    // Only redraw the map (and the 3D room) when a seat actually changed.
    const signature = [...taken].sort().join(",");
    if (signature !== takenSignatureRef.current) {
      takenSignatureRef.current = signature;
      setPublicSeating({ loaded: true, plan: payload.plan });
    }
    const current = selectedSeatsRef.current;
    const kept = current.filter((id) => !taken.has(id));
    if (kept.length !== current.length) {
      setSelectedSeatIds(kept);
      toast.error(locale === "ar" ? "حجز شخص آخر أحد مقاعدك للتو. يرجى اختيار مقعد آخر." : "Someone else just took one of your seats. Please pick another.");
    }
  };
  });
  useEffect(() => {
    if (!event?.id || !seatPlanReady) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshSeatsRef.current();
    }, 8000);
    return () => window.clearInterval(timer);
  }, [event?.id, seatPlanReady]);
  const selectedSeatKey = selectedSeatIds.join(",");
  useEffect(() => {
    if (!event?.id || !seatPlanReady) return;
    const eventId = event.id;
    const seatIds = selectedSeatKey ? selectedSeatKey.split(",") : [];
    const timer = window.setTimeout(async () => {
      const saved = readSeatHold(eventId);
      if (!seatIds.length) {
        if (!saved) return;
        clearSeatHold(eventId);
        await fetch(`/api/events/${eventId}/seating/hold`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ holdToken: saved.token }) }).catch(() => undefined);
        return;
      }
      const response = await fetch(`/api/events/${eventId}/seating/hold`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ seatIds, holdToken: saved?.token }),
      }).catch(() => null);
      if (!response) return;
      const hold = await response.json().catch(() => ({}));
      if (response.ok && hold.holdToken) saveSeatHold(eventId, { token: hold.holdToken, seatIds, expiresAt: hold.expiresAt ?? null });
      else if (response.status === 409) await refreshSeatsRef.current();
    }, 350);
    return () => window.clearTimeout(timer);
  }, [event?.id, seatPlanReady, selectedSeatKey]);

  if (eventLoading) {
    return <LandingPageSkeleton />;
  }

  if (!event) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[70vh] p-8 text-center space-y-6">
        <div className="h-20 w-20 rounded-3xl bg-zinc-100 flex items-center justify-center text-zinc-400">
          <Info className="h-10 w-10" />
        </div>
        <div className="space-y-2">
          <h1 className="text-3xl font-black tracking-tight">
            {t.eventNotFound}
          </h1>
          <p className="text-muted-foreground max-sm mx-auto">
            {t.eventNotFoundBody}
          </p>
        </div>
        <Button asChild className="rounded-2xl h-12 px-8 font-bold">
          <Link href={`/?locale=${locale}`}>{t.returnHome}</Link>
        </Button>
      </div>
    );
  }

  const isFavorite = favorites.saved.includes(event.id);
  const settings = (event.settings as DesignSettings) || {};
  // Seat map events charge the seat prices, often with the ticket type itself at 0.
  const hasPaidTickets =
    (ticketTypes ?? []).some((ticket) => (ticket.price ?? 0) > 0) ||
    (event.seatPrices?.maxPrice ?? 0) > 0;
  const publicPage = getPublicPageSettings(settings, hasPaidTickets, locale);
  const agendaItems = getAgendaItems(settings, locale);
  const sponsors = (experience?.settings?.sponsors?.featuredProfiles ?? []).filter((sponsor) => Boolean(sponsor?.id && (sponsor.company || sponsor.name)));
  const sponsorsIntro = experience?.settings?.sponsors?.introText?.trim() ?? "";
  const formatAgendaTime = (time: string) => {
    const match = /^(\d{1,2}):(\d{2})/.exec(time);
    if (!match) return time;
    return format(new Date(2000, 0, 1, Number(match[1]), Number(match[2])), "h:mm a", { locale: locale === "ar" ? arSA : undefined });
  };
  const localized = (settings as DesignSettings & { localized?: Record<string, unknown> }).localized ?? {};
  const eventTitle = (locale === "ar" ? getLocalizedText(localized.title, "ar", "") : "") || publicPage.headline || event.title;
  const eventDescription = localizedValue(
    (locale === "ar" ? getLocalizedText(localized.description, "ar", "") : "") || (settings.publicPage as any)?.description,
    locale,
    event.description || t.fallbackDescription,
  );
  const primaryColor = settings.primaryColor || "#2563EB";
  const backgroundColor = settings.backgroundColor || "#FFFFFF";
  const logoUrl = settings.logoUrl || "";
  const mapQuery = [publicPage.venueName, publicPage.locationText]
    .filter(Boolean)
    .join(" ")
    .trim();
  const mapHref = (publicPage as any).mapUrl || (mapQuery
    ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapQuery)}`
    : null);
  const mapLabel = publicPage.venueName || publicPage.locationText || (() => {
    if (!mapHref) return t.location;
    try {
      return new URL(mapHref).searchParams.get("query") || t.location;
    } catch {
      return t.location;
    }
  })();
  const displayVenueName = publicPage.venueName && publicPage.venueName !== t.location ? publicPage.venueName : mapLabel;
  const appleMapsHref = mapQuery
    ? `https://maps.apple.com/?q=${encodeURIComponent(mapQuery)}`
    : null;

  if (!publicPage.enabled) {
    return (
      <div className="flex min-h-[70vh] items-center justify-center p-8">
        <div className="max-w-xl space-y-4 text-center">
          <h1 className="text-3xl font-black tracking-tight">{t.notPublic}</h1>
          <p className="text-muted-foreground">{t.notPublicBody}</p>
          <Button asChild className="rounded-2xl h-12 px-8 font-bold">
            <Link href={`/?locale=${locale}`}>{t.returnHome}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const handleCheckout = async (
    selection: Record<string, number>,
    seatItems?: Array<{ name: string; price: number; table?: string }>,
  ) => {
    const supabase = await loadSupabase();
    const { data: authData } = await supabase.auth.getUser();
    if (!authData.user) {
      toast.error("Please sign in before purchasing.");
      window.location.assign(`/account/login?redirectTo=${encodeURIComponent(window.location.pathname + "#tickets")}`);
      return;
    }
    if (!authData.user.email) {
      toast.error("Your account does not have an email address.");
      return;
    }

    const cartItems = Object.entries(selection)
      .filter(([, quantity]) => quantity > 0)
      .map(([ticketTypeId, quantity]) => {
        const ticketType = (ticketTypes ?? []).find(
          (t) => t.id === ticketTypeId,
        );
        if (!ticketType) return null;
        return {
          ticketTypeId,
          name: ticketType.name,
          price: publicPage.isPaidEvent ? (ticketType.price ?? 0) : 0,
          currency: ticketType.currency ?? "BHD",
          quantity,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    if (cartItems.length === 0) {
      toast.error("Please select at least one ticket.");
      return;
    }

    const requestedQuantity = cartItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    let seatHoldToken: string | undefined;
    // No seats picked: ordinary tickets (general admission) at their own price.
    const buyingSeats = hasNativeSeatMap && selectedSeatIds.length > 0;
    if (hasNativeSeatMap && !buyingSeats && cartItems.some((item) => !(item.price > 0) && publicPage.isPaidEvent)) {
      toast.error(`Select ${requestedQuantity} seat${requestedQuantity === 1 ? "" : "s"} before checkout.`);
      return;
    }
    if (buyingSeats) {
      if (selectedSeatIds.length !== requestedQuantity) {
        toast.error(
          `Select ${requestedQuantity} seat${requestedQuantity === 1 ? "" : "s"} before checkout.`,
        );
        return;
      }
      const holdResponse = await fetch(`/api/events/${event.id}/seating/hold`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        // Reuse this buyer's hold, so going back and changing seats never blocks them.
        body: JSON.stringify({ seatIds: selectedSeatIds, holdToken: readSeatHold(event.id)?.token }),
      });
      const hold = await holdResponse.json();
      if (!holdResponse.ok) {
        toast.error(hold.error ?? "Those seats are no longer available.");
        return;
      }
      seatHoldToken = hold.holdToken;
      saveSeatHold(event.id, { token: hold.holdToken, seatIds: selectedSeatIds, expiresAt: hold.expiresAt });
    }
    // Show each chosen seat (section, row, seat and its own price) on checkout.
    const checkoutItems =
      buyingSeats && seatItems?.length === selectedSeatIds.length && cartItems[0]
        ? seatItems.reduce<Array<Record<string, any>>>((lines, seat) => {
            const price = publicPage.isPaidEvent ? seat.price : 0;
            const last = lines[lines.length - 1];
            // Seats of a table sold whole: one line, "Table 7 · whole table (4 seats)".
            if (seat.table && last?.table === seat.table && last.price === price) {
              last.quantity += 1;
              last.name = `${seat.table} · ${locale === "ar" ? "طاولة كاملة" : "whole table"} (${last.quantity} ${locale === "ar" ? "مقاعد" : "seats"})`;
              return lines;
            }
            lines.push({ ...cartItems[0], name: seat.table ? `${seat.table} · ${locale === "ar" ? "طاولة كاملة" : "whole table"} (1 ${locale === "ar" ? "مقعد" : "seat"})` : seat.name, price, quantity: 1, ...(seat.table ? { table: seat.table, wholeTable: true } : {}) });
            return lines;
          }, [])
        : cartItems;

    setCheckoutLoading(true);
    const checkoutParams = new URLSearchParams({
      company: companySlug,
      locale,
      event: eventSlug,
      items: JSON.stringify(checkoutItems),
    });
    if (buyingSeats || (!hasNativeSeatMap && selectedSeatIds.length)) checkoutParams.set("seats", selectedSeatIds.join(","));
    if (seatHoldToken) checkoutParams.set("hold", seatHoldToken);
    window.location.assign(`/checkout/tickets?${checkoutParams.toString()}`);
  };

  const handleShareEvent = async () => {
    const shareData = {
      title: eventTitle,
      text: eventDescription,
      url: window.location.href,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
        return;
      }
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Event link copied.");
    } catch {
      if (!navigator.share) toast.error("Could not share the event link.");
    }
  };

  const handleAddToCalendar = () => {
    const toCalendarDate = (value: string) =>
      parseDbTimestamp(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
    const escapeIcs = (value: string) =>
      value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
    const start = toCalendarDate(event.startsAt);
    const fallbackEnd = new Date(parseDbTimestamp(event.startsAt).getTime() + 2 * 60 * 60 * 1000).toISOString();
    const end = toCalendarDate(event.endsAt ?? fallbackEnd);
    const ics = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//iTicket//Event//EN", "BEGIN:VEVENT",
      `UID:${event.id}@iticket`, `DTSTAMP:${toCalendarDate(new Date().toISOString())}`,
      `DTSTART:${start}`, `DTEND:${end}`, `SUMMARY:${escapeIcs(eventTitle)}`,
      `DESCRIPTION:${escapeIcs(eventDescription)}`, `LOCATION:${escapeIcs(venueLabel)}`,
      "END:VEVENT", "END:VCALENDAR",
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([ics], { type: "text/calendar;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `${eventSlug}-event.ics`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast.success("Calendar file downloaded.");
  };

  const tickets = ticketTypes ?? [];
  const pricedTickets = tickets.filter((ticket) => (ticket.price ?? 0) > 0);
  const lowestPrice =
    pricedTickets.map((ticket) => ticket.price ?? 0).sort((a, b) => a - b)[0] ??
    event.seatPrices?.minPrice ??
    0;
  const currency = tickets[0]?.currency ?? "BHD";
  const seatingPlan = publicSeating.plan;
  const reservedSeatCount =
    seatingPlan?.sections?.reduce(
      (sectionTotal: number, section: any) =>
        sectionTotal +
        (section.rows ?? []).reduce(
          (rowTotal: number, row: any) => rowTotal + (row.seats?.length ?? 0),
          0,
        ),
      0,
    ) ?? 0;
  const seatsIoChartKey = readSeatsIoChartKey(event.settings);
  const seatsIoEventKey = readSeatsIoEventKey(event.settings);
  const seatsIoPricing = readSeatsIoPricing(event.settings);
  const usesSeatsIo = Boolean(seatsIoChartKey && process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY);
  const hasNativeSeatMap = Boolean(
    seatingPlan?.enabled &&
      seatingPlan.sections?.length &&
      reservedSeatCount > 0,
  );
  const hasActiveSeatMap = usesSeatsIo || hasNativeSeatMap;
  const priceFrom = publicPage.isPaidEvent
    ? formatMoney(lowestPrice, currency, locale)
    : t.freeEvent;
  const eventDate = format(eventLocalTime(event.startsAt), "MMMM d, yyyy", { locale: locale === "ar" ? arSA : undefined });
  const eventTime = format(eventLocalTime(event.startsAt), "h:mm a", { locale: locale === "ar" ? arSA : undefined });
  const venueLabel =
    publicPage.venueName || publicPage.locationText || t.locationFallback;
  const publicMedia = settings.publicPage as
    | { galleryImages?: unknown; videoUrl?: unknown }
    | undefined;
  const extraGalleryImages = Array.isArray(publicMedia?.galleryImages)
    ? publicMedia.galleryImages.filter(
        (item): item is string =>
          typeof item === "string" && item.trim().length > 0,
      )
    : [];
  const videoUrl =
    typeof publicMedia?.videoUrl === "string" && publicMedia.videoUrl.trim()
      ? publicMedia.videoUrl
      : null;
  const coverVideos = readCoverVideos(publicMedia);
  // On a computer a wide video covers the area. An upright one can't, so it only stands in for an upright picture.
  const coverVideo = computer
    ? coverVideos.coverVideoWide ?? (pictureIsUpright || !event.coverImageUrl ? coverVideos.coverVideo : null)
    : coverVideos.coverVideo;
  const mediaItems = Array.from(new Set([
    coverVideo?.url,
    event.coverImageUrl,
    ...extraGalleryImages,
    ...(videoUrl ? [videoUrl] : []),
  ].filter((item): item is string => Boolean(item))));
  const activeMedia = mediaItems[activeMediaIndex] ?? event.coverImageUrl;
  const showsCoverVideo = Boolean(coverVideo && activeMedia === coverVideo.url);
  // On a phone the frame follows the shape of the video, up to 4:5. An upright video on a computer shows whole.
  const coverRatio = coverVideo ? Math.min(Math.max(coverVideo.width / coverVideo.height, 4 / 5), 16 / 9) : null;
  const coverIsWide = coverVideo ? coverVideo.width / coverVideo.height >= WIDE_VIDEO : false;
  const coverPicture = event.coverImageUrl;
  const expandedMedia = expandedMediaIndex === null ? null : mediaItems[expandedMediaIndex];
  const isVideoMedia = (url: string) => /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(url);
  const isActiveVideo = Boolean(activeMedia && isVideoMedia(activeMedia));
  const importantItems = publicPage.highlights.length
    ? publicPage.highlights.slice(0, 5)
    : [
        locale === "ar" ? "تصدر التذاكر الرقمية فور تأكيد الحجز بنجاح." : "Digital tickets are issued immediately after successful confirmation.",
        locale === "ar" ? "يرجى إحضار تذكرة QR سارية والبريد الإلكتروني المستخدم للتسجيل." : "Please bring a valid QR ticket and matching registration email.",
        locale === "ar" ? "قد يحدث فريق iTicket مواعيد الدخول وقواعد المكان." : "Entry timing and venue rules may be updated by the iTicket team.",
      ];
  const supportItems = [
    {
      icon: ShieldCheck,
      title: locale === "ar" ? "دفع آمن" : "Secure Checkout",
      body: locale === "ar" ? "دفع محمي وخطوات حجز موثوقة." : "Protected payment and verified order flow.",
    },
    {
      icon: CheckCircle2,
      title: locale === "ar" ? "تأكيد فوري" : "Instant confirmation",
      body: locale === "ar" ? "ترسل التذاكر إلى بريدك الإلكتروني." : "Tickets are delivered to your email.",
    },
    {
      icon: Ticket,
      title: locale === "ar" ? "تذاكر رسمية" : "Official ticketing",
      body: locale === "ar" ? "بإدارة مباشرة من iTicket." : "Managed directly by iTicket.",
    },
    {
      icon: Headphones,
      title: locale === "ar" ? "دعم العملاء" : "Customer support",
      body: locale === "ar" ? "مساعدة قبل الحجز وبعده." : "Help before and after your booking.",
    },
  ];

  return (
    <div
      className="public-event-scope min-h-screen bg-white text-zinc-950"
      dir={dir}
    >
      {settings.customCss && <style>{settings.customCss}</style>}

      <main className="mx-auto max-w-7xl px-3 pb-24 pt-20 sm:px-6 sm:pb-28 sm:pt-24 lg:px-8">
        <div className="mb-4 flex flex-col gap-3 text-sm md:mb-5 md:flex-row md:items-center md:justify-between md:gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-500">
            <Link href={`/?locale=${locale}`} className="hover:text-zinc-950">
              {locale === "ar" ? "الرئيسية" : tr("Home")}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <Link href={`/?locale=${locale}`} className="hover:text-zinc-950">
              {locale === "ar" ? "الفعاليات" : tr("Events")}
            </Link>
            <ChevronRight className="h-3.5 w-3.5" />
            <span className="max-w-[280px] truncate text-zinc-900">
              {eventTitle}
            </span>
          </div>
          <div className="hidden items-center gap-3 sm:flex">
            <Button
              variant="ghost"
              size="sm"
              onClick={handleShareEvent}
              className="h-9 rounded-full gap-2 text-zinc-700"
            >
              <Share2 className="h-4 w-4" />
              {t.shareEvent}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleAddToCalendar}
              className="h-9 rounded-full gap-2 text-zinc-700"
            >
              <Calendar className="h-4 w-4" />
              {t.addToCalendar}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              aria-pressed={isFavorite}
              onClick={() => favorites.toggle(event.id)}
              className="h-9 rounded-full gap-2 text-zinc-700"
            >
              <Heart className={isFavorite ? "h-4 w-4 fill-pink-500 text-pink-500" : "h-4 w-4"} />
              {isFavorite ? (locale === "ar" ? "في المفضلة" : "In your favourites") : locale === "ar" ? "إضافة إلى المفضلة" : "Add to favourites"}
            </Button>
          </div>
        </div>

        <section className="relative overflow-hidden rounded-2xl bg-zinc-200 shadow-[0_18px_44px_rgba(15,23,42,0.14)] sm:rounded-[32px] sm:shadow-[0_24px_70px_rgba(15,23,42,0.16)]">
          <div
            className={`${coverRatio ? "aspect-[var(--cover-ratio)]" : "aspect-[4/3]"} w-full sm:aspect-[16/7] sm:min-h-[300px]`}
            style={coverRatio ? ({ "--cover-ratio": coverRatio } as React.CSSProperties) : undefined}
          >
            {showsCoverVideo && coverVideo ? (
              <div className="relative h-full w-full overflow-hidden bg-slate-900">
                {coverPicture && !coverIsWide ? <Photo src={coverPicture} sizes="256px" loading="eager" className="absolute inset-0 hidden h-full w-full scale-125 object-cover blur-2xl sm:block" /> : null}
                <div className={`relative mx-auto h-full w-full ${coverIsWide ? "" : "sm:aspect-[var(--video-ratio)] sm:w-auto"}`} style={{ "--video-ratio": coverVideo.width / coverVideo.height } as React.CSSProperties}>
                  {coverPicture ? <Photo src={coverPicture} alt={eventTitle} sizes="(max-width: 640px) 100vw, 1216px" loading="eager" fetchPriority="high" className="absolute inset-0 h-full w-full object-cover" /> : null}
                  {computer === null ? null : <CoverVideo key={coverVideo.url} url={coverVideo.url} controls ar={locale === "ar"} className="absolute inset-0 h-full w-full object-cover" />}
                </div>
              </div>
            ) : activeMedia ? (
              isActiveVideo ? (
                <video src={activeMedia} controls className="h-full w-full object-cover" />
              ) : (
                <Photo src={activeMedia} alt={eventTitle} sizes="(max-width: 640px) 70vw, (max-width: 1280px) 100vw, 1216px" loading="eager" fetchPriority="high" onLoad={(loaded) => { if (activeMedia === event.coverImageUrl) setPictureIsUpright(loaded.currentTarget.naturalWidth / loaded.currentTarget.naturalHeight < 1.2); }} className="h-full w-full object-cover" />
              )
            ) : (
              <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,#d946ef,transparent_32%),linear-gradient(135deg,#111827,#312e81_55%,#0f172a)]">
                <div className="rounded-2xl border border-white/20 bg-white/10 px-6 py-4 text-center text-white backdrop-blur">
                  <Ticket className="mx-auto mb-3 h-9 w-9" />
                  <p className="text-sm font-black uppercase tracking-[0.28em]">
                    iTicket Bahrain
                  </p>
                </div>
              </div>
            )}
          </div>
          <button
            aria-label="Previous image"
            onClick={() => setActiveMediaIndex((index) => mediaItems.length ? (index - 1 + mediaItems.length) % mediaItems.length : 0)}
            className="absolute left-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white text-zinc-800 shadow-md disabled:opacity-40 md:flex"
            disabled={mediaItems.length < 2}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            aria-label="Next image"
            onClick={() => setActiveMediaIndex((index) => mediaItems.length ? (index + 1) % mediaItems.length : 0)}
            className="absolute right-4 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-white text-zinc-800 shadow-md disabled:opacity-40 md:flex"
            disabled={mediaItems.length < 2}
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </section>

        <div className="mt-5 flex flex-col gap-7 sm:mt-8 sm:gap-9 lg:grid lg:grid-cols-[minmax(0,1fr)_380px] lg:items-start">
          <article className="contents lg:block lg:space-y-9">
            <section id="details" className="order-[10] scroll-mt-20 space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-[0_10px_28px_rgba(15,23,42,0.07)] sm:scroll-mt-24 sm:space-y-5 sm:rounded-[28px] sm:p-8 sm:shadow-[0_12px_40px_rgba(15,23,42,0.08)]">
              <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-700">{locale === "ar" ? "فعالية iTicket" : "iTicket event"}</p>
              <h1 className="max-w-3xl text-2xl font-black leading-tight tracking-tight text-zinc-950 sm:text-4xl md:text-5xl">
                {eventTitle}
              </h1>
              <div className="flex flex-col gap-2 text-xs font-semibold text-zinc-600 sm:flex-row sm:flex-wrap sm:items-center sm:gap-5 sm:text-sm">
                <span className="inline-flex items-center gap-2">
                  <MapPin className="h-4 w-4 text-violet-600" />
                  {venueLabel}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-violet-600" />
                  {eventDate}
                </span>
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-4 w-4 text-violet-600" />
                  {eventTime}
                </span>
              </div>
              {publicPage.subheadline ? (
                <p className="max-w-3xl text-base leading-7 text-zinc-600 sm:text-lg sm:leading-8">
                  {publicPage.subheadline}
                </p>
              ) : null}
              <p className="max-w-3xl text-sm leading-6 text-zinc-700 sm:text-[15px] sm:leading-7">
                {eventDescription}
              </p>
            </section>

            <section className="order-[20] border-t border-zinc-200 pt-7">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-xl font-black tracking-tight sm:text-2xl">
                   {tr("Important Information")} </h2>
                <Info className="h-5 w-5 text-zinc-400" />
              </div>
              <ul className="space-y-2 text-sm leading-6 text-zinc-700">
                {importantItems.map((item) => (
                  <li key={item} className="flex gap-3">
                    <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-violet-600" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </section>

            {mediaItems.length > 1 ? (
              <section className="order-[40] border-t border-zinc-200 pt-7">
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-xl font-black tracking-tight sm:text-2xl">
                     {tr("Event media")} </h2>
                  <span className="text-sm font-bold text-zinc-500">{mediaItems.length} {locale === "ar" ? "عنصر" : "items"}</span>
                </div>
                <EventMediaSlider
                  items={mediaItems}
                  title={event?.title ?? tr("Event")}
                  locale={locale === "ar" ? "ar" : "en"}
                  onOpen={(index) => { setActiveMediaIndex(index); setExpandedMediaIndex(index); }}
                />
              </section>
            ) : null}

            <section id="location" className="order-[50] scroll-mt-24 border-t border-zinc-200 pt-7">
              <h2 className="mb-4 text-xl font-black tracking-tight sm:text-2xl">
                {t.location}
              </h2>
              <a href={mapHref ?? undefined} target={mapHref ? "_blank" : undefined} rel={mapHref ? "noreferrer" : undefined} className={`block overflow-hidden rounded-2xl border border-zinc-200 bg-white transition ${mapHref ? "cursor-pointer hover:border-cyan-400 hover:shadow-lg" : ""}`}>
                <div className="grid gap-6 p-5 md:grid-cols-[1fr_340px] md:items-start">
                  <div>
                    <div className="flex items-start gap-4">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-zinc-950 text-white">
                    <MapPin className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="break-words font-black">
                      {displayVenueName || t.location}
                    </p>
                    <p className="mt-1 text-sm text-zinc-600">
                      {publicPage.locationText || (publicPage.venueName ? mapLabel : locale === "ar" ? "الموقع على خرائط Google" : "Pinned Google Maps location")}
                    </p>
                    </div>
                    </div>
                  </div>
                <div className="relative h-56 overflow-hidden rounded-xl bg-[linear-gradient(90deg,#e5e7eb_1px,transparent_1px),linear-gradient(#e5e7eb_1px,transparent_1px)] bg-[size:32px_32px]">
                  <div className="absolute inset-0 bg-gradient-to-br from-cyan-100/80 via-transparent to-violet-100/90" />
                  <div className="absolute left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-2">
                    <span className="flex h-12 w-12 items-center justify-center rounded-full bg-violet-600 text-white shadow-lg">
                      <MapPin className="h-6 w-6" />
                    </span>
                    {mapHref ? <span className="rounded-full bg-white px-4 py-2 text-xs font-black text-zinc-950 shadow">{locale === "ar" ? "فتح في خرائط Google" : "Open in Google Maps"}</span> : null}
                  </div>
                </div></div>
              </a>
            </section>

            {false && <section className="border-t border-zinc-200 pt-7">
              <h2 className="mb-4 text-2xl font-black tracking-tight">
                {event?.title ?? tr("Event")} ticket prices
              </h2>
              <div className="divide-y divide-zinc-200 rounded-2xl border border-zinc-200 bg-white">
                {tickets.length ? (
                  tickets.map((ticket) => (
                    <div
                      key={ticket.id}
                      className="flex items-center justify-between gap-4 px-5 py-4 text-sm"
                    >
                      <span className="font-bold text-zinc-800">
                        {ticket.name}
                      </span>
                      <span className="font-semibold text-zinc-600">
                        {publicPage.isPaidEvent
                          ? `from ${formatMoney(ticket.price ?? 0, ticket.currency ?? "BHD", locale)}`
                          : t.freeEvent}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="px-5 py-4 text-sm font-semibold text-zinc-500">
                    Ticket prices will appear here soon.
                  </div>
                )}
              </div>
            </section>}

            {(publicPage.lineup.length || (publicPage.showAgenda && (agendaItems.length || experience?.sessions?.length))) ? (
              <section id="lineup" className="order-[60] scroll-mt-24 border-t border-zinc-200 pt-7">
                <h2 className="mb-4 text-xl font-black tracking-tight sm:text-2xl">
                   {tr("Lineup & schedule")} </h2>
                {publicPage.lineup.length ? <div className="mb-6 grid gap-3 sm:grid-cols-2">
                  {publicPage.lineup.map((artist, index) => (
                    <article key={artist.id} className="flex min-w-0 gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
                      <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl bg-gradient-to-br from-violet-100 to-cyan-100">
                        {artist.imageUrl ? <Photo src={artist.imageUrl} sizes="(max-width: 640px) 50vw, 300px" alt={artist.name} className="h-full w-full object-cover" /> : <div className="grid h-full w-full place-items-center text-violet-700"><Music2 className="h-7 w-7" /></div>}
                      </div>
                      <div className="min-w-0"><p className="text-[10px] font-black uppercase tracking-[.18em] text-violet-700">{artist.role || (locale === "ar" ? (index === 0 ? "الفنان الرئيسي" : "فنان مشارك") : (index === 0 ? "Headliner" : "Lineup artist"))}</p><h3 className="mt-1 truncate text-base font-black text-zinc-950">{artist.name}</h3>{artist.bio ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-600">{artist.bio}</p> : null}</div>
                    </article>
                  ))}
                </div> : null}
                {publicPage.showAgenda && agendaItems.length ? <ol className="space-y-3">
                  {agendaItems.map((item) => (
                    <li key={item.id} className="rounded-2xl border border-zinc-200 bg-white p-5">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-black">{item.title}</h3>
                        {item.time ? <span className="text-xs font-black uppercase tracking-widest text-zinc-500">{formatAgendaTime(item.time)}</span> : null}
                      </div>
                      {item.speaker ? <p className="mt-1 text-xs font-bold text-violet-700">{item.speaker}</p> : null}
                      {item.description ? <p className="mt-2 text-sm leading-6 text-zinc-600">{item.description}</p> : null}
                    </li>
                  ))}
                </ol> : publicPage.showAgenda && experience?.sessions?.length ? <div className="space-y-3">
                  {experience.sessions.map((session) => (
                    <div
                      key={session.id}
                      className="rounded-2xl border border-zinc-200 bg-white p-5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <h3 className="font-black">{session.title}</h3>
                        <span className="text-xs font-black uppercase tracking-widest text-zinc-500">
                          {session.startsAt
                            ? format(
                                parseDbTimestamp(session.startsAt),
                                "MMM d, h:mm a", { locale: locale === "ar" ? arSA : undefined },
                              )
                            : (locale === "ar" ? "يحدد الوقت لاحقاً" : "Time TBD")}
                        </span>
                      </div>
                      {session.description ? (
                        <p className="mt-2 text-sm leading-6 text-zinc-600">
                          {session.description}
                        </p>
                      ) : null}
                    </div>
                  ))}
                </div> : null}
              </section>
            ) : null}

            {publicPage.faq.length ? (
              <section id="faq" className="order-[62] scroll-mt-24 border-t border-zinc-200 pt-7">
                <h2 className="mb-4 text-xl font-black tracking-tight sm:text-2xl">{locale === "ar" ? "الأسئلة الشائعة" : "Frequently asked questions"}</h2>
                <div className="space-y-3">
                  {publicPage.faq.map((item) => (
                    <details key={item.id} className="group rounded-2xl border border-zinc-200 bg-white">
                      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 font-black text-zinc-900 marker:content-none">
                        <span>{item.question}</span>
                        <ChevronRight className="h-4 w-4 shrink-0 text-zinc-400 transition-transform group-open:rotate-90" />
                      </summary>
                      <p className="whitespace-pre-line border-t border-zinc-100 px-5 py-4 text-sm leading-6 text-zinc-600">{item.answer}</p>
                    </details>
                  ))}
                </div>
              </section>
            ) : null}

            {publicPage.showSponsors && sponsors.length ? (
              <section id="sponsors" className="order-[64] scroll-mt-24 border-t border-zinc-200 pt-7">
                <h2 className="text-xl font-black tracking-tight sm:text-2xl">{locale === "ar" ? "الرعاة والشركاء" : "Sponsors & partners"}</h2>
                {sponsorsIntro ? <p className="mt-2 text-sm leading-6 text-zinc-600">{sponsorsIntro}</p> : null}
                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  {sponsors.map((sponsor) => (
                    <article key={sponsor.id} className="flex min-w-0 gap-4 rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm">
                      <div className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-2xl bg-gradient-to-br from-cyan-100 to-violet-100 text-lg font-black text-violet-700">
                        {sponsor.profileImageUrl ? <img src={sponsor.profileImageUrl} alt={sponsor.name} className="h-full w-full object-cover" /> : (sponsor.company || sponsor.name).slice(0, 1)}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-black uppercase tracking-[.18em] text-cyan-700">{sponsorKindLabel(sponsor.kind, locale)}</p>
                        <h3 className="mt-1 truncate text-base font-black text-zinc-950">{sponsor.company || sponsor.name}</h3>
                        {sponsor.headline ? <p className="text-xs font-semibold text-zinc-700">{sponsor.headline}</p> : null}
                        {sponsor.bio ? <p className="mt-1 line-clamp-2 text-xs leading-5 text-zinc-600">{sponsor.bio}</p> : null}
                        {sponsor.ctaUrl && /^https?:\/\//i.test(sponsor.ctaUrl) ? <a href={sponsor.ctaUrl} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-black text-cyan-700 hover:underline">{sponsor.ctaLabel || (locale === "ar" ? "زيارة الموقع" : "Visit website")}</a> : null}
                      </div>
                    </article>
                  ))}
                </div>
              </section>
            ) : null}

            {categoryEvents?.length ? (
              <section className="order-[70] border-t border-zinc-200 pt-7">
                <div className="mb-4">
                  <p className="text-xs font-black uppercase tracking-[.18em] text-cyan-600">{locale === "ar" ? "استكشف المزيد" : "Discover more"}</p>
                  <h2 className="mt-1 text-xl font-black tracking-tight sm:text-2xl">{locale === "ar" ? "قد يعجبك أيضاً" : "You might also like"}</h2>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  {categoryEvents.map((related) => (
                    <Link key={related.id} href={`/e/${related.companySlug ?? companySlug}/${related.slug}?locale=${locale}`} className="group overflow-hidden rounded-2xl border border-zinc-200 bg-white transition hover:-translate-y-0.5 hover:border-cyan-300 hover:shadow-lg">
                      <div className="aspect-[4/3] bg-zinc-100">{related.coverImageUrl ? <Photo src={related.coverImageUrl} sizes="(max-width: 640px) 70vw, 380px" className="h-full w-full object-cover transition group-hover:scale-105" /> : <div className="grid h-full place-items-center bg-slate-900 text-white"><Ticket className="h-6 w-6" /></div>}</div>
                      <div className="p-4"><p className="text-xs font-bold text-cyan-700">{format(eventLocalTime(related.startsAt), "MMM d, yyyy", { locale: locale === "ar" ? arSA : undefined })}</p><h3 className="mt-1 line-clamp-2 font-black text-zinc-950">{related.title}</h3></div>
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            {false && <section className="border-t border-zinc-200 pt-7">
              <h2 className="mb-4 text-xl font-black tracking-tight sm:text-2xl">
                Rating
              </h2>
              <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-zinc-200 bg-white p-5">
                <span className="rounded-md bg-[#21c55d] px-3 py-2 text-lg font-black text-white">
                  4.8
                </span>
                <div>
                  <p className="font-black">{locale === "ar" ? "ممتاز" : "Excellent"}</p>
                  <p className="text-sm text-zinc-500">
                    Reviews and attendee feedback will appear here as orders are
                    completed.
                  </p>
                </div>
              </div>
            </section>}
          </article>

          <aside className="contents lg:block lg:space-y-4 lg:sticky lg:top-20">
            {false && <section className="rounded-2xl border border-zinc-300 bg-white p-5 shadow-sm">
              <p className="text-xs font-semibold text-zinc-500">{locale === "ar" ? "السعر يبدأ من:" : "Price from:"}</p>
              <div className="mt-1 flex items-center justify-between gap-4">
                <p className="text-2xl font-black tracking-tight">
                  {priceFrom}
                </p>
                <Button
                  asChild
                  className="h-12 rounded-xl bg-zinc-950 px-6 font-black text-white hover:bg-zinc-800"
                >
                  <a href="#tickets">{locale === "ar" ? "اختر التذاكر" : "Select tickets"}</a>
                </Button>
              </div>
              <div className="mt-4 flex items-center gap-2 text-xs font-bold text-zinc-500">
                <CheckCircle2 className="h-4 w-4 text-violet-600" />
                Instant confirmation
              </div>
            </section>}

            {false && <section className="rounded-2xl border border-zinc-200 bg-white p-5">
              <h3 className="mb-4 flex items-center gap-2 text-lg font-black">
                <Clock className="h-5 w-5" />
                Timing and Schedule
              </h3>
              <div className="flex justify-between gap-4 text-sm">
                <span className="font-semibold text-zinc-500">{locale === "ar" ? "تاريخ الفعالية" : "Event date"}</span>
                <span className="text-right font-black text-zinc-900">
                  {eventDate}
                </span>
              </div>
              <div className="mt-3 flex justify-between gap-4 text-sm">
                <span className="font-semibold text-zinc-500">{locale === "ar" ? "وقت البداية" : "Start time"}</span>
                <span className="text-right font-black text-zinc-900">
                  {eventTime}
                </span>
              </div>
            </section>}

            {false && <section className="rounded-2xl border border-zinc-200 bg-white p-5">
              <h3 className="mb-5 text-lg font-black">{locale === "ar" ? "لماذا تحجز مع iTicket؟" : "Why buy with iTicket?"}</h3>
              <div className="space-y-5">
                {supportItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.title} className="flex gap-3">
                      <Icon className="mt-0.5 h-5 w-5 shrink-0 text-zinc-500" />
                      <div>
                        <p className="text-sm font-black">{item.title}</p>
                        <p className="text-xs leading-5 text-zinc-500">
                          {item.body}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="mt-6 border-t border-zinc-100 pt-4">
                <p className="mb-2 text-xs font-black text-zinc-500">
                  Flexible Payment Options
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs font-black">
                  <span className="rounded bg-blue-50 px-2 py-1 text-blue-700">
                    VISA
                  </span>
                  <span className="rounded bg-red-50 px-2 py-1 text-red-700">
                    Mastercard
                  </span>
                  <CreditCard className="h-4 w-4 text-zinc-500" />
                </div>
              </div>
            </section>}

            <details id="terms" className="order-[92] group mb-5 scroll-mt-24 overflow-hidden rounded-xl border border-cyan-300/30 bg-[#0b151d] text-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 font-black marker:content-none">
                <span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-cyan-300" />{locale === "ar" ? "الشروط والأحكام" : "Terms & Conditions"}</span>
                <ChevronRight className="h-4 w-4 text-cyan-300 transition-transform group-open:rotate-90" />
              </summary>
              <ul className="space-y-2 border-t border-white/10 px-5 py-4 text-xs leading-5 text-slate-300">
                {publicPage.terms.map((term) => <li key={term} className="flex gap-2"><span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />{term}</li>)}
              </ul>
            </details>

            <details id="refund-policy" className="order-[93] group mb-5 scroll-mt-24 overflow-hidden rounded-xl border border-cyan-300/30 bg-[#0b151d] text-white">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 font-black marker:content-none">
                <span className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-cyan-300" />{locale === "ar" ? "سياسة الاسترداد" : "Refund Policy"}</span>
                <ChevronRight className="h-4 w-4 text-cyan-300 transition-transform group-open:rotate-90" />
              </summary>
              <div className="space-y-3 border-t border-white/10 px-5 py-4 text-xs leading-5 text-slate-300">
                <p>{locale === "ar"
                  ? "شراء التذاكر نهائي. لا تُرد قيمة التذكرة بسبب تغيير الرأي أو الخطأ في الحجز أو عدم الحضور."
                  : "Ticket purchases are final. Change of mind, booking mistakes, and non-attendance do not qualify for a refund."}</p>
                <p>{locale === "ar"
                  ? "يمكن طلب الاسترداد عند إلغاء الفعالية أو تأجيلها أو حدوث تغيير جوهري في التجربة المعلنة."
                  : "Refunds may be requested if the event is cancelled, postponed, or significantly changed from the advertised experience."}</p>
                <p>{locale === "ar"
                  ? "لا تشمل المبالغ المستردة رسوم الخدمة الموضحة قبل الدفع، إلا عندما يفرض القانون استردادها. تظل حقوق المستهلك الإلزامية محفوظة."
                  : "Approved refunds exclude the service charge disclosed before payment, except where a refund of that charge is legally required. Mandatory consumer rights remain protected."}</p>
                <Link href={`/refund-policy?locale=${locale}`} className="inline-block font-bold text-cyan-300 underline underline-offset-2 hover:text-cyan-100">
                  {locale === "ar" ? "قراءة سياسة الاسترداد كاملة" : "Read the full refund policy"}
                </Link>
              </div>
            </details>

            <section
              id="tickets"
              className="order-[95] scroll-mt-6 rounded-2xl border border-zinc-200 bg-white p-5 shadow-sm"
            >
              <div className="mb-5">
                <p className="text-xs font-black uppercase tracking-[0.18em] text-violet-600">
                  {publicPage.isPaidEvent
                    ? t.ticketsAvailable
                    : t.freeRegistration}
                </p>
                <h3 className="mt-1 text-2xl font-black tracking-tight">
                  {publicPage.isPaidEvent ? (locale === "ar" ? "شراء التذاكر" : "Buy tickets") : t.reservePlace}
                </h3>
                <p className="mt-2 text-sm leading-6 text-zinc-600">
                  {publicPage.isPaidEvent ? t.paidIntro : t.freeIntro}
                </p>
              </div>

              {hasActiveSeatMap ? (
                <div className="mb-5">
                  <div className="mb-3 flex items-center justify-between">
                    <div>
                      <p className="text-xs font-black uppercase tracking-[.18em] text-cyan-600">
                         {tr("Reserved seating")} </p>
                      <h4 className="mt-1 font-black">{(() => {
                        // Tables only, seat rows only (theatre), or a mix of both.
                        const tableNames = usesSeatsIo ? {} : (seatingPlan?.metadata?.tables ?? {});
                        const sections: Array<{ name: string }> = usesSeatsIo ? [] : (seatingPlan?.sections ?? []);
                        const withTables = sections.filter((section) => tableNames[section.name]).length;
                        const ar = locale === "ar";
                        if (!withTables) return ar ? "اختر مقاعدك" : "Choose your seats";
                        if (withTables === sections.length) return ar ? "اختر طاولتك" : "Choose your table";
                        return ar ? "اختر طاولتك أو مقاعدك" : "Choose your table or seats";
                      })()}</h4>
                    </div>
                    <span className="rounded-full bg-cyan-100 px-3 py-1 text-xs font-bold text-cyan-800">
                      {selectedSeatIds.length} {locale === "ar" ? "مختار" : "selected"}
                    </span>
                  </div>
                  {usesSeatsIo ? (
                    <SeatsIoChart eventId={event.id} eventKey={seatsIoEventKey ?? undefined} workspaceKey={process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY!} chartKey={seatsIoChartKey ?? undefined}
              pricing={seatsIoPricing} basePrice={lowestPrice} currency={currency} ticketTypeId={tickets[0]?.id} ticketTypeName={tickets[0]?.name} autoOpen={searchParams.get("openSeats") === "1"} companySlug={companySlug} eventSlug={eventSlug} returnTo={`/e/${companySlug}/${eventSlug}?locale=${locale}&openSeats=1#tickets`} />
                  ) : !seatingPlan.floor_plan_url ||
                  !/\.pdf(?:$|[?#])/i.test(seatingPlan.floor_plan_url) ? (
                    <CustomerHallMap
                      plan={seatingPlan}
                      selectedSeatIds={selectedSeatIds}
                      onChange={setSelectedSeatIds}
                      currency={currency}
                      locale={locale}
                      eventContext={{
                        title: eventTitle,
                        date: eventDate,
                        time: eventTime,
                        location: venueLabel,
                      }}
                      onContinue={(seats) => void handleCheckout({
                        [tickets[0]?.id ?? "reserved-seat"]: selectedSeatIds.length,
                      }, seats)}
                      continueDisabled={checkoutLoading}
                      startFullScreen={searchParams.get("openSeats") === "1"}
                      only3d
                      launcher
                    />
                  ) : (
                    <div className="space-y-4 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
                      <p>
                        {seatingPlan.floor_plan_url
                          ? "This reserved plan uses a PDF reference. Interactive placement requires an image plan."
                          : "This legacy reserved plan has no image map. Choose seats from the accessible list."}{" "}
                        {seatingPlan.floor_plan_url ? (
                          <a
                            href={seatingPlan.floor_plan_url}
                            target="_blank"
                            rel="noreferrer"
                            className="font-bold underline"
                          >
                            Open original plan
                          </a>
                        ) : null}
                      </p>
                      <div className="space-y-3">
                        {seatingPlan.sections.map((section: any) => (
                          <div key={section.id}>
                            <p className="font-black">{section.name}</p>
                            {section.rows.map((row: any) => (
                              <div
                                key={row.id}
                                className="mt-2 flex items-center gap-2"
                              >
                                <span className="w-7 text-xs font-bold">
                                  {row.label}
                                </span>
                                <div className="flex flex-wrap gap-2">
                                  {row.seats.map((seat: any) => {
                                    const active = selectedSeatIds.includes(
                                      seat.id,
                                    );
                                    return (
                                      <button
                                        type="button"
                                        key={seat.id}
                                        disabled={seat.unavailable}
                                        onClick={() =>
                                          setSelectedSeatIds((current) =>
                                            active
                                              ? current.filter(
                                                  (id) => id !== seat.id,
                                                )
                                              : [...current, seat.id],
                                          )
                                        }
                                        className={`h-9 min-w-9 rounded-lg border px-2 text-xs font-black ${seat.unavailable ? "cursor-not-allowed bg-slate-200 text-slate-400" : active ? "border-cyan-900 bg-cyan-700 text-white" : "border-amber-300 bg-white"}`}
                                      >
                                        {seat.label}
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              ) : !publicSeating.loaded ? (
                <div className="mb-5 h-24 animate-pulse rounded-2xl bg-zinc-100" />
              ) : null}

              <p className="mb-5 rounded-xl border border-cyan-200 bg-cyan-50 px-4 py-3 text-sm text-cyan-900">
                 {tr("Your signed-in account details will be used for this order.")} </p>

              {false && <details id="terms" className="group mb-5 scroll-mt-24 overflow-hidden rounded-xl border border-cyan-300/30 bg-[#0b151d] text-white">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-4 font-black marker:content-none">
                  <span className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-cyan-300" />
                    Terms &amp; Conditions
                  </span>
                  <ChevronRight className="h-4 w-4 text-cyan-300 transition-transform group-open:rotate-90" />
                </summary>
                <ul className="space-y-2 border-t border-white/10 px-5 py-4 text-xs leading-5 text-slate-300">
                  {publicPage.terms.map((term) => (
                    <li key={term} className="flex gap-2">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan-300" />
                      <span>{term}</span>
                    </li>
                  ))}
                </ul>
              </details>}

              {ticketsLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-20 w-full rounded-xl" />
                  <Skeleton className="h-20 w-full rounded-xl" />
                </div>
              ) : (
                <TicketWidget
                  ticketTypes={tickets}
                  onCheckout={handleCheckout}
                  isLoading={checkoutLoading}
                  checkoutLabel={
                    publicPage.ctaLabel ||
                    (publicPage.isPaidEvent ? t.checkout : t.reserve)
                  }
                  amountLabel={publicPage.isPaidEvent ? t.total : t.selected}
                  freeEvent={!publicPage.isPaidEvent}
                  locale={locale}
                />
              )}

            <p className="mt-5 border-t border-zinc-100 pt-4 text-xs leading-5 text-zinc-500 dark:border-slate-700 dark:text-slate-300">
                {t.terms}
                {" "}
                <Link href={`/refund-policy?locale=${locale}`} className="font-semibold text-cyan-700 underline-offset-2 hover:underline dark:text-cyan-300">
                  {locale === "ar" ? "سياسة الاسترداد" : "Refund policy"}
                </Link>
              </p>
            </section>
          </aside>
        </div>
      </main>

      {expandedMedia ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Event media ${expandedMediaIndex! + 1}`}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-4 sm:p-8"
          onClick={() => setExpandedMediaIndex(null)}
        >
          <div
            className="relative flex h-full w-full max-w-6xl items-center justify-center"
            onClick={(event) => event.stopPropagation()}
            onTouchStart={(event) => { mediaSwipeStartX.current = event.touches[0]?.clientX ?? null; }}
            onTouchEnd={(event) => {
              const startX = mediaSwipeStartX.current;
              mediaSwipeStartX.current = null;
              const endX = event.changedTouches[0]?.clientX;
              if (startX === null || endX === undefined || mediaItems.length < 2) return;
              const delta = endX - startX;
              if (Math.abs(delta) < 50) return;
              const forward = dir === "rtl" ? delta > 0 : delta < 0;
              setExpandedMediaIndex((index) => index === null ? 0 : (index + (forward ? 1 : -1) + mediaItems.length) % mediaItems.length);
            }}
          >
            <button type="button" onClick={() => setExpandedMediaIndex(null)} className="absolute right-0 top-0 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg transition hover:bg-zinc-100" aria-label="Close media viewer">
              <X className="h-5 w-5" />
            </button>
            {mediaItems.length > 1 ? <button type="button" onClick={() => setExpandedMediaIndex((index) => index === null ? 0 : (index - 1 + mediaItems.length) % mediaItems.length)} className="absolute left-0 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg transition hover:bg-zinc-100" aria-label="Previous media">
              <ArrowLeft className="h-5 w-5" />
            </button> : null}
            {isVideoMedia(expandedMedia) ? (
              <video src={expandedMedia} controls autoPlay className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl" />
            ) : (
              <img src={expandedMedia} alt={`${event.title} media ${expandedMediaIndex! + 1}`} className="max-h-full max-w-full rounded-2xl object-contain shadow-2xl" />
            )}
            {mediaItems.length > 1 ? <button type="button" onClick={() => setExpandedMediaIndex((index) => index === null ? 0 : (index + 1) % mediaItems.length)} className="absolute right-0 z-10 flex h-11 w-11 items-center justify-center rounded-full bg-white text-zinc-950 shadow-lg transition hover:bg-zinc-100" aria-label="Next media">
              <ChevronRight className="h-5 w-5" />
            </button> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
