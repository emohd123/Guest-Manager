"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Clock, ExternalLink, Gift, MapPin, PlusCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { withPublicLocale, type LocaleCode } from "@/lib/marketplace";
import { Photo } from "@/components/shared/photo";
import { searchHref } from "@/lib/discovery-filters";
import { APP_STORE_URL, drawIsOpen, GOOGLE_PLAY_URL, splitWhatsOn, type TicketDraw, whatsOnCategoryLabel, whatsOnDates, whatsOnDay, type WhatsOnGuide, type WhatsOnItem } from "@/lib/whats-on";

const copy = {
  en: {
    title: "What's on in Bahrain", now: "This week", later: "Coming up", free: "Free entry", all: "View all",
    illustration: "Illustration photo", noTime: "See the event page for times", open: "Open event page", organizer: "Organizing an event?", list: "List it and sell tickets on iTicket",
    note: "This event is not organized or sold by iTicket.",
  },
  ar: {
    title: "ماذا يحدث في البحرين", now: "هذا الأسبوع", later: "قريبًا", free: "دخول مجاني", all: "عرض الكل",
    illustration: "صورة توضيحية", noTime: "الوقت على صفحة الفعالية", open: "افتح صفحة الفعالية", organizer: "هل تنظم فعالية؟", list: "أضفها وبِع تذاكرها على iTicket",
    note: "هذه الفعالية ليست من تنظيم iTicket ولا تُباع تذاكرها هنا.",
  },
};

/** The home page rows of events by other organizers. */
export function WhatsOnSection({ locale, guide, onOpen }: { locale: LocaleCode; guide: WhatsOnGuide; onOpen: (item: WhatsOnItem) => void }) {
  const { items, seasons } = guide;
  const t = copy[locale];
  const ar = locale === "ar";
  if (!items.length) return null;
  // The guide's own categories get a row each, so they don't crowd out the rest.
  const seasonRows = seasons.map((season) => ({ season, items: items.filter((item) => item.category === season.slug) })).filter((row) => row.items.length);
  const { now, later } = splitWhatsOn(items.filter((item) => !seasons.some((season) => season.slug === item.category)));
  const name = (item: WhatsOnItem) => (ar && item.titleAr) || item.title;
  const place = (item: WhatsOnItem) => (ar && item.venueAr) || item.venue;
  const label = (item: WhatsOnItem) => whatsOnCategoryLabel(item, locale);
  const rowStyle = "scrollbar-hide -mx-4 grid auto-cols-[minmax(250px,290px)] grid-flow-col justify-start gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0";

  const card = (item: WhatsOnItem, seasonal = false) => (
    <button key={item.id} type="button" onClick={() => onOpen(item)} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-start transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900">
        <span className="relative block aspect-video w-full shrink-0 bg-slate-900">
          <Photo src={item.imageUrl} sizes="(min-resolution: 2.5dppx) 210px, 290px" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          <span className="absolute start-3 top-3 flex gap-2">
            {seasonal ? null : <Pill>{label(item)}</Pill>}
            {item.free ? <Pill dark>{t.free}</Pill> : null}
          </span>
          {!item.officialImage ? <span className="absolute bottom-2 end-2 rounded bg-black/65 px-2 py-0.5 text-[10px] text-white">{t.illustration}</span> : null}
        </span>
        <span className="block space-y-1 p-4">
          <span className="line-clamp-2 text-base font-black leading-6 text-slate-950 dark:text-white">{name(item)}</span>
          <span suppressHydrationWarning className="block text-xs font-bold text-cyan-700 dark:text-cyan-300">{whatsOnDates(item, locale)}</span>
          <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300">{place(item)}</span>
        </span>
    </button>
  );

  return (
    <section aria-labelledby="whats-on-title" className="mb-20">
      <h2 id="whats-on-title" className="text-2xl font-black tracking-tight sm:text-4xl">{t.title}</h2>

      {seasonRows.map(({ season, items: events }) => (
        <div key={season.slug}>
          <div className="mb-3 mt-7 flex items-center justify-between gap-4">
            <h3 className="text-base font-black">{ar ? season.labelAr : season.label}</h3>
            <Link href={searchHref(locale, { category: season.slug })} aria-label={`${t.all}: ${ar ? season.labelAr : season.label}`} className="flex min-h-9 shrink-0 items-center gap-1 text-sm font-bold text-cyan-700 hover:text-cyan-600 dark:text-cyan-300">{t.all}<ChevronRight className="h-4 w-4 rtl:rotate-180" /></Link>
          </div>
          <div className={rowStyle}>{events.map((item) => card(item, true))}</div>
        </div>
      ))}

      {now.length ? (
        <>
          <h3 className="mb-3 mt-7 text-base font-black">{t.now}</h3>
          <div className={rowStyle}>{now.map((item) => card(item))}</div>
        </>
      ) : null}

      {later.length ? (
        <>
          <h3 className="mb-3 mt-7 text-base font-black">{t.later}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {later.map((item) => (
              <button key={item.id} type="button" onClick={() => onOpen(item)} className="flex items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white text-start transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900">
                <span className="flex w-16 shrink-0 flex-col items-center justify-center bg-slate-100 py-3 dark:bg-slate-800">
                  <span suppressHydrationWarning className="text-xl font-black">{whatsOnDay(item.from, locale, { day: "numeric" })}</span>
                  <span suppressHydrationWarning className="text-xs text-slate-600 dark:text-slate-300">{whatsOnDay(item.from, locale, { month: "short" })}</span>
                </span>
                <span className="min-w-0 flex-1 self-center px-4 py-3">
                  <span className="line-clamp-2 text-sm font-black leading-5">{name(item)}</span>
                  <span className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">{label(item)} · {place(item)}</span>
                </span>
                <Photo src={item.imageUrl} sizes="128px" className="w-32 shrink-0 object-cover" />
              </button>
            ))}
          </div>
        </>
      ) : null}

      <Link href={withPublicLocale("/contact?service=ticketing-services", locale)} className="mt-5 flex items-center gap-4 rounded-2xl border border-slate-300 p-4 transition hover:border-blue-400 dark:border-slate-700">
        <PlusCircle className="h-6 w-6 shrink-0 text-cyan-700 dark:text-cyan-300" />
        <span className="flex-1"><span className="block text-sm font-black">{t.organizer}</span><span className="block text-xs text-slate-600 dark:text-slate-300">{t.list}</span></span>
        <ChevronRight className="h-5 w-5 text-slate-500 rtl:rotate-180" />
      </Link>
    </section>
  );
}

