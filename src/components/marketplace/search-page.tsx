"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { CalendarDays, ChevronLeft, ChevronRight, Heart, Repeat, Search, SlidersHorizontal, X } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { CategoryCircles } from "@/components/marketplace/category-circles";
import { Photo } from "@/components/shared/photo";
import { useFavorites } from "@/components/marketplace/use-favorites";
import { WhatsOnDetails } from "@/components/marketplace/whats-on-section";
import { chosenDays, dayChoices, eventDay, filterCount, filterEvents, filterGuide, isDate, isWeek, noFilters, searchHref, type SearchFilters } from "@/lib/discovery-filters";
import { eventCategories, formatEventPrice, withPublicLocale, type LocaleCode } from "@/lib/marketplace";
import { parseDbTimestamp } from "@/lib/timezones";
import { cn } from "@/lib/utils";
import { addDays, bahrainToday, isOnDay, whatsOnDates, whatsOnDay, type WhatsOnGuide, type WhatsOnItem } from "@/lib/whats-on";
import type { MarketplaceEvent } from "@/types/marketplace";

type Props = { events: MarketplaceEvent[]; guide: WhatsOnGuide; locale: LocaleCode; initialQuery: string; initialFilters: SearchFilters };

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600";
const formatNumber = (value: number, locale: LocaleCode) => value.toLocaleString(locale === "ar" ? "ar-BH" : "en-BH");
const eventsText = (count: number, locale: LocaleCode) => locale === "ar" ? `الفعاليات: ${formatNumber(count, locale)}` : `${formatNumber(count, locale)} ${count === 1 ? "event" : "events"}`;

