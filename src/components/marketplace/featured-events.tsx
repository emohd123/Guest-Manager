"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Calendar, ChevronLeft, ChevronRight, Heart, MapPin } from "lucide-react";
import { CoverVideo } from "@/components/shared/CoverVideo";
import { useFavorites } from "@/components/marketplace/use-favorites";
import { formatEventPrice, withPublicLocale, type LocaleCode } from "@/lib/marketplace";
import { parseDbTimestamp } from "@/lib/timezones";
import { useComputer } from "@/lib/use-computer";
import { cn } from "@/lib/utils";
import { bahrainToday, drawIsOpen, whatsOnCategoryLabel, whatsOnDates, type WhatsOnGuide, type WhatsOnItem } from "@/lib/whats-on";
import type { MarketplaceEvent } from "@/types/marketplace";

const LIMIT = 6;
const SECONDS_EACH = 9;
/** A video gets a little longer. */
const VIDEO_SECONDS = 15;
/** How far a picture may be stretched, in real screen pixels, before it looks soft. The app uses the same number. */
const MAX_STRETCH = 1.35;

/** A big card on the home page: an event sold on iTicket, or one from the What's on guide. */
export type FeaturedEvent = { id: string; imageUrl: string } & ({ kind: "event"; event: MarketplaceEvent } | { kind: "guide"; item: WhatsOnItem });

/** Guide events marked as featured come first (an open ticket draw before the others), then events sold on iTicket. Free places go to the guide, one from each category in turn. */
export function featuredEvents(events: MarketplaceEvent[], guide: WhatsOnGuide): FeaturedEvent[] {
  const today = bahrainToday();
  const picks: FeaturedEvent[] = guide.items.filter((item) => item.featured && item.to >= today && item.imageUrl).sort((a, b) => Number(drawIsOpen(b)) - Number(drawIsOpen(a))).slice(0, LIMIT).map((item) => ({ kind: "guide", id: item.id, imageUrl: item.imageUrl, item }));
  for (const event of events) if (event.coverImageUrl && picks.length < LIMIT) picks.push({ kind: "event", id: event.id, imageUrl: event.coverImageUrl, event });
  const groups = new Map<string, WhatsOnItem[]>();
  for (const item of guide.items) {
    if (item.featured || item.to < today || item.repeats || !item.officialImage || !item.imageUrl) continue;
    groups.set(item.category, [...(groups.get(item.category) ?? []), item]);
  }
  // In each category, events still to start go before the ones already running for weeks.
  const queues = [...groups.values()].map((items) => [...items].sort((a, b) => Number(a.from < today) - Number(b.from < today) || a.from.localeCompare(b.from)));
  for (let round = 0; picks.length < LIMIT && queues.some((queue) => queue[round]); round += 1) {
    for (const queue of queues) {
      const item = queue[round];
      if (item && picks.length < LIMIT) picks.push({ kind: "guide", id: item.id, imageUrl: item.imageUrl, item });
    }
  }
  return picks;
}

