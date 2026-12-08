"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import QRCode from "qrcode";
import { CalendarDays, Download, QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatMoney } from "@/lib/marketplace";
import { createTicketQrPayload, isTicketExpired } from "@/lib/ticket-qr";
import { usePublicCopy } from "@/lib/use-public-copy";

export function TicketRow({ ticket }: { ticket: Record<string, any> }) {
  const tr = usePublicCopy();
  const event = ticket.events;
  const ticketType = ticket.ticket_types;
  const url = event?.companies?.slug && event?.slug ? `/e/${event.companies.slug}/${event.slug}` : "/events";
  const publicPage = event?.settings?.publicPage ?? {};
  const eventImage = event?.cover_image_url || publicPage.coverImage || publicPage.heroImage || "";
  const venueName = publicPage.venueName || publicPage.locationText || "Venue TBA";
  const location = publicPage.locationText || "Bahrain";
  const metadata = ticket.metadata ?? {};
  const ticketLabel = typeof metadata.ticketTypeName === "string" && metadata.ticketTypeName.trim()
    ? metadata.ticketTypeName.trim()
    : ticketType?.name ?? "General Admission";
  const isPaidEvent = event?.settings?.publicPage?.isPaidEvent !== false;
  const ticketPrice = isPaidEvent ? (metadata.seat?.price ?? metadata.price ?? ticketType?.price ?? 0) : 0;
  const ticketCurrency = metadata.currency ?? ticketType?.currency ?? "BHD";
  const checkedIn = ticket.checked_in || ticket.status === "checked_in";
  const used = checkedIn || ticket.status === "used";
  const expiresAt = event?.ends_at || event?.starts_at || null;
  const expired = isTicketExpired(expiresAt);
  return (
    <div className="overflow-hidden rounded-[1.5rem] border border-slate-200 bg-white shadow-sm">
      <div className="border-b border-slate-200 bg-slate-950 px-5 py-4 text-white">
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-4">
            {eventImage ? (
              <img
                src={eventImage}
                alt=""
                className="h-24 w-24 shrink-0 rounded-2xl object-cover ring-1 ring-white/15"
              />
            ) : (
              <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-3xl font-black text-cyan-200">
                {(event?.title ?? "E").slice(0, 1).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <p className={`text-xs font-black uppercase tracking-[0.24em] ${used || expired ? "text-amber-300" : "text-emerald-300"}`}>{used ? tr("Used ticket") : expired ? tr("Expired ticket") : tr("Available ticket")}</p>
              <h3 className="mt-2 truncate text-xl font-black">{event?.title ?? tr("Event")}</h3>
              <p className="mt-1 truncate text-sm text-slate-300">{venueName}</p>
              <p className="mt-1 truncate text-xs text-slate-400">{location}</p>
            </div>
          </div>
          {used || expired ? (
            <span className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white/15 px-3 py-2 text-xs font-black text-amber-200">
              {used ? tr("Used") : tr("Expired")}
            </span>
          ) : (
            <a
              href={`/api/tickets/${ticket.id}/pdf`}
              className="inline-flex shrink-0 items-center gap-2 rounded-full bg-white px-3 py-2 text-xs font-black text-slate-950 transition hover:bg-cyan-100"
            >
              <Download className="h-4 w-4" />
              <span className="hidden sm:inline">{tr("Download PDF")}</span>
            </a>
          )}
        </div>
      </div>
      <div className="grid gap-5 p-5 sm:grid-cols-[1fr_auto] sm:items-center">
        <div>
        <div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-blue-600">{ticketLabel}</p>
          {event?.starts_at ? (
            <p className="mt-2 flex items-center gap-2 text-sm text-slate-600">
              <CalendarDays className="h-4 w-4" />
              {format(new Date(event.starts_at), "EEE, MMM d - h:mm a")}
            </p>
          ) : null}
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm">
            <div><p className="text-slate-500">{tr("Ticket type")}</p><p className="font-black">{ticketLabel}</p></div>
            <div><p className="text-slate-500">{tr("Status")}</p><p className="font-black">{expired ? tr("Expired") : used ? tr("Used") : tr("Available")}</p></div>
            <div><p className="text-slate-500">{tr("Price")}</p><p className="font-black">{formatMoney(Number(ticketPrice), ticketCurrency)}</p></div>
            <div><p className="text-slate-500">{tr("Ticket number")}</p><p className="truncate font-mono text-xs font-black">{ticket.barcode}</p></div>
            {expiresAt ? <div><p className="text-slate-500">{tr("Valid until")}</p><p className="font-black">{format(new Date(expiresAt), "MMM d, yyyy - h:mm a")}</p></div> : null}
          </div>
        </div>
        </div>
        <TicketQr value={createTicketQrPayload(ticket.barcode, expiresAt)} disabled={used || expired} label={used ? tr("Used") : tr("Expired")} />
      </div>
      <div className="border-t border-slate-200 px-5 py-4">
      <Button asChild className="w-full rounded-full bg-slate-950 font-black text-white hover:bg-slate-800">
        <Link href={url}>{tr("Open event")}</Link>
      </Button>
      </div>
    </div>
  );
}

function TicketQr({ value, disabled = false, label = "Used" }: { value: string; disabled?: boolean; label?: string }) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    if (!value) return;
    QRCode.toDataURL(value, { width: 180, margin: 1, errorCorrectionLevel: "M" }).then(setSrc).catch(() => setSrc(""));
  }, [value]);

  return (
    <div className="relative h-36 w-36 overflow-hidden rounded-xl bg-white p-2">
      {src ? (
        <img
          src={src}
          alt={disabled ? `${label} ticket QR code` : "Ticket QR code"}
          className={disabled ? "h-full w-full blur-[6px] opacity-30" : "h-full w-full"}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-slate-100">
          <QrCode className="h-12 w-12 text-slate-700" />
        </div>
      )}
      {disabled ? (
        <div className="absolute inset-0 flex items-center justify-center bg-slate-950/45 text-center text-lg font-black text-white">
          {label}
        </div>
      ) : null}
    </div>
  );
}