export function SearchPage({ events, guide, locale, initialQuery, initialFilters }: Props) {
  const ar = locale === "ar";
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState(initialFilters);
  const [sheet, setSheet] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const [guideItem, setGuideItem] = useState<WhatsOnItem | null>(null);
  const { saved, toggle } = useFavorites();

  // The address follows the filters, so a search can be shared and survives going back.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const timer = window.setTimeout(() => window.history.replaceState(null, "", searchHref(locale, filters, query)), 250);
    return () => window.clearTimeout(timer);
  }, [filters, locale, query]);

  const ownResults = useMemo(() => filterEvents(events, filters, query), [events, filters, query]);
  const guideResults = useMemo(() => filterGuide(guide.items, filters, query), [guide.items, filters, query]);
  const found = ownResults.length + guideResults.length;
  const count = filterCount(filters);
  const set = (change: Partial<SearchFilters>) => setFilters((current) => ({ ...current, ...change }));

  // Each category shows how many events it has with the other filters and the typed words applied.
  const categories = useMemo(() => [
    ...guide.seasons,
    ...eventCategories.filter((item) => item.kind !== "service" && !guide.seasons.some((season) => season.slug === item.slug)),
  ].map((item) => {
    const others = { ...filters, category: item.slug };
    return { slug: item.slug, label: item.label, labelAr: item.labelAr, imageUrl: "imageUrl" in item ? item.imageUrl : undefined, count: filterEvents(events, others, query).length + filterGuide(guide.items, others, query).length };
  }).filter((item) => item.count || item.slug === filters.category), [events, filters, guide, query]);

  const dayChips = (fromPage: boolean) => (
    <>
      {dayChoices.map((choice) => (
        <Chip key={choice.value} on={filters.day === choice.value} onClick={() => { set({ day: filters.day === choice.value ? "" : choice.value }); setCalendar(false); }}>{ar ? choice.labelAr : choice.label}</Chip>
      ))}
      <Chip on={isDate(filters.day)} onClick={() => { if (fromPage) { setCalendar(true); setSheet(true); } else setCalendar(!calendar); }}>
        <CalendarDays className="h-4 w-4" />
        <span suppressHydrationWarning>{isDate(filters.day) ? whatsOnDay(filters.day, locale, { weekday: "short", day: "numeric", month: "short" }) : ar ? "اختر تاريخًا" : "Choose a date"}</span>
      </Chip>
    </>
  );

  const ownRow = (event: MarketplaceEvent, timeOnly = false) => (
    <EventRow
      key={event.id}
      title={(ar && event.titleAr) || event.title}
      date={`${parseDbTimestamp(event.startsAt).toLocaleString(ar ? "ar-BH" : "en-GB", { timeZone: event.timezone || "Asia/Bahrain", hour: "numeric", minute: "2-digit", hour12: true, ...(timeOnly ? {} : { weekday: "short", day: "numeric", month: "short" }) })} · ${formatEventPrice(event, locale)}`}
      place={event.venueName || event.locationText || event.companyName}
      imageUrl={event.coverImageUrl}
      href={withPublicLocale(event.publicUrl, locale)}
      saved={saved.includes(event.id)}
      saveLabel={ar ? "حفظ الفعالية" : "Save event"}
      onSave={() => toggle(event.id)}
    />
  );
  const guideRow = (item: WhatsOnItem) => <EventRow key={item.id} title={(ar && item.titleAr) || item.title} date={whatsOnDates(item, locale)} place={(ar && item.venueAr) || item.venue} imageUrl={item.imageUrl} onClick={() => setGuideItem(item)} />;

  return (
    <div dir={ar ? "rtl" : "ltr"} className="min-h-screen bg-white pb-28 pt-[4.25rem] text-slate-900 dark:bg-slate-950 dark:text-white sm:pt-24">
      <div className="mx-auto w-full max-w-6xl sm:px-6 lg:px-8">
        <h1 className="sr-only">{ar ? "البحث عن الفعاليات" : "Search events"}</h1>
        <div className="flex gap-2 px-4 sm:px-0">
          <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-[14px] bg-indigo-50 px-3.5 ring-inset transition focus-within:ring-2 focus-within:ring-blue-600 dark:bg-slate-900 sm:h-14">
            <Search className="h-5 w-5 shrink-0 text-cyan-700 dark:text-cyan-300" />
            <input
              type="search"
              enterKeyHint="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              aria-label={ar ? "البحث عن الفعاليات" : "Search events"}
              placeholder={ar ? "فعالية أو مكان أو فنان" : "Event, venue or artist"}
              className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-slate-500 dark:placeholder:text-slate-400 [&::-webkit-search-cancel-button]:hidden"
            />
            {query ? <button type="button" onClick={() => setQuery("")} aria-label={ar ? "مسح البحث" : "Clear search"} className={cn("rounded-full p-1.5 text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white", focusRing)}><X className="h-4 w-4" /></button> : null}
          </div>
          <button type="button" onClick={() => { setCalendar(false); setSheet(true); }} aria-label={ar ? "عوامل التصفية" : "Filters"} className={cn("relative flex h-12 w-12 shrink-0 items-center justify-center gap-2 rounded-[14px] text-sm font-black transition sm:h-14 sm:w-auto sm:px-5", count ? "bg-blue-600 text-white" : "bg-indigo-50 text-cyan-700 dark:bg-slate-900 dark:text-cyan-300", focusRing)}>
            <SlidersHorizontal className="h-5 w-5" />
            <span className="hidden sm:inline">{ar ? "عوامل التصفية" : "Filters"}</span>
            {count ? <span className="absolute -end-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-slate-900 px-1 text-[11px] font-black text-white dark:bg-cyan-300 dark:text-slate-900">{formatNumber(count, locale)}</span> : null}
          </button>
        </div>

        <div className="scrollbar-hide mt-3.5 flex gap-2 overflow-x-auto px-4 py-1 sm:px-1">
          {dayChips(true)}
          <Chip on={filters.free} onClick={() => set({ free: !filters.free })}>{ar ? "دخول مجاني" : "Free entry"}</Chip>
        </div>

        {categories.length ? <div className="mt-3"><CategoryCircles locale={locale} categories={categories} selected={filters.category} onSelect={(category) => set({ category })} /></div> : null}

        <div className="mt-2 flex min-h-9 items-center justify-between gap-4 px-4 text-[13px] font-bold sm:px-0 sm:text-sm">
          <p aria-live="polite" className="text-slate-600 dark:text-slate-300">{eventsText(found, locale)}</p>
          {count ? <button type="button" onClick={() => setFilters(noFilters)} className={cn("rounded text-cyan-700 hover:text-cyan-600 dark:text-cyan-300", focusRing)}>{ar ? "مسح عوامل التصفية" : "Clear filters"}</button> : null}
        </div>

        <div className="mt-3 px-4 sm:px-0">
          {!found ? (
            <div className="space-y-4 py-4">
              <p className="text-slate-600 dark:text-slate-300">{ar ? "لم يتم العثور على فعاليات" : "No events found"}</p>
              {count || query ? <button type="button" onClick={() => { setQuery(""); setFilters(noFilters); }} className={cn("rounded-full border border-slate-200 px-4 py-2 text-sm font-bold hover:border-blue-300 dark:border-slate-700", focusRing)}>{ar ? "عرض جميع الفعاليات" : "Show all events"}</button> : null}
            </div>
          ) : isWeek(filters.day) ? (
            <Timeline days={chosenDays(filters.day)} events={ownResults} items={guideResults} locale={locale} ownRow={ownRow} guideRow={guideRow} />
          ) : (
            <>
              {ownResults.length ? <div className={cn(rowGrid, "mb-8")}>{ownResults.map((event) => ownRow(event))}</div> : null}
              {guideResults.length ? <><h2 className="mb-3 text-lg font-black tracking-tight sm:text-2xl">{ar ? "ماذا يحدث في البحرين" : "What's on in Bahrain"}</h2><div className={rowGrid}>{guideResults.map(guideRow)}</div></> : null}
            </>
          )}
        </div>
      </div>

      <Dialog open={sheet} onOpenChange={setSheet}>
        <DialogContent dir={ar ? "rtl" : "ltr"} showCloseButton={false} className="bottom-0 left-0 top-auto z-[100] flex max-h-[88svh] max-w-full translate-x-0 translate-y-0 flex-col gap-0 rounded-b-none rounded-t-[22px] border-0 bg-white p-0 text-slate-900 dark:bg-slate-950 dark:text-white sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:max-w-lg sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[22px]">
          <div className="flex items-center justify-between px-5 pb-2 pt-4">
            <DialogTitle className="text-xl font-black">{ar ? "عوامل التصفية" : "Filters"}</DialogTitle>
            <DialogDescription className="sr-only">{ar ? "اختر الفعاليات التي تريد رؤيتها" : "Choose which events to see"}</DialogDescription>
            <button type="button" onClick={() => setSheet(false)} aria-label={ar ? "إغلاق" : "Close"} className={cn("flex h-10 w-10 items-center justify-center rounded-full bg-indigo-50 dark:bg-slate-900", focusRing)}><X className="h-5 w-5" /></button>
          </div>
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto px-5 pb-5">
            <h3 className="text-[15px] font-black">{ar ? "متى؟" : "When?"}</h3>
            <div className="flex flex-wrap gap-2">{dayChips(false)}</div>
            {calendar ? <Calendar locale={locale} day={filters.day} onDay={(day) => { set({ day }); setCalendar(false); }} /> : null}
            <h3 className="pt-2 text-[15px] font-black">{ar ? "ما نوع الفعالية؟" : "What kind of event?"}</h3>
            <div className="flex flex-wrap gap-2">
              <Chip on={!filters.category} onClick={() => set({ category: "" })}>{ar ? "الكل" : "All"}</Chip>
              {categories.map((item) => <Chip key={item.slug} on={filters.category === item.slug} onClick={() => set({ category: filters.category === item.slug ? "" : item.slug })}>{ar ? item.labelAr : item.label} ({formatNumber(item.count, locale)})</Chip>)}
            </div>
            <h3 className="pt-2 text-[15px] font-black">{ar ? "المزيد" : "More"}</h3>
            <Toggle on={filters.free} onChange={(free) => set({ free })} label={ar ? "دخول مجاني" : "Free entry"} hint={ar ? "الفعاليات التي لا تحتاج إلى شراء تذكرة" : "Only events you don't pay to enter"} />
            {events.length || filters.onSale ? <Toggle on={filters.onSale} onChange={(onSale) => set({ onSale })} label={ar ? "التذاكر على iTicket" : "Tickets on iTicket"} hint={ar ? "الفعاليات التي يمكنك شراء تذاكرها هنا" : "Only events you can buy here"} /> : null}
          </div>
          <div className="flex gap-2.5 border-t border-slate-200 px-5 pb-6 pt-3 dark:border-slate-800 sm:pb-4">
            <button type="button" disabled={!count} onClick={() => { setFilters(noFilters); setCalendar(false); }} className={cn("h-12 rounded-full border border-slate-200 px-5 text-sm font-black disabled:opacity-45 dark:border-slate-700", focusRing)}>{ar ? "مسح الكل" : "Clear all"}</button>
            <button type="button" onClick={() => setSheet(false)} className={cn("h-12 flex-1 rounded-full bg-blue-600 px-4 text-sm font-black text-white hover:bg-blue-700", focusRing)}>{found ? ar ? `عرض النتائج (${formatNumber(found, locale)})` : `Show ${eventsText(found, locale)}` : ar ? "لا توجد فعاليات" : "No events found"}</button>
          </div>
        </DialogContent>
      </Dialog>
      <WhatsOnDetails locale={locale} item={guideItem} onClose={() => setGuideItem(null)} />
    </div>
  );
}

