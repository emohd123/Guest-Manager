"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { CalendarDays, Clock, Download, MapPin, QrCode, Ticket, X } from "lucide-react";
import { formatMoney } from "@/lib/marketplace";
import { createTicketQrPayload, isTicketExpired } from "@/lib/ticket-qr";
import { usePublicCopy } from "@/lib/use-public-copy";

type AnyRecord = Record<string, any>;
type Translate = ReturnType<typeof usePublicCopy>;

type TicketState = "valid" | "used" | "expired" | "voided";

export type EventTicketGroup = {
  key: string;
  event: AnyRecord | null;
  startsAt: string | null;
  endsAt: string | null;
  isPast: boolean;
  tickets: AnyRecord[];
};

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
    const key = event?.id ?? `ticket-${ticket.id}`;
    let group = groups.get(key);
    if (!group) {
      const startsAt = event?.starts_at ?? null;
      const endsAt = event?.ends_at ?? null;
      group = {
        key,
        event,
        startsAt,
        endsAt,
        isPast: isTicketExpired(endsAt || startsAt, now),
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
  if (ticket.status === "voided") return "voided";
  if (ticket.checked_in || ticket.status === "used" || ticket.status === "checked_in") return "used";
  if (ticket.status === "expired" || isTicketExpired(expiresAt)) return "expired";
  return "valid";
}

function eventUrl(event: AnyRecord | null) {
  const company = firstRecord(event?.companies);
  return company?.slug && event?.slug ? `/e/${company.slug}/${event.slug}` : "/events";
}

function formatEventDate(value: string | null, locale: string, options: Intl.DateTimeFormatOptions) {
  if (!value) return "";
  const date = new Date(value);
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
  const { upcoming, past } = groupTicketsByEvent(tickets);

  return (
    <div className="space-y-12">
      <section aria-labelledby="upcoming-events-heading">
        <SectionHeading id="upcoming-events-heading" title={tr("Upcoming events")} count={upcoming.length} />
        {upcoming.length ? (
          <div className="mt-5 space-y-6">
            {upcoming.map((group) => <EventTicketCard key={group.key} group={group} />)}
          </div>
        ) : (
          <div className="mt-5 rounded-3xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center dark:border-slate-700 dark:bg-slate-900">
            <Ticket className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3 font-black text-slate-900 dark:text-white">{tr("No upcoming tickets")}</p>
            <Link href={tr.href("/events")} className="mt-4 inline-flex rounded-full bg-slate-950 px-5 py-2.5 text-sm font-black text-white hover:bg-slate-800 dark:bg-white dark:text-slate-950">
              {tr("Browse events")}
            </Link>
          </div>
        )}
      </section>

      {past.length ? (
        <section aria-labelledby="past-events-heading">
          <SectionHeading id="past-events-heading" title={tr("Past events")} count={past.length} />
          <div className="mt-5 space-y-6">
            {past.map((group) => <EventTicketCard key={group.key} group={group} />)}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function SectionHeading({ id, title, count }: { id: string; title: string; count: number }) {
  return (
    <div className="flex items-center gap-3">
      <h2 id={id} className="text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-2xl">{title}</h2>
      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">{count}</span>
    </div>
  );
}

export function EventTicketCard({ group }: { group: EventTicketGroup }) {
  const tr = usePublicCopy();
  const { event, tickets, isPast } = group;
  const publicPage = event?.settings?.publicPage ?? {};
  const image = event?.cover_image_url || publicPage.coverImage || publicPage.heroImage || "";
  const venue = [publicPage.venueName, publicPage.locationText]
    .filter((value: unknown, index: number, list: unknown[]) => typeof value === "string" && value.trim() && list.indexOf(value) === index)
    .join(" · ");
  const dateLabel = formatEventDate(group.startsAt, tr.locale, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const timeLabel = formatEventDate(group.startsAt, tr.locale, { hour: "numeric", minute: "2-digit" });
  const expiresAt = group.endsAt || group.startsAt;
  const activeCount = tickets.filter((ticket) => ticketState(ticket, expiresAt) === "valid").length;

  return (
    <article className={`overflow-hidden rounded-3xl border bg-white shadow-sm dark:bg-slate-900 ${isPast ? "border-slate-200 dark:border-slate-800" : "border-slate-200 shadow-slate-200/60 dark:border-slate-700 dark:shadow-none"}`}>
      <header className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:p-5">
        <div className={`relative aspect-[21/9] w-full shrink-0 overflow-hidden rounded-2xl bg-slate-900 sm:aspect-square sm:w-28 ${isPast ? "grayscale" : ""}`}>
          {image ? (
            <img src={image} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-cyan-500 to-blue-700 text-4xl font-black text-white">
              {(event?.title ?? "E").slice(0, 1).toUpperCase()}
            </div>
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className={`rounded-full px-2.5 py-1 text-[11px] font-black uppercase tracking-wider ${isPast ? "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"}`}>
              {isPast ? tr("Past") : tr("Upcoming")}
            </span>
            <span className="rounded-full bg-cyan-50 px-2.5 py-1 text-[11px] font-black text-cyan-800 dark:bg-cyan-500/15 dark:text-cyan-200">
              {ticketCount(tickets.length, tr)}
            </span>
          </div>
          <h3 className="mt-2 text-xl font-black leading-tight text-slate-950 dark:text-white sm:text-2xl">{event?.title ?? tr("Event")}</h3>
          <div className="mt-2 flex flex-col gap-1 text-sm text-slate-600 dark:text-slate-300 sm:flex-row sm:flex-wrap sm:gap-x-4">
            {dateLabel ? (
              <span className="inline-flex items-center gap-1.5"><CalendarDays className="h-4 w-4 shrink-0 text-cyan-600" />{dateLabel}</span>
            ) : null}
            {timeLabel ? (
              <span className="inline-flex items-center gap-1.5"><Clock className="h-4 w-4 shrink-0 text-cyan-600" /><span dir="ltr">{timeLabel}</span></span>
            ) : null}
            <span className="inline-flex min-w-0 items-center gap-1.5"><MapPin className="h-4 w-4 shrink-0 text-cyan-600" /><span className="truncate">{venue || tr("Bahrain")}</span></span>
          </div>
        </div>
        <Link
          href={tr.href(eventUrl(event))}
          className="inline-flex shrink-0 items-center justify-center rounded-full border border-slate-200 px-4 py-2 text-sm font-black text-slate-900 transition hover:bg-slate-50 dark:border-slate-700 dark:text-white dark:hover:bg-slate-800"
        >
          {tr("Open event")}
        </Link>
      </header>

      {!isPast && activeCount > 0 ? (
        <p className="mx-4 mb-1 flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs font-bold text-slate-600 dark:bg-slate-800 dark:text-slate-300 sm:mx-5">
          <QrCode className="h-4 w-4 shrink-0 text-cyan-600" />
          {tr("Show the QR code at the entrance. Tap a code to make it bigger.")}
        </p>
      ) : null}

      <ul className="divide-y divide-dashed divide-slate-200 border-t border-dashed border-slate-200 dark:divide-slate-700 dark:border-slate-700">
        {tickets.map((ticket, index) => (
          <TicketLine key={ticket.id} ticket={ticket} event={event} expiresAt={expiresAt} index={index} total={tickets.length} />
        ))}
      </ul>
    </article>
  );
}

const STATE_STYLES: Record<TicketState, string> = {
  valid: "bg-emerald-50 text-emerald-700 ring-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:ring-emerald-500/30",
  used: "bg-blue-50 text-blue-700 ring-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:ring-blue-500/30",
  expired: "bg-slate-100 text-slate-600 ring-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:ring-slate-700",
  voided: "bg-rose-50 text-rose-700 ring-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:ring-rose-500/30",
};

const STATE_LABELS: Record<TicketState, string> = {
  valid: "Valid",
  used: "Checked in",
  expired: "Expired",
  voided: "Cancelled",
};

function TicketLine({
  ticket,
  event,
  expiresAt,
  index,
  total,
}: {
  ticket: AnyRecord;
  event: AnyRecord | null;
  expiresAt: string | null;
  index: number;
  total: number;
}) {
  const tr = usePublicCopy();
  const [enlarged, setEnlarged] = useState(false);
  const metadata = ticket.metadata ?? {};
  const ticketType = firstRecord(ticket.ticket_types);
  const label = ticketLabel(ticket);
  const state = ticketState(ticket, expiresAt);
  const seat = seatText(ticket, tr);
  const isPaidEvent = event?.settings?.publicPage?.isPaidEvent !== false;
  const price = isPaidEvent ? Number(metadata.seat?.price ?? metadata.price ?? ticketType?.price ?? 0) : 0;
  const currency = metadata.currency ?? ticketType?.currency ?? "BHD";
  const qrValue = ticket.barcode ? createTicketQrPayload(ticket.barcode, expiresAt) : "";
  const scannable = state === "valid";

  return (
    <li className="flex gap-4 p-4 sm:items-center sm:p-5">
      <button
        type="button"
        onClick={() => scannable && setEnlarged(true)}
        disabled={!scannable}
        aria-label={tr("Show QR code")}
        className="shrink-0 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-500 disabled:cursor-default"
      >
        <TicketQr value={qrValue} disabled={!scannable} label={tr(STATE_LABELS[state])} size="sm" />
      </button>

      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-black ring-1 ring-inset ${STATE_STYLES[state]}`}>
            {tr(STATE_LABELS[state])}
          </span>
          {total > 1 ? (
            <span className="text-[11px] font-bold text-slate-400">
              {tr("Ticket")} <span dir="ltr">{index + 1}/{total}</span>
            </span>
          ) : null}
        </div>
        <p className="mt-1.5 truncate text-base font-black text-slate-950 dark:text-white">{tr(label)}</p>
        {seat || !/^general admission$/i.test(label) ? (
          <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">{seat ?? tr("General admission")}</p>
        ) : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
          <span dir="ltr" className="font-mono">#{ticket.barcode}</span>
          {isPaidEvent ? <span className="font-bold text-slate-700 dark:text-slate-200">{formatMoney(price, currency, tr.locale)}</span> : null}
        </div>
      </div>

      {state === "valid" ? (
        <a
          href={`/api/tickets/${ticket.id}/pdf`}
          className="inline-flex h-10 shrink-0 items-center gap-2 self-center rounded-full bg-slate-950 px-3 text-xs font-black text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-950 dark:hover:bg-slate-200 sm:px-4"
          aria-label={tr("Download PDF")}
        >
          <Download className="h-4 w-4" />
          <span className="hidden sm:inline">{tr("Download PDF")}</span>
        </a>
      ) : null}

      {enlarged ? <QrDialog value={qrValue} title={event?.title ?? tr("Event")} subtitle={[tr(label), seat].filter(Boolean).join(" · ")} barcode={ticket.barcode} onClose={() => setEnlarged(false)} /> : null}
    </li>
  );
}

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

function TicketQr({ value, disabled, label, size }: { value: string; disabled: boolean; label: string; size: "sm" | "lg" }) {
  const src = useQrDataUrl(value, size === "lg" ? 480 : 200);
  const box = size === "lg" ? "h-72 w-72 max-w-full" : "h-24 w-24 sm:h-28 sm:w-28";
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
