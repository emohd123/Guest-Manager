"use client";

import { parseDbTimestamp } from "@/lib/timezones";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { arSA } from "date-fns/locale";
import { BadgeCheck, CalendarDays, ChevronRight, Headphones, Heart, MapPin, Search, ShieldCheck, Sparkles, Ticket, UsersRound, Zap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CategoryCircles, categoryImage } from "@/components/marketplace/category-circles";
import { FeaturedEvents, featuredEvents } from "@/components/marketplace/featured-events";
import { WhatsOnDetails, WhatsOnSection } from "@/components/marketplace/whats-on-section";
import { searchHref } from "@/lib/discovery-filters";
import type { WhatsOnGuide, WhatsOnItem } from "@/lib/whats-on";
import { AiConcierge } from "@/components/marketplace/ai-concierge";
import { Reveal, Spotlight } from "@/components/visual/reactbits";
import { eventCategories, formatEventPrice, withPublicLocale, type LocaleCode } from "@/lib/marketplace";
import type { MarketplaceDiscoveryResponse, MarketplaceEvent } from "@/types/marketplace";
import { cn } from "@/lib/utils";

// Subject-relevant backgrounds for the managed-services cards.
const SERVICE_IMAGE_IDS: Record<string, string> = {
  conferences: "1540575467063-178a50c2df87",
  corporate: "1517048676732-d65bc937f952",
  launches: "1475721027785-f74eccf877e2",
  "private-events": "1519225421980-715cb0215aed",
  staffing: "1522071820081-009f0129c71c",
  "ticketing-services": "1459749411175-04bf5292ceea",
};

function serviceImage(slug: string): string {
  const id = SERVICE_IMAGE_IDS[slug] ?? SERVICE_IMAGE_IDS.conferences;
  return `https://images.unsplash.com/photo-${id}?w=560&h=360&fit=crop&auto=format&q=70`;
}

type MarketplaceClientProps = {
  data: MarketplaceDiscoveryResponse;
  guide: WhatsOnGuide;
  locale: LocaleCode;
};