const rowGrid = "grid gap-2.5 md:grid-cols-2 md:gap-3";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <button type="button" aria-pressed={on} onClick={onClick} className={cn("inline-flex min-h-[38px] shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-xs font-bold transition sm:px-4 sm:text-sm", on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-200 bg-white hover:border-blue-300 dark:border-slate-700 dark:bg-slate-900", focusRing)}>{children}</button>;
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (on: boolean) => void; label: string; hint: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className={cn("flex min-h-[52px] w-full items-center gap-3 rounded-lg text-start", focusRing)}>
      <span className="flex-1"><span className="block text-sm font-bold">{label}</span><span className="block text-xs text-slate-600 dark:text-slate-400">{hint}</span></span>
      <span className={cn("flex h-7 w-12 shrink-0 rounded-full p-0.5 transition", on ? "justify-end bg-blue-600" : "justify-start bg-slate-300 dark:bg-slate-700")}><span className="h-6 w-6 rounded-full bg-white shadow" /></span>
    </button>
  );
}

/** One event in a list: its picture, name, date and place. */
function EventRow({ title, date, place, imageUrl, href, onClick, saved, saveLabel, onSave }: { title: string; date: string; place: string; imageUrl: string | null; href?: string; onClick?: () => void; saved?: boolean; saveLabel?: string; onSave?: () => void }) {
  // The picture and the space around the text belong to the link too.
  const target = "text-start outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-blue-600";
  return (
    <article className="group relative flex min-h-[84px] items-stretch overflow-hidden rounded-xl bg-[#F1F5FC] transition hover:bg-[#E6EDFA] dark:bg-slate-900 dark:hover:bg-slate-800">
      <div className="relative w-28 shrink-0 bg-slate-200 dark:bg-slate-800 sm:w-40">{imageUrl ? <Photo src={imageUrl} sizes="(max-width: 640px) 200px, 240px" className="absolute inset-0 h-full w-full object-cover" /> : null}</div>
      <div className="flex min-w-0 flex-1 flex-col items-start justify-center gap-0.5 px-3 py-2.5 sm:px-4 sm:py-4">
        <h3 className="line-clamp-2 text-[13px] font-bold leading-5 sm:text-base sm:leading-6">{href ? <Link href={href} className={target}>{title}</Link> : <button type="button" onClick={onClick} className={target}>{title}</button>}</h3>
        <p suppressHydrationWarning className="line-clamp-1 text-[11px] font-bold leading-[17px] text-cyan-700 dark:text-cyan-300 sm:text-[13px] sm:leading-5">{date}</p>
        <p className="line-clamp-1 text-[11px] leading-[17px] text-slate-600 dark:text-slate-400 sm:text-[13px] sm:leading-5">{place}</p>
      </div>
      {onSave ? <button type="button" aria-pressed={saved} aria-label={saveLabel} onClick={onSave} className={cn("relative z-10 flex w-11 shrink-0 items-center justify-center text-slate-500 hover:text-pink-600 dark:text-slate-400", focusRing)}><Heart className={cn("h-5 w-5", saved && "fill-pink-500 text-pink-500")} /></button> : null}
    </article>
  );
}