/** The big pictures at the very top of the home page, behind the site's bar. Swipe sideways, or wait for the next one. */
export function FeaturedEvents({ items, locale, onGuide }: { items: FeaturedEvent[]; locale: LocaleCode; onGuide: (item: WhatsOnItem) => void }) {
  const ar = locale === "ar";
  const rail = useRef<HTMLDivElement>(null);
  const held = useRef(false);
  const [index, setIndex] = useState(0);
  const { saved, toggle } = useFavorites();

  const show = useCallback((position: number) => {
    const element = rail.current;
    if (!element) return;
    const next = (position + items.length) % items.length;
    // In Arabic the row runs to the left, where scroll positions are negative.
    element.scrollTo({ left: next * element.clientWidth * (ar ? -1 : 1), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [ar, items.length]);

  useEffect(() => {
    if (items.length < 2 || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const current = items[index];
    const seconds = current?.kind === "event" && current.event.coverVideo ? VIDEO_SECONDS : SECONDS_EACH;
    const timer = window.setInterval(() => { if (!held.current && !document.hidden) show(index + 1); }, seconds * 1000);
    return () => window.clearInterval(timer);
  }, [index, items, show]);

  const hold = () => { held.current = true; };
  const release = () => { held.current = false; };
  const arrow = "absolute top-1/2 z-20 hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/25 bg-slate-900/45 text-white backdrop-blur transition hover:bg-slate-900/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:flex";

  return (
    <section
      data-featured-hero
      aria-roledescription="carousel"
      aria-label={ar ? "فعاليات مميزة" : "Featured events"}
      className="relative featured-height w-full bg-[#0B1120]"
      onTouchStart={hold} onTouchEnd={release} onTouchCancel={release}
      onMouseEnter={hold} onMouseLeave={release}
      onFocus={hold} onBlur={release}
    >
      <div
        ref={rail}
        className="scrollbar-hide flex h-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-x-contain"
        onScroll={(event) => setIndex(Math.min(items.length - 1, Math.round(Math.abs(event.currentTarget.scrollLeft) / Math.max(1, event.currentTarget.clientWidth))))}
      >
        {items.map((item, position) => (
          <Slide key={item.id} featured={item} locale={locale} first={position === 0} active={position === index} saved={saved.includes(item.id)} onSave={() => toggle(item.id)} onGuide={onGuide} />
        ))}
      </div>
      {items.length > 1 ? (
        <>
          <button type="button" aria-label={ar ? "السابق" : "Previous event"} onClick={() => show(index - 1)} className={cn(arrow, "start-4")}><ChevronLeft className="h-5 w-5 rtl:rotate-180" /></button>
          <button type="button" aria-label={ar ? "التالي" : "Next event"} onClick={() => show(index + 1)} className={cn(arrow, "end-4")}><ChevronRight className="h-5 w-5 rtl:rotate-180" /></button>
          <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-[18px] z-20 flex justify-center gap-1.5">
            {items.map((item, position) => <span key={item.id} className={cn("h-1.5 rounded-full transition-all duration-300", position === index ? "w-[22px] bg-white" : "w-1.5 bg-white/40")} />)}
          </div>
        </>
      ) : null}
    </section>
  );
}

function Slide({ featured, locale, first, active, saved, onSave, onGuide }: { featured: FeaturedEvent; locale: LocaleCode; first: boolean; active: boolean; saved: boolean; onSave: () => void; onGuide: (item: WhatsOnItem) => void }) {
  const ar = locale === "ar";
  const own = featured.kind === "event" ? featured.event : null;
  const item = featured.kind === "guide" ? featured.item : null;
  const card = useRef<HTMLElement>(null);
  const poster = useRef<HTMLImageElement>(null);
  const [fills, setFills] = useState(false);
  const [size, setSize] = useState<{ width: number; ratio: number }>();
  const [pictureIsWide, setPictureIsWide] = useState<boolean>();
  const computer = useComputer();
  // On a computer a wide video covers the whole card. An upright one can't, so it only stands in for an upright picture.
  const cover = computer ? own?.coverVideoWide : null;
  const video = computer && (cover || pictureIsWide !== false) ? null : own?.coverVideo;
  const videoWidth = video?.width, videoHeight = video?.height;
  // An upright picture fills a phone, but only when it is big enough to stay sharp there.
  // Every other picture shows whole, and on a computer never much larger than its real size.
  // With a cover video the video's size counts, and the picture under it is cut to the same shape.
  const measure = useCallback(() => {
    const picture = poster.current;
    if (picture?.naturalWidth) setPictureIsWide(picture.naturalWidth / picture.naturalHeight >= 1.2);
    const width = videoWidth ?? poster.current?.naturalWidth, height = videoHeight ?? poster.current?.naturalHeight;
    if (!width || !height || !card.current) return;
    const stretch = Math.max(card.current.clientWidth / width, card.current.clientHeight / height) * window.devicePixelRatio;
    setFills(width / height < 0.9 && stretch <= MAX_STRETCH);
    setSize({ width, ratio: width / height });
  }, [videoHeight, videoWidth]);
  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure]);

  const title = own ? (ar && own.titleAr) || own.title : item ? (ar && item.titleAr) || item.title : "";
  const date = own
    ? parseDbTimestamp(own.startsAt).toLocaleString(ar ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true })
    : item ? whatsOnDates(item, locale) : "";
  const venue = own ? own.venueName || own.locationText || (ar ? "البحرين" : "Bahrain") : item ? (ar && item.venueAr) || item.venue : "";
  const category = own ? whatsOnCategoryLabel({ category: own.categorySlug ?? "" }, locale) || own.category : item ? whatsOnCategoryLabel(item, locale) : "";

  const draw = item && drawIsOpen(item) ? item.draw : null;
  const button = "flex min-h-12 flex-1 sm:min-h-[50px] items-center justify-center rounded-full bg-white px-6 text-[15px] font-black text-slate-900 transition after:absolute after:inset-0 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white lg:max-w-xs";
  const shape = video ? { aspectRatio: `${video.width} / ${video.height}` } : undefined;
  const loading = first ? "eager" as const : "lazy" as const;

  return (
    <article ref={card} aria-roledescription="slide" className="relative isolate h-full w-full shrink-0 snap-start snap-always overflow-hidden text-white">
      {fills ? <img src={featured.imageUrl} alt="" className="absolute inset-0 h-full w-full object-cover lg:hidden" /> : null}
      {video && fills && computer === false ? <CoverVideo url={video.url} active={active} className="absolute inset-0 h-full w-full object-cover" /> : null}
      <div className={cn("absolute inset-0", fills && "hidden lg:block")}>
        <img src={featured.imageUrl} alt="" loading={loading} className="absolute inset-0 h-full w-full scale-125 object-cover blur-2xl" />
        <div className="absolute inset-x-0 bottom-[222px] top-[52px] flex justify-center [container-type:size] items-center lg:bottom-0 lg:end-0 lg:start-[33%] lg:top-[72px] lg:justify-end">
          <div className="featured-poster relative shrink-0" style={size ? { "--width": `${size.width * MAX_STRETCH}px`, "--ratio": size.ratio } as React.CSSProperties : undefined}>
            {/* Soft mirrored copies above and under the poster carry its colours on. */}
            <img src={featured.imageUrl} alt="" loading={loading} style={shape} className="absolute inset-x-0 bottom-[calc(100%-6px)] w-full -scale-y-100 object-cover blur-md" />
            <img src={featured.imageUrl} alt="" loading={loading} style={shape} className="absolute inset-x-0 top-[calc(100%-6px)] w-full -scale-y-100 object-cover blur-md" />
            <img ref={poster} onLoad={measure} src={featured.imageUrl} alt="" loading={loading} fetchPriority={first ? "high" : undefined} style={shape} className="relative block w-full object-cover" />
            {video && size && computer !== null && (computer || !fills) ? <CoverVideo url={video.url} active={active} className="absolute inset-0 h-full w-full object-cover" /> : null}
          </div>
        </div>
      </div>
      {cover ? <CoverVideo url={cover.url} active={active} className="absolute inset-0 h-full w-full object-cover" /> : null}
      <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(5,8,20,0.6)_0%,rgba(5,8,20,0)_20%,rgba(5,8,20,0)_48%,rgba(5,8,20,0.8)_74%,rgba(5,8,20,0.94)_100%)] lg:bg-[linear-gradient(180deg,rgba(5,8,20,0.55)_0%,rgba(5,8,20,0)_16%,rgba(5,8,20,0)_90%,rgba(5,8,20,0.55)_100%)]" />
      <div className="absolute inset-0 hidden bg-gradient-to-r from-[#050814]/90 from-10% via-[#050814]/45 via-35% to-transparent to-55% rtl:bg-gradient-to-l lg:block" />
      <div className="absolute inset-x-0 bottom-0 z-10 px-4 pb-10 sm:px-8 sm:pb-11 lg:bottom-auto lg:top-1/2 lg:max-w-[37%] lg:-translate-y-1/2 lg:pb-0 lg:pe-0 lg:ps-20">
        {category ? <span className="inline-block rounded-full bg-white/20 px-3 py-1 text-[11px] font-bold backdrop-blur-sm lg:text-sm">{category}</span> : null}
        {draw ? <span suppressHydrationWarning className="ms-2 inline-block rounded-full bg-amber-300 px-3 py-1 text-[11px] font-black text-slate-900 lg:text-sm">{ar ? "اربح تذكرتين" : `Win ${draw.tickets} tickets`}</span> : null}
        <h2 className="mt-1.5 line-clamp-3 text-[28px] sm:mt-2 sm:text-[31px] font-black leading-[1.16] tracking-tight rtl:leading-[1.45] lg:text-4xl xl:text-5xl">{title}</h2>
        <p className="mt-1.5 flex items-center gap-2 text-sm sm:mt-2 font-bold text-slate-200 lg:text-base"><Calendar className="h-4 w-4 shrink-0 text-cyan-200" /><span suppressHydrationWarning>{date}</span></p>
        <p className="mt-1 flex items-center gap-2 text-sm font-bold text-slate-200 sm:mt-1.5 lg:text-base"><MapPin className="h-4 w-4 shrink-0 text-cyan-200" /><span className="line-clamp-1">{venue}</span></p>
        <div className="mt-3 flex items-center gap-2.5 sm:mt-4 lg:mt-6">
          {own
            ? <Link href={withPublicLocale(own.publicUrl, locale)} className={button}>{ar ? "احجز تذكرتك" : "Get tickets"} · {formatEventPrice(own, locale)}</Link>
            : item ? <button type="button" onClick={() => onGuide(item)} className={button}><span suppressHydrationWarning>{draw ? (ar ? "سجّل في السحب" : "Register for the draw") : ar ? "عرض الفعالية" : "See event"}</span></button> : null}
          {own ? (
            <button type="button" aria-pressed={saved} aria-label={ar ? "حفظ الفعالية" : "Save event"} onClick={onSave} className="relative z-10 flex h-12 w-12 shrink-0 sm:h-[50px] sm:w-[50px] items-center justify-center rounded-full border border-white/25 bg-slate-900/45 transition hover:bg-slate-900/70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white">
              <Heart className={cn("h-5 w-5", saved && "fill-pink-400 text-pink-400")} />
            </button>
          ) : null}
        </div>
      </div>
    </article>
  );
}
