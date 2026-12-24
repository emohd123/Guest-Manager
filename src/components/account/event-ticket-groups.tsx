"use client";

import { parseDbTimestamp, ticketExpiry } from "@/lib/timezones";
import { Children, useEffect, useRef, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { CalendarDays, ChevronRight, Download, MapPin, QrCode, Send, Ticket, X } from "lucide-react";
import { PendingTransferBar, TransferDialog } from "@/components/account/ticket-transfer";
import { formatMoney } from "@/lib/marketplace";
import { Photo } from "@/components/shared/photo";
import { createTicketQrPayload, isTicketExpired } from "@/lib/ticket-qr";
import { usePublicCopy } from "@/lib/use-public-copy";

type AnyRecord = Record<string, any>;
type Translate = ReturnType<typeof usePublicCopy>;

type TicketState = "valid" | "used" | "expired" | "voided" | "transferred";

export type EventTicketGroup = {
  key: string;
  event: AnyRecord | null;
  startsAt: string | null;
  endsAt: string | null;
  isPast: boolean;
  /** Tickets this person sent to someone else (kept for their records, no QR). */
  transferred?: boolean;
  tickets: AnyRecord[];
};

/** A ticket this person transferred to someone else. */
export function isTransferredOut(ticket: AnyRecord) {
  return ticket.status === "voided" && Boolean(ticket.metadata?.transferredTo);
}

const APP_FLAG_KEY = "iticket-in-app";

/**
 * True inside the iTicket Android app. The app's WebView tags its user agent
 * with "iTicketApp/<version>" and exposes window.ReactNativeWebView; older
 * builds only open the site with ?mobile_app=1 in a plain Android WebView.
 * The sliders are app-only; the website keeps the list and stacked cards.
 */
export function useIsInApp() {
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    const ua = window.navigator.userAgent;
    const params = new URLSearchParams(window.location.search);
    let flagged = false;
    try {
      if (params.get("mobile_app") === "1") window.sessionStorage.setItem(APP_FLAG_KEY, "1");
      flagged = window.sessionStorage.getItem(APP_FLAG_KEY) === "1";
    } catch {
      // Storage can be blocked; fall back to the user agent checks.
    }
    const bridge = Boolean((window as unknown as { ReactNativeWebView?: unknown }).ReactNativeWebView);
    setInApp(flagged || bridge || /iTicketApp\//.test(ua) || /; wv\)/.test(ua));
  }, []);
  return inApp;
}

const EVENT_TIME_ZONE = "Asia/Bahrain";

function firstRecord(value: unknown): AnyRecord | null {
  if (Array.isArray(value)) return (value[0] as AnyRecord) ?? null;
  return value && typeof value === "object" ? (value as AnyRecord) : null;
}

/**
 * Groups the buyer's tickets by event. Upcoming events come first (soonest
 * first), then past events (most recent first).
 */
export function groupTicketsByEvent(tickets: AnyRecord[], now = Date.now()) {
  const groups = new Map<string, EventTicketGroup>();
  for (const ticket of tickets) {
    const event = firstRecord(ticket.events);
    // Transferred tickets go in their own group under Past events, so the
    // event's live tickets stay separate from ones that no longer work.
    const transferred = isTransferredOut(ticket);
    const key = `${event?.id ?? `ticket-${ticket.id}`}${transferred ? "~transferred" : ""}`;
    let group = groups.get(key);
    if (!group) {
      const startsAt = event?.starts_at ?? null;
      const endsAt = event?.ends_at ?? null;
      group = {
        key,
        event,
        startsAt,
        endsAt,
        isPast: transferred || isTicketExpired(ticketExpiry(startsAt, endsAt), now),
        transferred,
        tickets: [],
      };
      groups.set(key, group);
    }
    group.tickets.push(ticket);
  }

  const time = (value: string | null) => (value ? Date.parse(value) || 0 : 0);
  const all = Array.from(groups.values());
  for (const group of all) {
    group.tickets.sort((a, b) => ticketSortKey(a).localeCompare(ticketSortKey(b), undefined, { numeric: true }));
  }
  const upcoming = all
    .filter((group) => !group.isPast)
    // Events without a date go last among upcoming.
    .sort((a, b) => (time(a.startsAt) || Number.MAX_SAFE_INTEGER) - (time(b.startsAt) || Number.MAX_SAFE_INTEGER));
  const past = all.filter((group) => group.isPast).sort((a, b) => time(b.startsAt) - time(a.startsAt));
  return { upcoming, past };
}