/**
 * A week as a line of dates, each with its events. An event of a few days is under each of them.
 * Events open on every one of the days are listed once, before the dates.
 */
function Timeline({ days, events, items, locale, ownRow, guideRow }: { days: string[]; events: MarketplaceEvent[]; items: WhatsOnItem[]; locale: LocaleCode; ownRow: (event: MarketplaceEvent, timeOnly?: boolean) => ReactNode; guideRow: (item: WhatsOnItem) => ReactNode }) {
  const ar = locale === "ar";
  const today = bahrainToday();
  const always = days.length > 1 ? items.filter((item) => days.every((day) => isOnDay(item, day))) : [];
  const dated = items.filter((item) => !always.includes(item));
  const groups = days.map((day) => ({ day, events: events.filter((event) => eventDay(event) === day), items: dated.filter((item) => isOnDay(item, day)) })).filter((group) => group.events.length || group.items.length);

  const group = (key: string, badge: ReactNode, title: string, count: number, rows: ReactNode) => (
    <li key={key} className="group/day flex gap-3 sm:gap-5">
      <div className="flex w-[46px] shrink-0 flex-col items-center sm:w-14">
        <div className="flex h-[50px] w-full flex-col items-center justify-center rounded-[14px] bg-blue-600 text-white sm:h-14">{badge}</div>
        <div aria-hidden className="w-0.5 flex-1 bg-slate-300 group-last/day:hidden dark:bg-slate-700" />
      </div>
      <div className="min-w-0 flex-1 pb-7">
        <div className="mb-2.5 flex min-h-[50px] flex-col justify-center sm:min-h-14">
          <h2 className="text-base font-extrabold leading-6 sm:text-lg">{title}</h2>
          <p className="text-xs text-slate-600 dark:text-slate-400 sm:text-sm">{eventsText(count, locale)}</p>
        </div>
        <div className={rowGrid}>{rows}</div>
      </div>
    </li>
  );

  return (
    <ol data-testid="event-timeline">
      {always.length ? group("always", <Repeat className="h-5 w-5" />, ar ? "كل يوم في هذه الفترة" : days[0] === today ? "Every day this week" : "Every day next week", always.length, always.map(guideRow)) : null}
      {groups.map(({ day, events: own, items: listed }) => {
        const name = whatsOnDay(day, locale, { weekday: "long" });
        const near = day === today ? (ar ? "اليوم" : "Today") : day === addDays(today, 1) ? (ar ? "غدًا" : "Tomorrow") : "";
        return group(
          day,
          <><span className="text-lg font-black leading-6">{whatsOnDay(day, locale, { day: "numeric" })}</span><span className="text-[10px] font-bold leading-[15px]">{whatsOnDay(day, locale, { month: "short" })}</span></>,
          near ? `${near} · ${name}` : name,
          own.length + listed.length,
          <>{own.map((event) => ownRow(event, true))}{listed.map(guideRow)}</>,
        );
      })}
    </ol>
  );
}

