"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, ChevronRight, Clock, ExternalLink, MapPin, PlusCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { withPublicLocale, type LocaleCode } from "@/lib/marketplace";
import { isInCategory, splitWhatsOn, whatsOnCategories, whatsOnDates, whatsOnDay, whatsOnSource, type SeasonalCategory, type WhatsOnItem } from "@/lib/whats-on";

const copy = {
  en: {
    title: "What's on in Bahrain", intro: "A guide to events by other organizers. Not sold on iTicket.", now: "This week", later: "Coming up", free: "Free entry",
    illustration: "Illustration photo", noTime: "See the event page for times", open: "Open event page", organizer: "Organizing an event?", list: "List it and sell tickets on iTicket",
    note: (source: string, checked: string) => `This event is not organized or sold by iTicket. Source: ${source}, checked ${checked}. Dates can change.`,
  },
  ar: {
    title: "ماذا يحدث في البحرين", intro: "دليل لفعاليات ينظمها آخرون. تذاكرها لا تُباع في iTicket.", now: "هذا الأسبوع", later: "قريبًا", free: "دخول مجاني",
    illustration: "صورة توضيحية", noTime: "الوقت على صفحة الفعالية", open: "افتح صفحة الفعالية", organizer: "هل تنظم فعالية؟", list: "أضفها وبِع تذاكرها على iTicket",
    note: (source: string, checked: string) => `هذه الفعالية ليست من تنظيم iTicket ولا تُباع تذاكرها هنا. المصدر: ${source}، تم التحقق في ${checked}. قد تتغير المواعيد.`,
  },
};