function ticketSortKey(ticket: AnyRecord) {
  const metadata = ticket.metadata ?? {};
  const seat = metadata.seat ?? {};
  return [ticketLabel(ticket), seat.section ?? "", seat.row ?? "", seat.seat ?? "", ticket.created_at ?? ""].join("|");
}

function ticketLabel(ticket: AnyRecord) {
  const metadata = ticket.metadata ?? {};
  const ticketType = firstRecord(ticket.ticket_types);
  if (typeof metadata.ticketTypeName === "string" && metadata.ticketTypeName.trim()) return metadata.ticketTypeName.trim();
  return ticketType?.name ?? "General Admission";
}

function ticketState(ticket: AnyRecord, expiresAt: string | null): TicketState {
  if (isTransferredOut(ticket)) return "transferred";
  if (ticket.status === "voided") return "voided";
  if (ticket.checked_in || ticket.status === "used" || ticket.status === "checked_in") return "used";
  if (ticket.status === "expired" || isTicketExpired(expiresAt)) return "expired";
  return "valid";
}

function eventUrl(event: AnyRecord | null) {
  const company = firstRecord(event?.companies);
  return company?.slug && event?.slug ? `/e/${company.slug}/${event.slug}` : "/";
}

function formatEventDate(value: string | null, locale: string, options: Intl.DateTimeFormatOptions) {
  if (!value) return "";
  const date = parseDbTimestamp(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-GB", { timeZone: EVENT_TIME_ZONE, ...options }).format(date);
}

function seatText(ticket: AnyRecord, tr: Translate) {
  const seat = ticket.metadata?.seat;
  if (!seat || typeof seat !== "object") return null;
  const parts = [
    seat.section ? `${tr("Section")} ${seat.section}` : null,
    seat.row ? `${tr("Row")} ${seat.row}` : null,
    seat.seat ? `${tr("Seat")} ${seat.seat}` : null,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

function ticketCount(count: number, tr: Translate) {
  return `${count} ${count === 1 ? tr("ticket") : tr("tickets")}`;
}

export function EventTicketGroups({ tickets }: { tickets: AnyRecord[] }) {
  const tr = usePublicCopy();
  const inApp = useIsInApp();
  const { upcoming, past } = groupTicketsByEvent(tickets);

  return (
    <div className="space-y-10">
      <section aria-labelledby="upcoming-events-heading">
        <SectionHeading id="upcoming-events-heading" title={tr("Upcoming events")} count={upcoming.length} />
        {upcoming.length ? (
          inApp ? (
            <Slider label={tr("Upcoming events")} itemClassName="w-[78%] max-w-[20rem]">
              {upcoming.map((group) => <EventSlideCard key={group.key} group={group} />)}
            </Slider>
          ) : (
            <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {upcoming.map((group) => <EventSummaryCard key={group.key} group={group} />)}
            </div>
          )
        ) : (
          <div className="mt-4 rounded-3xl border border-dashed border-slate-300 bg-white p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <Ticket className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 font-black text-slate-900 dark:text-white">{tr("No upcoming tickets")}</p>
            <Link href={tr.href("/")} className="mt-4 inline-flex rounded-full bg-slate-950 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950">
              {tr("Browse events")}
            </Link>
          </div>
        )}
      </section>

      {past.length ? (
        <section aria-labelledby="past-events-heading">
          <SectionHeading id="past-events-heading" title={tr("Past events")} count={past.length} />
          {inApp ? (
            <Slider label={tr("Past events")} itemClassName="w-[78%] max-w-[20rem]">
              {past.map((group) => <EventSlideCard key={group.key} group={group} />)}
            </Slider>
          ) : (
            <div className="mt-4 grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {past.map((group) => <EventSummaryCard key={group.key} group={group} />)}
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}

/** Horizontal, swipeable row with snap points, dots and an optional "1 / 3" counter. */
function Slider({ children, label, itemClassName, showCounter = false }: { children: React.ReactNode; label: string; itemClassName: string; showCounter?: boolean }) {
  const items = Children.toArray(children);
  const railRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);

  const onScroll = () => {
    const rail = railRef.current;
    const first = rail?.firstElementChild as HTMLElement | null;
    if (!rail || !first) return;
    const step = first.offsetWidth + 16;
    setActive(Math.min(items.length - 1, Math.max(0, Math.round(Math.abs(rail.scrollLeft) / step))));
  };

  const goTo = (index: number) => {
    const child = railRef.current?.children[index] as HTMLElement | undefined;
    child?.scrollIntoView({ behavior: "smooth", inline: "start", block: "nearest" });
  };

  return (
    <div className="mt-4">
      {showCounter && items.length > 1 ? (
        <p className="mb-2 text-end text-sm font-bold text-slate-500 dark:text-slate-400"><span dir="ltr">{active + 1} / {items.length}</span></p>
      ) : null}
      <div
        ref={railRef}
        onScroll={onScroll}
        aria-label={label}
        className="-mx-4 flex snap-x snap-mandatory items-start gap-4 overflow-x-auto scroll-px-4 px-4 pb-3 [scrollbar-width:none] sm:-mx-6 sm:scroll-px-6 sm:px-6 [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, index) => (
          <div key={index} className={`shrink-0 snap-start ${itemClassName}`}>{item}</div>
        ))}
      </div>
      {items.length > 1 ? (
        <div className="mt-2 flex justify-center gap-2">
          {items.map((_, index) => (
            <button
              key={index}
              type="button"
              aria-label={`${index + 1} / ${items.length}`}
              aria-current={index === active}
              onClick={() => goTo(index)}
              className={`h-2 rounded-full transition-all ${index === active ? "w-6 bg-slate-950 dark:bg-white" : "w-2 bg-slate-300 dark:bg-slate-700"}`}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Big image card for the My Tickets slider. Tapping it opens that event's tickets. */
function EventSlideCard({ group }: { group: EventTicketGroup }) {
  const tr = usePublicCopy();
  const { event, tickets, isPast } = group;
  const title = event?.title ?? tr("Event");
  const info = eventDetails(group, tr.locale);

  return (
    <Link href={tr.href(eventTicketsHref(group))} className="group block">
      <div className="relative overflow-hidden rounded-3xl shadow-md shadow-slate-300/50 dark:shadow-none">
        <EventImage image={info.image} title={title} isPast={isPast} className="aspect-square w-full transition duration-300 group-hover:scale-[1.02]" />
        <span className={`absolute start-3 top-3 inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-sm font-black italic text-white shadow ${isPast ? "bg-slate-700" : "bg-gradient-to-r from-cyan-500 to-blue-600"}`}>
          <Ticket className="h-4 w-4 not-italic" />
          {ticketCount(tickets.length, tr)}
        </span>
        {info.day ? (
          <span className="absolute end-3 top-3 flex h-14 w-14 flex-col items-center justify-center rounded-2xl bg-white/95 text-slate-950 shadow">
            <span className="text-xl font-black leading-none">{info.day}</span>
            <span className="mt-0.5 text-[11px] font-black uppercase text-cyan-700">{info.month}</span>
          </span>
        ) : null}
      </div>
      <h3 className="mt-3 line-clamp-2 text-xl font-black leading-snug text-slate-950 dark:text-white">{title}</h3>
      <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
        {info.shortDate}
        {info.timeLabel ? <span dir="ltr"> · {info.timeLabel}</span> : null}
      </p>
      <p className="mt-0.5 truncate text-sm text-slate-500 dark:text-slate-400">{info.venue || tr("Bahrain")}</p>
      <p className={`mt-2 inline-flex items-center gap-1 text-sm font-black ${isPast ? "text-slate-500" : "text-cyan-700 dark:text-cyan-300"}`}>
        {tr("View tickets")}
        <ChevronRight className="h-4 w-4 rtl:rotate-180" />
      </p>
    </Link>
  );
}

function SectionHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <div className="flex items-center gap-3">
      <h2 id={id} className="text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-2xl">{title}</h2>
      <span className="rounded-full bg-slate-200/70 px-2.5 py-0.5 text-xs font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">{count}</span>
    </div>
  );
}

function eventDetails(group: EventTicketGroup, locale: string) {
  const event = group.event;
  const publicPage = event?.settings?.publicPage ?? {};
  return {
    image: event?.cover_image_url || publicPage.coverImage || publicPage.heroImage || "",
    venue: [publicPage.venueName, publicPage.locationText]
      .filter((value: unknown, index: number, list: unknown[]) => typeof value === "string" && value.trim() && list.indexOf(value) === index)
      .join(" · "),
    day: formatEventDate(group.startsAt, locale, { day: "numeric" }),
    month: formatEventDate(group.startsAt, locale, { month: "short" }),
    dateLabel: formatEventDate(group.startsAt, locale, { weekday: "long", day: "numeric", month: "long", year: "numeric" }),
    shortDate: formatEventDate(group.startsAt, locale, { weekday: "short", day: "numeric", month: "short" }),
    timeLabel: formatEventDate(group.startsAt, locale, { hour: "numeric", minute: "2-digit" }),
  };
}

export function eventTicketsHref(group: EventTicketGroup) {
  return `/account/tickets/${encodeURIComponent(group.key)}`;
}

function EventImage({ image, title, isPast, className }: { image: string; title: string; isPast: boolean; className: string }) {
  return (
    <div className={`relative overflow-hidden bg-slate-900 ${isPast ? "grayscale" : ""} ${className}`}>
      {image ? (
        <Photo src={image} sizes="(max-width: 640px) 70vw, 420px" className="h-full w-full object-cover" />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-cyan-500 to-blue-700 text-5xl font-black text-white">
          {(title || "E").slice(0, 1).toUpperCase()}
        </div>
      )}
    </div>
  );
}

/** One event in the My Tickets list. Tapping it opens that event's tickets. */
export function EventSummaryCard({ group }: { group: EventTicketGroup }) {
  const tr = usePublicCopy();
  const { event, tickets, isPast } = group;
  const title = event?.title ?? tr("Event");
  const info = eventDetails(group, tr.locale);

  return (
    <Link
      href={tr.href(eventTicketsHref(group))}
      className={`group block overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md active:scale-[0.99] dark:border-slate-800 dark:bg-slate-900 ${isPast ? "opacity-80" : ""}`}
    >
      <div className="relative">
        <EventImage image={info.image} title={title} isPast={isPast} className="aspect-[16/9] w-full" />
        {info.day ? (
          <div className="absolute start-3 top-3 flex h-14 w-14 flex-col items-center justify-center rounded-2xl bg-white/95 text-slate-950 shadow-sm">
            <span className="text-xl font-black leading-none">{info.day}</span>
            <span className="mt-0.5 text-[11px] font-black uppercase text-cyan-700">{info.month}</span>
          </div>
        ) : null}
        <span className="absolute end-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-slate-950/80 px-3 py-1.5 text-xs font-black text-white backdrop-blur">
          <Ticket className="h-3.5 w-3.5" />
          {ticketCount(tickets.length, tr)}
        </span>
        {isPast ? (
          <span className="absolute bottom-3 start-3 rounded-full bg-white/90 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider text-slate-700">{group.transferred ? tr("Transferred") : tr("Past")}</span>
        ) : null}
      </div>
      <div className="p-4">
        <h3 className="line-clamp-2 text-lg font-black leading-snug text-slate-950 dark:text-white">{title}</h3>
        <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
          <CalendarDays className="h-4 w-4 shrink-0 text-cyan-600" />
          <span>{info.shortDate}</span>
          {info.timeLabel ? <span dir="ltr" className="text-slate-400">· {info.timeLabel}</span> : null}
        </p>
        <p className="mt-1 flex min-w-0 items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
          <MapPin className="h-4 w-4 shrink-0 text-cyan-600" />
          <span className="truncate">{info.venue || tr("Bahrain")}</span>
        </p>
        <div className={`mt-4 flex items-center justify-between rounded-2xl px-4 py-3 text-sm font-black ${isPast ? "bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200" : "bg-slate-950 text-white dark:bg-white dark:text-slate-950"}`}>
          <span>{tr("View tickets")}</span>
          <ChevronRight className="h-5 w-5 transition group-hover:translate-x-0.5 rtl:rotate-180 rtl:group-hover:-translate-x-0.5" />
        </div>
      </div>
    </Link>
  );
}

/** Everything for one event: a short heading, then each ticket as a full ticket card. */
export function EventTicketsDetail({ group, onChanged }: { group: EventTicketGroup; onChanged?: () => void }) {
  const tr = usePublicCopy();
  const inApp = useIsInApp();
  const { event, tickets } = group;
  const title = event?.title ?? tr("Event");
  const expiresAt = ticketExpiry(group.startsAt, group.endsAt);
  const info = eventDetails(group, tr.locale);

  return (
    <div>
      <div className="flex items-center gap-5">
        {!inApp ? <EventImage image={info.image} title={title} isPast={group.isPast} className="hidden h-28 w-28 shrink-0 rounded-3xl sm:block lg:h-32 lg:w-32" /> : null}
        <div className="min-w-0 flex-1">
          <p className="text-xs font-black uppercase tracking-[.24em] text-cyan-600">{tr("My tickets")}</p>
          <h1 className="mt-1 text-3xl font-black leading-tight tracking-tight text-slate-950 dark:text-white lg:text-4xl">{title}</h1>
          <p className="mt-1 text-sm font-bold text-slate-500 dark:text-slate-400">{ticketCount(tickets.length, tr)}</p>
          {!inApp ? (
            <div className="mt-2 hidden flex-wrap gap-x-5 gap-y-1 text-sm text-slate-600 dark:text-slate-300 sm:flex">
              {info.dateLabel ? <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 text-cyan-600" />{info.dateLabel}{info.timeLabel ? <span dir="ltr"> · {info.timeLabel}</span> : null}</span> : null}
              <span className="inline-flex items-center gap-1.5"><MapPin className="h-4 w-4 text-cyan-600" />{info.venue || tr("Bahrain")}</span>
            </div>
          ) : null}
        </div>
        {!inApp ? (
          <Link href={tr.href(eventUrl(event))} className="hidden shrink-0 rounded-full border border-slate-200 bg-white px-5 py-2.5 text-sm font-black text-slate-900 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-white lg:inline-flex">
            {tr("Open event page")}
          </Link>
        ) : null}
      </div>
      {inApp && tickets.length > 1 ? (
        <Slider label={tr("Tickets")} itemClassName="w-[88%] max-w-md" showCounter>
          {tickets.map((ticket) => (
            <ClassicTicketCard key={ticket.id} ticket={ticket} event={event} expiresAt={expiresAt} onChanged={onChanged} />
          ))}
        </Slider>
      ) : (
        <div className={`mt-6 grid gap-5 ${tickets.length > 1 ? "lg:grid-cols-2" : "max-w-2xl"}`}>
          {tickets.map((ticket) => (
            <ClassicTicketCard key={ticket.id} ticket={ticket} event={event} expiresAt={expiresAt} onChanged={onChanged} />
          ))}
        </div>
      )}
    </div>
  );
}

function formatTicketDate(value: string | null, locale: string, withWeekday: boolean) {
  return formatEventDate(value, locale, withWeekday
    ? { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }
    : { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** The original iTicket ticket card: dark header with the event, white body with details and QR. */
function ClassicTicketCard({ ticket, event, expiresAt, onChanged }: { ticket: AnyRecord; event: AnyRecord | null; expiresAt: string | null; onChanged?: () => void }) {
  const tr = usePublicCopy();
  const [enlarged, setEnlarged] = useState(false);
  const [transferring, setTransferring] = useState(false);
  const refresh = onChanged ?? (() => window.location.reload());
  const metadata = ticket.metadata ?? {};
  const ticketType = firstRecord(ticket.ticket_types);
  const publicPage = event?.settings?.publicPage ?? {};
  const eventImage = event?.cover_image_url || publicPage.coverImage || publicPage.heroImage || "";
  const venueName = publicPage.venueName || publicPage.locationText || tr("Venue TBA");
  const location = publicPage.locationText || tr("Bahrain");
  const label = ticketLabel(ticket);
  const state = ticketState(ticket, expiresAt);
  const seat = seatText(ticket, tr);
  const price = Number(metadata.seat?.price ?? metadata.price ?? ticketType?.price ?? 0);
  const currency = metadata.currency ?? ticketType?.currency ?? "BHD";
  const qrValue = ticket.barcode ? createTicketQrPayload(ticket.barcode, expiresAt) : "";
  const scannable = state === "valid";
  const statusLabel = state === "valid" ? tr("Available") : tr(STATE_LABELS[state]);
  const headline = state === "valid" ? tr("Available ticket") : state === "used" ? tr("Used ticket") : state === "expired" ? tr("Expired ticket") : state === "transferred" ? tr("Transferred ticket") : tr("Cancelled");
  const transferredTo = state === "transferred" ? metadata.transferredTo ?? {} : null;
  const pendingTransfer = state === "valid" ? ticket.pending_transfer ?? null : null;
  const canTransfer = state === "valid" && !pendingTransfer && event?.transfers_enabled !== false;
  const startsLabel = formatTicketDate(event?.starts_at ?? null, tr.locale, true);
  const validUntil = formatTicketDate(expiresAt, tr.locale, false);

  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
      <div className="bg-slate-950 px-5 py-4 text-white">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            {eventImage ? (
              <Photo src={eventImage} sizes="96px" className="h-24 w-24 shrink-0 rounded-2xl object-cover ring-1 ring-white/15" />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-3xl font-black text-cyan-200">
                {(event?.title ?? "E").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className={`text-xs font-black uppercase tracking-[0.24em] ${scannable ? "text-emerald-300" : "text-amber-300"}`}>{headline}</p>
              <h3 className="mt-2 truncate text-xl font-black">{event?.title ?? tr("Event")}</h3>
              <p className="mt-1 truncate text-sm text-slate-300">{venueName}</p>
              <p className="mt-1 truncate text-xs text-slate-400">{location}</p>
            </div>
          </div>
          {scannable ? (
            <a
              href={`/api/tickets/${ticket.id}/pdf`}
              aria-label={tr("Download PDF")}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-black text-slate-950 transition hover:bg-cyan-100"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">{tr("Download PDF")}</span>
            </a>
          ) : state === "transferred" ? null : (
            <span className="inline-flex shrink-0 items-center rounded-full bg-white/15 px-3 py-2 text-xs font-black text-amber-200">{statusLabel}</span>
          )}
        </div>
      </div>

      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-blue-600">{tr(label)}</p>
          {startsLabel ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <CalendarDays className="h-4 w-4 shrink-0" />
              {startsLabel}
            </p>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-slate-500 dark:text-slate-400">{tr("Ticket type")}</p><p className="font-black">{tr(label)}</p></div>
            <div><p className="text-slate-500 dark:text-slate-400">{tr("Status")}</p><p className="font-black">{statusLabel}</p></div>
            <div><p className="text-slate-500 dark:text-slate-400">{tr("Price")}</p><p className="font-black">{price > 0 ? formatMoney(price, currency, tr.locale) : tr("Free")}</p></div>
            <div><p className="text-slate-500 dark:text-slate-400">{tr("Ticket number")}</p><p dir="ltr" className="truncate font-mono text-xs font-black rtl:text-end">{ticket.barcode}</p></div>
            {seat ? <div className="col-span-2"><p className="text-slate-500 dark:text-slate-400">{tr("Seat")}</p><p className="font-black">{seat}</p></div> : null}
            {transferredTo ? (
              <div className="col-span-2"><p className="text-slate-500 dark:text-slate-400">{tr("Transferred to")}</p><p className="break-all font-black">{[transferredTo.name, transferredTo.email ? `(${transferredTo.email})` : ""].filter(Boolean).join(" ")}</p></div>
            ) : null}
            {validUntil && state !== "transferred" ? <div className="col-span-2"><p className="text-slate-500 dark:text-slate-400">{tr("Valid until")}</p><p className="font-black">{validUntil}</p></div> : null}
          </div>
        </div>
        <button
          type="button"
          onClick={() => scannable && setEnlarged(true)}
          disabled={!scannable}
          aria-label={tr("Show QR code")}
          className="justify-self-center rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:cursor-default"
        >
          <TicketQr value={qrValue} disabled={!scannable} label={statusLabel} size="md" />
        </button>
      </div>

      {pendingTransfer ? <PendingTransferBar transfer={pendingTransfer} onChanged={refresh} /> : null}

      <div className="flex gap-3 border-t border-slate-200 px-5 py-4 dark:border-slate-800">
        {canTransfer ? (
          <button
            type="button"
            onClick={() => setTransferring(true)}
            className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full border border-slate-300 text-sm font-black text-slate-900 transition hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
          >
            <Send className="h-4 w-4 rtl:-scale-x-100" />
            {tr("Transfer ticket")}
          </button>
        ) : null}
        <Link href={tr.href(eventUrl(event))} className="flex h-11 flex-1 items-center justify-center rounded-full bg-slate-950 text-sm font-black text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950">
          {tr("Open event")}
        </Link>
      </div>

      {transferring ? (
        <TransferDialog
          ticketId={ticket.id}
          title={event?.title ?? tr("Event")}
          subtitle={[tr(label), seat].filter(Boolean).join(" · ")}
          onClose={() => setTransferring(false)}
          onSent={() => { setTransferring(false); refresh(); }}
        />
      ) : null}

      {enlarged ? <QrDialog value={qrValue} title={event?.title ?? tr("Event")} subtitle={[tr(label), seat].filter(Boolean).join(" · ")} barcode={ticket.barcode} onClose={() => setEnlarged(false)} /> : null}
    </div>
  );
}

const STATE_LABELS: Record<TicketState, string> = {
  valid: "Valid",
  used: "Checked in",
  expired: "Expired",
  voided: "Cancelled",
  transferred: "Transferred",
};

function useQrDataUrl(value: string, width: number) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!value) return;
    let active = true;
    QRCode.toDataURL(value, { width, margin: 1, errorCorrectionLevel: "M" })
      .then((url: string) => { if (active) setSrc(url); })
      .catch(() => { if (active) setSrc(""); });
    return () => { active = false; };
  }, [value, width]);
  return src;
}

function TicketQr({ value, disabled, label, size }: { value: string; disabled: boolean; label: string; size: "sm" | "md" | "lg" }) {
  const src = useQrDataUrl(value, size === "sm" ? 200 : 480);
  const box = size === "lg" ? "h-72 w-72 max-w-full" : size === "md" ? "h-48 w-48" : "h-24 w-24 sm:h-28 sm:w-28";
  return (
    <div className={`relative overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-700 ${box}`}>
      {src ? (
        <img src={src} alt={disabled ? `${label} QR` : "Ticket QR code"} className={`h-full w-full ${disabled ? "opacity-25 blur-[3px]" : ""}`} />
      ) : (
        <div className="flex h-full w-full items-center justify-center rounded-xl bg-slate-100">
          <QrCode className="h-8 w-8 text-slate-400" />
        </div>
      )}
      {disabled ? (
        <div className="absolute inset-0 flex items-center justify-center p-1 text-center text-[11px] font-black text-slate-700">{label}</div>
      ) : null}
    </div>
  );
}

function QrDialog({ value, title, subtitle, barcode, onClose }: { value: string; title: string; subtitle: string; barcode: string; onClose: () => void }) {
  const tr = usePublicCopy();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-4" onClick={onClose}>
      <div className="relative w-full max-w-sm rounded-3xl bg-white p-6 text-center text-slate-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={onClose} aria-label={tr("Close")} className="absolute end-3 top-3 rounded-full p-2 text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" />
        </button>
        <p className="pe-8 text-lg font-black leading-tight">{title}</p>
        {subtitle ? <p className="mt-1 text-sm text-slate-600">{subtitle}</p> : null}
        <div className="mt-5 flex justify-center">
          <TicketQr value={value} disabled={false} label="" size="lg" />
        </div>
        <p dir="ltr" className="mt-4 font-mono text-sm font-bold text-slate-700">#{barcode}</p>
      </div>
    </div>
  );
}