function Calendar({ locale, day, onDay }: { locale: LocaleCode; day: string; onDay: (day: string) => void }) {
  const ar = locale === "ar";
  const today = bahrainToday();
  // First day of the shown month, YYYY-MM-01.
  const [month, setMonth] = useState(() => `${(isDate(day) ? day : today).slice(0, 7)}-01`);
  const first = new Date(`${month}T00:00:00Z`);
  const length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const move = (offset: number) => setMonth(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1)).toISOString().slice(0, 10));
  const arrow = cn("rounded-full p-3 disabled:opacity-25", focusRing);
  return (
    <div className="rounded-2xl bg-[#F5F7FC] p-2.5 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <button type="button" disabled={month <= today} onClick={() => move(-1)} aria-label={ar ? "الشهر السابق" : "Previous month"} className={arrow}><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></button>
        <p aria-live="polite" className="text-[15px] font-black">{whatsOnDay(month, locale, { month: "long", year: "numeric" })}</p>
        <button type="button" onClick={() => move(1)} aria-label={ar ? "الشهر التالي" : "Next month"} className={arrow}><ChevronRight className="h-5 w-5 rtl:rotate-180" /></button>
      </div>
      <div className="grid grid-cols-7 justify-items-center">
        {/* 1 February 2026 was a Sunday. */}
        {Array.from({ length: 7 }, (_, index) => <span key={index} className="text-[11px] leading-5 text-slate-600 dark:text-slate-400">{whatsOnDay(`2026-02-0${index + 1}`, locale, { weekday: ar ? "narrow" : "short" })}</span>)}
        {Array.from({ length }, (_, index) => {
          const value = addDays(month, index);
          const on = value === day;
          return <button key={value} type="button" aria-pressed={on} disabled={value < today} aria-label={whatsOnDay(value, locale, { weekday: "long", day: "numeric", month: "long" })} onClick={() => onDay(value)} style={index ? undefined : { gridColumnStart: first.getUTCDay() + 1 }} className={cn("my-[3px] flex h-9 w-9 items-center justify-center rounded-full border text-sm font-bold disabled:opacity-30", on ? "border-blue-600 bg-blue-600 text-white" : value === today ? "border-blue-600" : "border-transparent hover:bg-blue-100 dark:hover:bg-slate-800", focusRing)}>{formatNumber(index + 1, locale)}</button>;
        })}
      </div>
    </div>
  );
}