export function WhatsOnSection({ locale, category, onLoaded }: { locale: LocaleCode; category: string; onLoaded: (hasItems: boolean, seasons: SeasonalCategory[]) => void }) {
  const [items, setItems] = useState<WhatsOnItem[]>([]);
  const [seasons, setSeasons] = useState<SeasonalCategory[]>([]);
  const [open, setOpen] = useState<WhatsOnItem | null>(null);
  const t = copy[locale];
  const ar = locale === "ar";

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/mobile/v1/whats-on", { signal: controller.signal })
      .then((response) => (response.ok ? response.json() : { items: [] }))
      .then((data: { items?: WhatsOnItem[]; seasons?: SeasonalCategory[] }) => { setItems(data.items ?? []); setSeasons(data.seasons ?? []); onLoaded(!!data.items?.length, data.seasons ?? []); })
      .catch(() => undefined);
    return () => controller.abort();
  }, [onLoaded]);

  const visible = items.filter((item) => !category || isInCategory(item, category));
  if (!visible.length) return null;
  // The guide's own categories get a row each, so they don't crowd out the rest. A chosen one lists all its events together.
  const chosen = seasons.find((season) => season.slug === category);
  const seasonRows = chosen ? [{ season: chosen, items: visible }] : seasons.map((season) => ({ season, items: visible.filter((item) => item.category === season.slug) })).filter((row) => row.items.length);
  const { now, later } = splitWhatsOn(chosen ? [] : visible.filter((item) => !seasons.some((season) => season.slug === item.category)));
  const name = (item: WhatsOnItem) => (ar && item.titleAr) || item.title;
  const place = (item: WhatsOnItem) => (ar && item.venueAr) || item.venue;
  const label = (item: WhatsOnItem) => { const found = whatsOnCategories.find((entry) => entry.slug === item.category); return ar ? found?.labelAr : found?.label; };

  const card = (item: WhatsOnItem, seasonal = false) => (
    <button key={item.id} type="button" onClick={() => setOpen(item)} className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white text-start transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900">
        <span className="relative block aspect-video w-full shrink-0 bg-slate-900">
          <img src={item.imageUrl} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 group-hover:scale-105" />
          <span className="absolute start-3 top-3 flex gap-2">
            {seasonal ? null : <Pill>{label(item)}</Pill>}
            {item.free ? <Pill dark>{t.free}</Pill> : null}
          </span>
          {!item.officialImage ? <span className="absolute bottom-2 end-2 rounded bg-black/65 px-2 py-0.5 text-[10px] text-white">{t.illustration}</span> : null}
        </span>
        <span className="block space-y-1 p-4">
          <span className="line-clamp-2 text-base font-black leading-6 text-slate-950 dark:text-white">{name(item)}</span>
          <span className="block text-xs font-bold text-cyan-700 dark:text-cyan-300">{whatsOnDates(item, locale)}</span>
          <span className="line-clamp-1 text-xs text-slate-600 dark:text-slate-300">{place(item)}</span>
        </span>
    </button>
  );

  return (
    <section aria-labelledby="whats-on-title" className="mb-20">
      <h2 id="whats-on-title" className="text-2xl font-black tracking-tight sm:text-4xl">{t.title}</h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{t.intro}</p>

      {seasonRows.map(({ season, items: events }) => (
        <div key={season.slug}>
          <h3 className="mb-3 mt-7 text-base font-black">{ar ? season.labelAr : season.label}</h3>
          <div className={category ? "grid gap-4 sm:grid-cols-2 lg:grid-cols-3" : "scrollbar-hide -mx-4 grid auto-cols-[minmax(250px,290px)] grid-flow-col justify-start gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0"}>
            {events.map((item) => card(item, true))}
          </div>
        </div>
      ))}

      {now.length ? (
        <>
          <h3 className="mb-3 mt-7 text-base font-black">{t.now}</h3>
          <div className="scrollbar-hide -mx-4 grid auto-cols-[minmax(250px,290px)] grid-flow-col justify-start gap-4 overflow-x-auto px-4 pb-2 sm:mx-0 sm:px-0">
            {now.map((item) => card(item))}
          </div>
        </>
      ) : null}

      {later.length ? (
        <>
          <h3 className="mb-3 mt-7 text-base font-black">{t.later}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {later.map((item) => (
              <button key={item.id} type="button" onClick={() => setOpen(item)} className="flex items-stretch overflow-hidden rounded-2xl border border-slate-200 bg-white text-start transition hover:border-blue-300 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 dark:border-slate-800 dark:bg-slate-900">
                <span className="flex w-16 shrink-0 flex-col items-center justify-center bg-slate-100 py-3 dark:bg-slate-800">
                  <span className="text-xl font-black">{whatsOnDay(item.from, locale, { day: "numeric" })}</span>
                  <span className="text-xs text-slate-600 dark:text-slate-300">{whatsOnDay(item.from, locale, { month: "short" })}</span>
                </span>
                <span className="min-w-0 flex-1 self-center px-4 py-3">
                  <span className="line-clamp-2 text-sm font-black leading-5">{name(item)}</span>
                  <span className="mt-1 line-clamp-1 text-xs text-slate-600 dark:text-slate-300">{label(item)} · {place(item)}</span>
                </span>
                <img src={item.imageUrl} alt="" loading="lazy" className="w-32 shrink-0 object-cover" />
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

      <Dialog open={!!open} onOpenChange={(next) => { if (!next) setOpen(null); }}>
        <DialogContent dir={ar ? "rtl" : "ltr"} className="z-[100] [&>button:last-child]:rounded-full [&>button:last-child]:bg-white [&>button:last-child]:p-1.5 [&>button:last-child]:text-slate-900 [&>button:last-child]:opacity-100 max-h-[92svh] gap-0 overflow-y-auto border-slate-200 bg-white p-0 text-slate-900 dark:border-slate-800 dark:bg-slate-950 dark:text-white sm:max-w-lg">
          {open ? (
            <>
              <div className="relative aspect-video bg-slate-900">
                <img src={open.imageUrl} alt="" className="h-full w-full object-cover" />
              </div>
              {!open.officialImage || open.imageCredit ? <p className="px-6 pt-3 text-xs text-slate-600 dark:text-slate-400">{[open.officialImage ? "" : t.illustration, open.imageCredit].filter(Boolean).join(" · ")}</p> : null}
              <div className="space-y-4 p-6 pt-4">
                <p className="text-xs font-black text-cyan-700 dark:text-cyan-300">{label(open)}{open.free ? ` · ${t.free}` : ""}</p>
                <DialogTitle className="text-start text-2xl font-black leading-tight">{name(open)}</DialogTitle>
                <Row icon={CalendarDays}>{whatsOnDates(open, locale)}</Row>
                <Row icon={Clock}>{(ar && open.hoursAr) || open.hours || t.noTime}</Row>
                <Row icon={MapPin}>{place(open)}</Row>
                <DialogDescription className="rounded-xl bg-slate-100 p-4 text-start text-xs leading-5 text-slate-600 dark:bg-slate-900 dark:text-slate-300">
                  {t.note(whatsOnSource(open.url), whatsOnDay(open.checked, locale, { day: "numeric", month: "short", year: "numeric" }))}
                </DialogDescription>
                <a href={open.url} target="_blank" rel="noopener noreferrer" className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-blue-600 px-6 text-sm font-black text-white transition hover:bg-blue-700">{t.open}<ExternalLink className="h-4 w-4" /></a>
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </section>
  );
}

function Pill({ children, dark }: { children: React.ReactNode; dark?: boolean }) {
  return <span className={dark ? "rounded-full bg-slate-900/80 px-3 py-1 text-[11px] font-bold text-white" : "rounded-full bg-white px-3 py-1 text-[11px] font-bold text-slate-900"}>{children}</span>;
}

function Row({ icon: Icon, children }: { icon: typeof MapPin; children: React.ReactNode }) {
  return <p className="flex items-center gap-3 text-sm"><Icon className="h-5 w-5 shrink-0 text-cyan-700 dark:text-cyan-300" />{children}</p>;
}