/** The home page. Searching and filtering live on the search page, as in the app. */
export function MarketplaceClient({ data, guide, locale }: MarketplaceClientProps) {
  const [guideItem, setGuideItem] = useState<WhatsOnItem | null>(null);
  const events = data.events;
  const upcomingEvents = events.slice(0, 8);
  const popularEvents = events.slice(0, 12);
  const featured = useMemo(() => featuredEvents(events, guide), [events, guide]);
  // Falls back to the standard list, so the circles stay even when the events can't be loaded.
  const publicCategories = (data.categories.length ? data.categories : eventCategories.map((item) => ({ ...item, count: 0 }))).filter((item) => item.kind !== "service");
  const serviceCategories = eventCategories.filter((item) => item.kind === "service");
  const circles = [...guide.seasons, ...publicCategories.filter((item) => item.slug !== "workshops" && !guide.seasons.some((season) => season.slug === item.slug))];
  const copy = locale === "ar" ? arCopy : enCopy;

  return (
    <div dir={locale === "ar" ? "rtl" : "ltr"} className={cn("home-page-surface relative min-h-screen overflow-hidden bg-white text-slate-900 dark:bg-slate-950 dark:text-white", !featured.length && "pt-16")}>
      <h1 className="sr-only">{locale === "ar" ? "الفعاليات في البحرين" : "Events in Bahrain"}</h1>
      {featured.length ? <FeaturedEvents items={featured} locale={locale} onGuide={setGuideItem} /> : null}

      <main className="relative z-10 mx-auto max-w-6xl bg-white px-4 pb-4 pt-2.5 dark:bg-slate-950 sm:px-8 sm:py-8 lg:px-12">
        <div className="-mx-4 mb-7 sm:mx-0 sm:mb-12">
          <CategoryCircles locale={locale} categories={circles} href={(category) => searchHref(locale, { category })} />
        </div>

        {upcomingEvents.length > 0 || !guide.items.length ? (
        <section className="mb-20">
          <div className="mb-7 flex items-end justify-between gap-6">
            <div>
              <p className="text-xs font-black uppercase tracking-[0.28em] text-cyan-300">{locale === "ar" ? "الأحدث" : "What's new"}</p>
              <h2 className="mt-2 text-3xl font-black uppercase tracking-tight sm:text-5xl">{locale === "ar" ? "فعاليات مختارة" : "Upcoming events"}</h2>
            </div>
          </div>

          {upcomingEvents.length > 0 ? (
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {upcomingEvents.map((event) => (
                <EventCard key={event.id} event={event} locale={locale} />
              ))}
            </div>
          ) : (
            <EmptyState title={copy.emptyTitle} body={copy.emptyBody} />
          )}
        </section>
        ) : null}

        <WhatsOnSection locale={locale} guide={guide} onOpen={setGuideItem} />

        {publicCategories.length > 0 ? (
          <section className="mb-16">
            <Reveal className="mb-6">
              <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600">
                {locale === "ar" ? "تصفّح" : "Browse"}
              </p>
              <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-4xl">
                {locale === "ar" ? "تصفّح حسب الفئة" : "Browse by category"}
              </h2>
            </Reveal>
            <div className="flex flex-wrap justify-center gap-3">
              {publicCategories.map((item) => (
                <Link
                  key={item.slug}
                  href={searchHref(locale, { category: item.slug })}
                  className="group relative aspect-[4/3] w-[calc(50%-0.375rem)] overflow-hidden rounded-2xl border border-slate-200 text-left sm:w-[calc(33.333%-0.5rem)] lg:w-[calc(20%-0.6rem)]"
                >
                  <img
                    src={categoryImage(item.slug)}
                    alt={item.label}
                    loading="lazy"
                    className="absolute inset-0 h-full w-full object-cover transition duration-500 group-hover:scale-110"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/15 to-black/10 transition group-hover:from-black/75" />
                  <div className="absolute inset-x-3 bottom-3">
                    <p className="text-sm font-black text-white">{locale === "ar" ? item.labelAr : item.label}</p>
                    {item.count > 0 ? (
                      <p className="text-[11px] font-bold text-cyan-200">
                        {item.count} {locale === "ar" ? "فعالية" : item.count === 1 ? "event" : "events"}
                      </p>
                    ) : null}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <RailSection title={copy.popularTitle} eyebrow={copy.popularEyebrow} events={popularEvents} locale={locale} />

        <section className="grid gap-10 border-y border-slate-200 py-14 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600">{copy.servicesEyebrow}</p>
            <h2 className="mt-3 text-3xl font-black tracking-tight sm:text-5xl">{copy.servicesTitle}</h2>
            <p className="mt-5 max-w-xl text-base leading-7 text-slate-600">{copy.servicesBody}</p>
            <Button asChild className="mt-8 rounded-full bg-cyan-300 px-7 font-black text-black hover:bg-cyan-200">
              <Link href={withPublicLocale("/contact", locale)}>{copy.workWithUs}</Link>
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {serviceCategories.map((item) => (
              <Link
                key={item.slug}
                href={withPublicLocale(`/contact?service=${item.slug}`, locale)}
                className="group relative overflow-hidden rounded-2xl border border-slate-200 p-5 transition hover:border-cyan-200/40"
              >
                <img
                  src={serviceImage(item.slug)}
                  alt=""
                  loading="lazy"
                  className="absolute inset-0 h-full w-full object-cover opacity-70 transition duration-500 group-hover:scale-105 group-hover:opacity-90"
                />
                <div className="absolute inset-0 bg-gradient-to-r from-black/85 via-black/55 to-black/25" />
                <div className="relative">
                  <p className="text-lg font-black text-white">{locale === "ar" ? item.labelAr : item.label}</p>
                  <p className="mt-2 text-sm leading-6 text-white/80">
                    {serviceBlurbs[item.slug]?.[locale] ?? copy.managedService}
                  </p>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="border-t border-slate-200 py-14">
          <div className="grid gap-8 lg:grid-cols-[1.4fr_1fr] lg:items-center">
            <div className="grid gap-5 sm:grid-cols-2">
              {(locale === "ar" ? arTrust : enTrust).map((item) => (
                <div key={item.title} className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-300/15 text-blue-600">
                    <item.icon className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-black">{item.title}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-600">{item.body}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="lg:text-right">
              <p className="text-xs font-black uppercase tracking-[0.28em] text-slate-600">
                {locale === "ar" ? "طرق دفع آمنة" : "Secure payments"}
              </p>
              <div className="mt-4 flex flex-wrap gap-2.5 lg:justify-end">
                {["Visa", "Mastercard", "Apple Pay", "Benefit", "Google Pay"].map((p) => (
                  <span
                    key={p}
                    className="rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-black text-slate-800"
                  >
                    {p}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>
      </main>
      <WhatsOnDetails locale={locale} item={guideItem} onClose={() => setGuideItem(null)} />
      <AiConcierge locale={locale} />
    </div>
  );
}

const enTrust = [
  { icon: ShieldCheck, title: "Secure checkout", body: "Encrypted payments with Visa, Mastercard, Apple Pay & Benefit." },
  { icon: Zap, title: "Instant QR tickets", body: "Get your scannable tickets by email the moment you pay." },
  { icon: BadgeCheck, title: "Official ticket seller", body: "Real events curated and managed by the iTicket team." },
  { icon: Headphones, title: "24/7 support", body: "Help before, during, and after every event you book." },
];

const arTrust = [
  { icon: ShieldCheck, title: "دفع آمن", body: "مدفوعات مشفّرة عبر فيزا وماستركارد وآبل باي وبنفت." },
  { icon: Zap, title: "تذاكر QR فورية", body: "تصلك تذاكرك القابلة للمسح عبر البريد فور الدفع." },
  { icon: BadgeCheck, title: "بائع تذاكر رسمي", body: "فعاليات حقيقية يديرها فريق iTicket." },
  { icon: Headphones, title: "دعم على مدار الساعة", body: "مساعدة قبل وأثناء وبعد كل حجز." },
];

const serviceBlurbs: Record<string, { en: string; ar: string }> = {
  conferences: {
    en: "Multi-day agendas, badge printing, registration desks, and session check-in.",
    ar: "جداول لعدة أيام، طباعة بطاقات، ومكاتب تسجيل وتسجيل دخول الجلسات.",
  },
  corporate: {
    en: "End-to-end corporate events — invitations, RSVPs, and on-site coordination.",
    ar: "فعاليات الشركات بالكامل — دعوات وتأكيدات حضور وتنسيق في الموقع.",
  },
  launches: {
    en: "Product launches with guest lists, press check-in, and live capture.",
    ar: "إطلاق المنتجات مع قوائم الضيوف وتسجيل الصحافة والتغطية المباشرة.",
  },
  "private-events": {
    en: "Weddings and private parties with discreet, seamless guest management.",
    ar: "أعراس وفعاليات خاصة مع إدارة ضيوف سلسة وراقية.",
  },
  staffing: {
    en: "Trained door staff, scanners, and on-site coordinators for your event.",
    ar: "طاقم بوابة مدرب وأجهزة مسح ومنسقون في الموقع.",
  },
  "ticketing-services": {
    en: "We sell, scan, and reconcile your tickets — online and at the door.",
    ar: "نبيع ونمسح ونسوي تذاكرك — عبر الإنترنت وعند الباب.",
  },
};

/** Adapts a marketplace event to the ModalCards item shape (home + events pages). */
export function eventToModalCard(event: MarketplaceEvent, locale: LocaleCode) {
  const ar = locale === "ar";
  const title = ar && event.titleAr ? event.titleAr : event.title;
  const description = ar && event.shortDescriptionAr ? event.shortDescriptionAr : event.shortDescription;
  const image =
    event.coverImageUrl ?? categoryImage(event.categorySlug ?? "concerts");
  return {
    id: event.id,
    image,
    title,
    subtitle: `${format(parseDbTimestamp(event.startsAt), "EEE, MMM d · h:mm a", { locale: locale === "ar" ? arSA : undefined })}${event.venueName ? ` · ${event.venueName}` : ""}`,
    badge: formatEventPrice(event, locale),
    content: (
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
            <CalendarDays className="h-3.5 w-3.5 text-blue-600" />
            {format(parseDbTimestamp(event.startsAt), "EEEE, MMMM d, yyyy · h:mm a", { locale: locale === "ar" ? arSA : undefined })}
          </span>
          {event.venueName ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
              <MapPin className="h-3.5 w-3.5 text-pink-700" />
              {event.venueName}
            </span>
          ) : null}
          {event.category ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-bold text-slate-800">
              <Sparkles className="h-3.5 w-3.5 text-violet-500" />
              {event.category}
            </span>
          ) : null}
        </div>
        {description ? <p className="text-base leading-7 text-slate-600">{description}</p> : null}
        <p className="text-sm font-bold text-slate-600">{event.organizerName}</p>
      </div>
    ),
    actions: (
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-lg font-black text-slate-900">
          {formatEventPrice(event, locale)}
        </p>
        <div className="flex gap-3">
          <Button asChild variant="outline" className="rounded-full border-slate-300 bg-transparent font-black text-slate-900 hover:bg-slate-100 hover:text-slate-900">
            <Link href={withPublicLocale(event.publicUrl, locale)}>{ar ? "التفاصيل" : "Details"}</Link>
          </Button>
          <Button asChild className="rounded-full bg-cyan-300 px-6 font-black text-black hover:bg-cyan-200">
            <Link href={withPublicLocale(event.buyUrl, locale)}>
              {event.hasTickets ? (ar ? "شراء التذاكر" : "Buy tickets") : ar ? "عرض الفعالية" : "View event"}
            </Link>
          </Button>
        </div>
      </div>
    ),
  };
}

function EventCard({
  event,
  locale,
}: {
  event: MarketplaceEvent;
  locale: LocaleCode;
}) {
  const [saved, setSaved] = useState(false);
  const title = locale === "ar" && event.titleAr ? event.titleAr : event.title;
  const description = locale === "ar" && event.shortDescriptionAr ? event.shortDescriptionAr : event.shortDescription;
  const viewLabel = event.hasTickets
    ? locale === "ar"
      ? "\u0634\u0631\u0627\u0621 \u0627\u0644\u062a\u0630\u0627\u0643\u0631"
      : "Buy tickets"
    : locale === "ar"
      ? "\u0639\u0631\u0636 \u0627\u0644\u0641\u0639\u0627\u0644\u064a\u0629"
      : "View event";

  useEffect(() => {
    const favorites = JSON.parse(localStorage.getItem("events-hub-favorites") ?? "[]") as string[];
    setSaved(favorites.includes(event.id));
  }, [event.id]);

  function toggleFavorite() {
    const favorites = JSON.parse(localStorage.getItem("events-hub-favorites") ?? "[]") as string[];
    const next = favorites.includes(event.id)
      ? favorites.filter((id) => id !== event.id)
      : [...favorites, event.id];
    localStorage.setItem("events-hub-favorites", JSON.stringify(next));
    setSaved(next.includes(event.id));
  }

  return (
    <Spotlight className="rounded-[1.6rem]">
    <article className="group overflow-hidden rounded-[1.6rem] border border-slate-200 bg-white text-slate-900 shadow-[0_16px_50px_rgba(15,23,42,0.10)] backdrop-blur transition duration-300 hover:-translate-y-1 hover:border-blue-300 hover:bg-slate-50">
      <button type="button" onClick={() => { window.location.href = withPublicLocale(event.publicUrl, locale); }} className="block w-full text-left">
        <div className="relative aspect-[16/11] overflow-hidden bg-slate-900">
          {event.coverImageUrl ? (
            <img src={event.coverImageUrl} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_20%,rgba(56,189,248,0.18),transparent_28%),linear-gradient(135deg,#111827,#281052_58%,#0f172a)]">
              <Ticket className="h-10 w-10 text-slate-600" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/86 via-black/18 to-transparent" />
          <div className="absolute left-4 top-4 flex flex-wrap gap-2">
            <span className="rounded-full bg-white px-3 py-1 text-xs font-black text-black shadow-lg">
              {formatEventPrice(event, locale)}
            </span>
            {event.category ? (
              <span className="rounded-full border border-white/25 bg-black/50 px-3 py-1 text-xs font-bold text-white backdrop-blur">
                {event.category}
              </span>
            ) : null}
          </div>
          <div className="absolute bottom-4 left-4 right-4">
            <p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-200">
              {format(parseDbTimestamp(event.startsAt), "EEE, MMM d", { locale: locale === "ar" ? arSA : undefined })}
            </p>
            <h3 className="mt-2 line-clamp-2 text-2xl font-black leading-[1.05] text-white">{title}</h3>
          </div>
        </div>
      </button>
      <div className="space-y-4 p-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h3 className="line-clamp-2 text-lg font-black leading-tight text-slate-950">{title}</h3>
            <p className="mt-2 text-xs font-black uppercase tracking-[0.22em] text-slate-700">
            {event.organizerName}
            </p>
          </div>
          <button
            onClick={toggleFavorite}
            aria-label={saved ? "Remove from favorites" : "Save event"}
            className="rounded-full border border-slate-200 p-2 text-slate-600 transition hover:text-pink-700"
          >
            <Heart className={saved ? "h-4 w-4 fill-pink-400 text-pink-400" : "h-4 w-4"} />
          </button>
        </div>
        {description ? <p className="line-clamp-2 min-h-12 text-sm leading-6 text-slate-700">{description}</p> : null}
        <div className="grid gap-2 text-sm font-medium text-slate-700">
          <span className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 shrink-0 text-blue-600" />
            {format(parseDbTimestamp(event.startsAt), "EEE, MMM d - h:mm a", { locale: locale === "ar" ? arSA : undefined })}
          </span>
          <span className="flex items-center gap-2">
            <MapPin className="h-4 w-4 shrink-0 text-blue-600" />
            {event.venueName || event.locationText || (locale === "ar" ? "البحرين" : "Bahrain")}
          </span>
          <span className="flex items-center gap-2">
            <UsersRound className="h-4 w-4 shrink-0 text-blue-600" />
            {event.organizerName}
          </span>
        </div>
        <div className="grid grid-cols-[1fr_auto] gap-2">
          <Button asChild className="rounded-full bg-gradient-to-r from-blue-600 to-violet-600 font-black text-white hover:opacity-95">
            <Link href={withPublicLocale(event.buyUrl, locale)}>{viewLabel}</Link>
          </Button>
          <Button
            type="button"
            onClick={() => { window.location.href = withPublicLocale(event.publicUrl, locale); }}
            className="rounded-full border border-slate-300 bg-slate-100 px-5 font-black text-slate-900 hover:bg-slate-200"
          >
            {locale === "ar" ? "\u062a\u0641\u0627\u0635\u064a\u0644" : "Details"}
          </Button>
        </div>
      </div>
    </article>
    </Spotlight>
  );
}

function EmptyState({ title, body }: { title: string; body: string }) {
  return (
    <div className="rounded-[2rem] border border-slate-200 bg-white p-10 text-center">
      <Ticket className="mx-auto h-10 w-10 text-slate-600" />
      <h3 className="mt-4 text-2xl font-black">{title}</h3>
      <p className="mx-auto mt-3 max-w-xl text-slate-600">{body}</p>
    </div>
  );
}

function RailSection({
  title,
  eyebrow,
  events,
  locale,
}: {
  title: string;
  eyebrow: string;
  events: MarketplaceEvent[];
  locale: LocaleCode;
}) {
  if (events.length === 0) return null;

  return (
    <section className="mb-16">
      <div className="mb-6 flex items-center justify-between gap-5">
        <Reveal>
          <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600">{eyebrow}</p>
          <h2 className="mt-2 text-2xl font-black tracking-tight sm:text-4xl">{title}</h2>
        </Reveal>
        <Link href={searchHref(locale, { onSale: true })} className="inline-flex items-center gap-2 text-sm font-black text-blue-600">
          {locale === "ar" ? "\u0639\u0631\u0636 \u0627\u0644\u0643\u0644" : "View all"}
          <ChevronRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="scrollbar-hide grid auto-cols-[minmax(260px,300px)] grid-flow-col justify-start gap-4 overflow-x-auto pb-2">
        {events.map((event) => (
          <CompactEventCard key={`${title}-${event.id}`} event={event} locale={locale} />
        ))}
      </div>
    </section>
  );
}

function CompactEventCard({
  event,
  locale,
}: {
  event: MarketplaceEvent;
  locale: LocaleCode;
}) {
  const title = locale === "ar" && event.titleAr ? event.titleAr : event.title;

  return (
    <button
      type="button"
      onClick={() => { window.location.href = withPublicLocale(event.publicUrl, locale); }}
      className="group min-w-[260px] overflow-hidden rounded-2xl border border-slate-200 bg-white text-left text-slate-950 transition hover:border-blue-300 hover:bg-slate-50"
    >
      <div className="relative aspect-[16/10] bg-slate-900">
        {event.coverImageUrl ? (
          <img src={event.coverImageUrl} alt="" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
        ) : (
          <div className="flex h-full w-full items-center justify-center bg-[linear-gradient(135deg,#0f172a,#164e63)]">
            <Ticket className="h-8 w-8 text-slate-600" />
          </div>
        )}
        <span className="absolute bottom-3 left-3 rounded-full bg-white px-3 py-1 text-xs font-black text-black">
          {formatEventPrice(event, locale)}
        </span>
      </div>
      <div className="space-y-2 p-4">
        <h3 className="line-clamp-2 min-h-[3rem] text-base font-black leading-6 text-slate-950">{title}</h3>
        <p className="text-xs font-bold text-slate-700">{format(parseDbTimestamp(event.startsAt), "EEE, MMM d", { locale: locale === "ar" ? arSA : undefined })}</p>
        <p className="line-clamp-1 text-xs font-medium text-slate-700">{event.venueName || event.locationText || (locale === "ar" ? "البحرين" : "Bahrain")}</p>
      </div>
    </button>
  );
}

const enCopy = {
  eyebrow: "iTicket Bahrain",
  liveInBahrain: "Live in Bahrain",
  titleLead: "Every event,",
  titleAccent: "iTicket",
  title: "Every event, iTicket",
  subtitle:
    "Browse curated events, reserve QR tickets, and let our team run ticketing, check-in, and guest ops end to end.",
  quickStats: ["BHD payments", "Arabic + English", "QR tickets", "Managed by iTicket"],
  searchPlaceholder: "Search events, venues, artists, services...",
  allCategories: "All categories",
  explore: "Explore",
  myTickets: "My tickets",
  discover: "Discover",
  featured: "Featured events",
  loading: "Updating...",
  emptyTitle: "No public events yet",
  emptyBody: "Published events with public ticketing will appear here automatically.",
  servicesEyebrow: "Managed by iTicket",
  servicesTitle: "Need us to run the event with you?",
  servicesBody:
    "Our admin team can handle ticketing, registration, staffing, check-in devices, guest data, reporting, and attendee communication.",
  workWithUs: "Work with us",
  managedService: "Managed planning, ticketing, and event operations by the iTicket team.",
  popularEyebrow: "Top events",
  popularTitle: "Most popular events",
};

const arCopy = {
  eyebrow: "\u0625\u064a\u0641\u0646\u062a\u0633 \u0647\u0628 \u0627\u0644\u0628\u062d\u0631\u064a\u0646",
  liveInBahrain: "\u0645\u0628\u0627\u0634\u0631 \u0641\u064a \u0627\u0644\u0628\u062d\u0631\u064a\u0646",
  titleLead: "\u0643\u0644 \u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0627\u0644\u0628\u062d\u0631\u064a\u0646\u060c",
  titleAccent: "\u0641\u064a \u0645\u0643\u0627\u0646 \u0648\u0627\u062d\u062f.",
  title: "\u0627\u0643\u062a\u0634\u0641 \u0648\u0627\u062d\u062c\u0632 \u0648\u0627\u062d\u0636\u0631 \u0623\u0641\u0636\u0644 \u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0627\u0644\u0628\u062d\u0631\u064a\u0646.",
  subtitle:
    "\u0645\u0646\u0635\u0629 \u0645\u0645\u064a\u0632\u0629 \u0644\u0644\u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0627\u0644\u0639\u0627\u0645\u0629 \u0648\u062a\u062c\u0627\u0631\u0628 \u0627\u0644\u0634\u0631\u0643\u0627\u062a \u0648\u0627\u0644\u062a\u0630\u0627\u0643\u0631 \u0648\u062a\u0633\u062c\u064a\u0644 \u0627\u0644\u062d\u0636\u0648\u0631 \u0648\u062e\u062f\u0645\u0627\u062a \u0627\u0644\u0632\u0648\u0627\u0631.",
  quickStats: [
    "\u062f\u0641\u0639 \u0628\u0627\u0644\u062f\u064a\u0646\u0627\u0631",
    "\u0639\u0631\u0628\u064a + \u0625\u0646\u062c\u0644\u064a\u0632\u064a",
    "\u062a\u0630\u0627\u0643\u0631 QR",
    "\u0628\u0625\u062f\u0627\u0631\u0629 iTicket",
  ],
  searchPlaceholder: "\u0627\u0628\u062d\u062b \u0639\u0646 \u0641\u0639\u0627\u0644\u064a\u0629 \u0623\u0648 \u0645\u0643\u0627\u0646 \u0623\u0648 \u062e\u062f\u0645\u0629...",
  allCategories: "\u0643\u0644 \u0627\u0644\u0641\u0626\u0627\u062a",
  explore: "\u0627\u0633\u062a\u0643\u0634\u0641",
  myTickets: "\u062a\u0630\u0627\u0643\u0631\u064a",
  discover: "\u0627\u0643\u062a\u0634\u0641",
  featured: "\u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0645\u062e\u062a\u0627\u0631\u0629",
  loading: "\u062c\u0627\u0631\u064a \u0627\u0644\u062a\u062d\u062f\u064a\u062b...",
  emptyTitle: "\u0644\u0627 \u062a\u0648\u062c\u062f \u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0639\u0627\u0645\u0629 \u062d\u0627\u0644\u064a\u0627",
  emptyBody:
    "\u0633\u062a\u0638\u0647\u0631 \u0627\u0644\u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0627\u0644\u0645\u0646\u0634\u0648\u0631\u0629 \u0648\u0627\u0644\u0645\u062a\u0627\u062d\u0629 \u0644\u0644\u062d\u062c\u0632 \u0647\u0646\u0627 \u062a\u0644\u0642\u0627\u0626\u064a\u0627.",
  servicesEyebrow: "\u0628\u0625\u062f\u0627\u0631\u0629 \u0625\u064a\u0641\u0646\u062a\u0633 \u0647\u0628",
  servicesTitle: "\u0647\u0644 \u062a\u0631\u064a\u062f \u0645\u0646\u0627 \u0625\u062f\u0627\u0631\u0629 \u0627\u0644\u0641\u0639\u0627\u0644\u064a\u0629 \u0645\u0639\u0643\u061f",
  servicesBody:
    "\u0641\u0631\u064a\u0642\u0646\u0627 \u064a\u062f\u064a\u0631 \u0627\u0644\u062a\u0630\u0627\u0643\u0631 \u0648\u0627\u0644\u062a\u0633\u062c\u064a\u0644 \u0648\u0627\u0644\u0637\u0627\u0642\u0645 \u0648\u0623\u062c\u0647\u0632\u0629 \u0627\u0644\u062f\u062e\u0648\u0644 \u0648\u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u0636\u064a\u0648\u0641 \u0648\u0627\u0644\u062a\u0642\u0627\u0631\u064a\u0631 \u0648\u0627\u0644\u062a\u0648\u0627\u0635\u0644 \u0645\u0639 \u0627\u0644\u062d\u0636\u0648\u0631.",
  workWithUs: "\u062a\u0648\u0627\u0635\u0644 \u0645\u0639\u0646\u0627",
  managedService:
    "\u062a\u062e\u0637\u064a\u0637 \u0648\u062a\u0630\u0627\u0643\u0631 \u0648\u062a\u0634\u063a\u064a\u0644 \u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0628\u0625\u062f\u0627\u0631\u0629 \u0641\u0631\u064a\u0642 \u0625\u064a\u0641\u0646\u062a\u0633 \u0647\u0628.",
  popularEyebrow: "\u0623\u0647\u0645 \u0627\u0644\u0641\u0639\u0627\u0644\u064a\u0627\u062a",
  popularTitle: "\u0627\u0644\u0641\u0639\u0627\u0644\u064a\u0627\u062a \u0627\u0644\u0623\u0643\u062b\u0631 \u0637\u0644\u0628\u0627",
  weekendEyebrow: "\u0646\u0647\u0627\u064a\u0629 \u0627\u0644\u0623\u0633\u0628\u0648\u0639",
  weekendTitle: "\u062e\u0637\u0637 \u0646\u0647\u0627\u064a\u0629 \u0627\u0644\u0623\u0633\u0628\u0648\u0639 \u0641\u064a \u0627\u0644\u0628\u062d\u0631\u064a\u0646",
  attractionsEyebrow: "\u0648\u062c\u0647\u0627\u062a \u0648\u062a\u062c\u0627\u0631\u0628",
  attractionsTitle: "\u062a\u062c\u0627\u0631\u0628 \u062c\u062f\u064a\u0631\u0629 \u0628\u0627\u0644\u062a\u062c\u0631\u0628\u0629",
  thingsEyebrow: "\u0623\u0634\u064a\u0627\u0621 \u0644\u0644\u0642\u064a\u0627\u0645 \u0628\u0647\u0627",
  thingsTitle: "\u0623\u0634\u064a\u0627\u0621 \u0644\u0644\u0642\u064a\u0627\u0645 \u0628\u0647\u0627 \u0641\u064a \u0627\u0644\u0628\u062d\u0631\u064a\u0646",
};