/** Everything about one event by another organizer, with a link to its own page. */
export function WhatsOnDetails({ locale, item, onClose }: { locale: LocaleCode; item: WhatsOnItem | null; onClose: () => void }) {
  const t = copy[locale];
  const ar = locale === "ar";
  return (
    <Dialog open={!!item} onOpenChange={(next) => { if (!next) onClose(); }}>
      <DialogContent dir={ar ? "rtl" : "ltr"} className="z-[100] [&>button:last-child]:rounded-full [&>button:last-child]:bg-white [&>button:last-child]:p-1.5 [&>button:last-child]:text-slate-900 [&>button:last-child]:opacity-100 max-h-[92svh] gap-0 overflow-y-auto border-slate-200 bg-white p-0 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white sm:max-w-lg">
        {item ? (
          <>
            {item.gallery && item.gallery.length > 1 ? <Gallery key={item.id} pictures={item.gallery} locale={locale} /> : (
              <div className="relative aspect-video bg-slate-900">
                <Photo src={item.imageUrl} sizes="(max-width: 640px) 70vw, 512px" loading="eager" className="h-full w-full object-cover" />
              </div>
            )}
            {!item.officialImage || item.imageCredit ? <p className="px-6 pt-3 text-xs text-slate-600 dark:text-slate-400">{[item.officialImage ? "" : t.illustration, item.imageCredit].filter(Boolean).join(" · ")}</p> : null}
            <div className="space-y-4 p-6 pt-4">
              <p className="text-xs font-black text-cyan-700 dark:text-cyan-300">{whatsOnCategoryLabel(item, locale)}{item.free ? ` · ${t.free}` : ""}</p>
              <DialogTitle className="text-start text-2xl font-black leading-tight">{(ar && item.titleAr) || item.title}</DialogTitle>
              {item.draw ? <DrawBox draw={item.draw} open={drawIsOpen(item)} locale={locale} /> : null}
              <Row icon={CalendarDays}>{whatsOnDates(item, locale)}</Row>
              <Row icon={Clock}>{(ar && item.hoursAr) || item.hours || t.noTime}</Row>
              <Row icon={MapPin}>{(ar && item.venueAr) || item.venue}</Row>
              <DialogDescription className="rounded-xl bg-slate-100 p-4 text-start text-xs leading-5 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                {t.note}
              </DialogDescription>
              <a href={item.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-black text-white transition hover:bg-blue-700">{t.open}<ExternalLink className="h-4 w-4" /></a>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** The ticket draw. Entering happens in the app, so this leads there. */
function DrawBox({ draw, open, locale }: { draw: TicketDraw; open: boolean; locale: LocaleCode }) {
  const ar = locale === "ar";
  const closes = new Date(draw.closes).toLocaleString(ar ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit", hour12: true });
  const store = "flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-full bg-slate-900 px-4 text-sm font-black text-white transition hover:bg-slate-700 dark:bg-white dark:text-slate-900";
  return (
    <div className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 dark:border-amber-300/40 dark:bg-amber-300/10">
      <p className="flex items-center gap-2 text-base font-black"><Gift className="h-5 w-5 shrink-0 text-amber-600 dark:text-amber-300" />{ar ? "اربح تذكرتين لهذه الفعالية" : `Win ${draw.tickets} tickets to this event`}</p>
      {open ? (
        <>
          <p className="text-sm leading-6">{ar ? `سجّل في السحب من تطبيق iTicket، والمشاركة مجانية. يُغلق السحب ${closes}.` : `Register for the draw in the iTicket app. It's free. Closes ${closes}.`}</p>
          <div className="flex flex-wrap gap-2">
            <a href={APP_STORE_URL} target="_blank" rel="noopener noreferrer" className={store}>App Store</a>
            <a href={GOOGLE_PLAY_URL} target="_blank" rel="noopener noreferrer" className={store}>Google Play</a>
          </div>
        </>
      ) : <p className="text-sm leading-6">{ar ? "انتهى التسجيل في السحب." : "This draw has closed."}</p>}
    </div>
  );
}

/** All pictures of one event, whole and in order. Swipe, or use the arrows. */
function Gallery({ pictures, locale }: { pictures: string[]; locale: LocaleCode }) {
  const row = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(0);
  const ar = locale === "ar";
  const go = (index: number) => row.current?.children[index]?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "start" });
  const arrow = "absolute top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-slate-900/75 text-white";
  return (
    <div className="relative bg-slate-900">
      <div ref={row} tabIndex={0} role="group" aria-label={ar ? "صور الفعالية" : "Event pictures"} onScroll={(event) => setShown(Math.round(Math.abs(event.currentTarget.scrollLeft) / event.currentTarget.clientWidth))} className="flex snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {pictures.map((picture, index) => (
          <Photo key={picture} src={picture} alt={ar ? `صورة ${index + 1} من ${pictures.length}` : `Picture ${index + 1} of ${pictures.length}`} sizes="(max-width: 640px) 100vw, 512px" loading={index < 2 ? "eager" : "lazy"} className="h-[60svh] w-full shrink-0 snap-start object-contain" />
        ))}
      </div>
      {shown > 0 ? <button type="button" onClick={() => go(shown - 1)} aria-label={ar ? "الصورة السابقة" : "Previous picture"} className={`${arrow} start-3`}><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></button> : null}
      {shown < pictures.length - 1 ? <button type="button" onClick={() => go(shown + 1)} aria-label={ar ? "الصورة التالية" : "Next picture"} className={`${arrow} end-3`}><ChevronRight className="h-5 w-5 rtl:rotate-180" /></button> : null}
      <span dir="ltr" className="absolute bottom-3 start-3 rounded-full bg-slate-900/75 px-3 py-1 text-xs font-bold text-white">{shown + 1} / {pictures.length}</span>
    </div>
  );
}

function Pill({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <span className={dark ? "rounded-full bg-slate-900/80 px-3 py-1 text-[11px] font-bold text-white" : "rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-900"}>{children}</span>;
}

function Row({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return <p className="flex items-center gap-3 text-sm"><Icon className="h-5 w-5 shrink-0 text-cyan-700 dark:text-cyan-300" />{children}</p>;
}
