"use client";

import { useEffect, useState } from "react";
import { CalendarDays, Check, Clock, Gift, Loader2, Send, X } from "lucide-react";
import { usePublicCopy } from "@/lib/use-public-copy";

type AnyRecord = Record<string, any>;

export type IncomingTransfer = {
  id: string;
  from_name: string | null;
  from_email: string;
  expires_at: string;
  ticket_label: string;
  seat: { section?: string; row?: string; seat?: string } | null;
  event: { id: string; title: string; starts_at: string; cover_image_url: string | null; venue_name: string | null };
};

async function post(url: string, body: AnyRecord) {
  const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

function formatDate(value: string, locale: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-GB", {
    timeZone: "Asia/Bahrain", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
  }).format(date);
}

/** Ticket requests other people sent to this account, with Accept and Decline. */
export function IncomingTransfers({ transfers, onChanged }: { transfers: IncomingTransfer[]; onChanged: () => void }) {
  const tr = usePublicCopy();
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  if (!transfers.length) return null;

  const answer = async (id: string, action: "accept" | "decline") => {
    setBusy(`${id}:${action}`);
    setError("");
    try {
      await post(`/api/ticket-transfers/${id}`, { action });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  };

  return (
    <section aria-labelledby="incoming-transfers-heading" className="space-y-3">
      <h2 id="incoming-transfers-heading" className="flex items-center gap-2 text-xl font-black tracking-tight text-slate-950 dark:text-white sm:text-2xl">
        <Gift className="h-5 w-5 text-cyan-600" />
        {tr("Tickets sent to you")}
      </h2>
      {error ? <p className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{tr(error)}</p> : null}
      <div className="grid gap-4 lg:grid-cols-2">
        {transfers.map((transfer) => {
          const seat = transfer.seat ? [transfer.seat.section && `${tr("Section")} ${transfer.seat.section}`, transfer.seat.row && `${tr("Row")} ${transfer.seat.row}`, transfer.seat.seat && `${tr("Seat")} ${transfer.seat.seat}`].filter(Boolean).join(" · ") : "";
          return (
            <div key={transfer.id} className="overflow-hidden rounded-3xl border-2 border-cyan-500 bg-white shadow-sm dark:bg-slate-900">
              <div className="flex gap-4 p-4">
                {transfer.event.cover_image_url ? (
                  <img src={transfer.event.cover_image_url} alt="" className="h-20 w-20 shrink-0 rounded-2xl object-cover" />
                ) : (
                  <div className="flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-700 text-2xl font-black text-white">
                    {transfer.event.title.slice(0, 1).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <p className="text-sm text-slate-600 dark:text-slate-300">
                    <strong className="text-slate-950 dark:text-white">{transfer.from_name || transfer.from_email}</strong> {tr("sent you a ticket")}
                  </p>
                  <h3 className="mt-1 line-clamp-2 text-lg font-black leading-snug text-slate-950 dark:text-white">{transfer.event.title}</h3>
                  <p className="mt-1 flex items-center gap-1.5 text-sm text-slate-600 dark:text-slate-300">
                    <CalendarDays className="h-4 w-4 shrink-0 text-cyan-600" />
                    {formatDate(transfer.event.starts_at, tr.locale)}
                  </p>
                  <p className="mt-0.5 text-sm font-bold text-blue-700 dark:text-cyan-300">{[tr(transfer.ticket_label), seat].filter(Boolean).join(" · ")}</p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3 dark:border-slate-800">
                <p className="flex w-full items-center gap-1 text-xs text-slate-500 sm:me-auto sm:w-auto">
                  <Clock className="h-3.5 w-3.5" />
                  {tr("Expires")} {formatDate(transfer.expires_at, tr.locale)}
                </p>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void answer(transfer.id, "decline")}
                  className="inline-flex h-11 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border border-slate-300 px-4 text-sm sm:flex-none font-black text-slate-700 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200"
                >
                  {busy === `${transfer.id}:decline` ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                  {tr("Decline")}
                </button>
                <button
                  type="button"
                  disabled={Boolean(busy)}
                  onClick={() => void answer(transfer.id, "accept")}
                  className="inline-flex h-11 flex-[1.4] items-center justify-center gap-1.5 whitespace-nowrap rounded-full bg-cyan-600 px-5 text-sm sm:flex-none font-black text-white disabled:opacity-50"
                >
                  {busy === `${transfer.id}:accept` ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                  {tr("Accept ticket")}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** On the sender's ticket while the other person hasn't answered yet. */
export function PendingTransferBar({ transfer, onChanged }: { transfer: { id: string; to_email: string; expires_at: string }; onChanged: () => void }) {
  const tr = usePublicCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const cancel = async () => {
    setBusy(true);
    setError("");
    try {
      await post(`/api/ticket-transfers/${transfer.id}`, { action: "cancel" });
      onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="border-t border-amber-200 bg-amber-50 px-5 py-3 text-sm dark:border-amber-900 dark:bg-amber-950/40">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <p className="me-auto flex min-w-0 items-start gap-2 text-amber-900 dark:text-amber-200">
          <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
          {tr("Waiting for")} <strong dir="ltr" className="break-all">{transfer.to_email}</strong> {tr("to accept")}</span>
        </p>
        <button type="button" onClick={() => void cancel()} disabled={busy} className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-black text-amber-800 disabled:opacity-50">
          {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          {tr("Cancel transfer")}
        </button>
      </div>
      {error ? <p className="mt-2 text-xs font-bold text-red-700">{tr(error)}</p> : null}
    </div>
  );
}

/** Ask for the other person's email and send the ticket. */
export function TransferDialog({ ticketId, title, subtitle, onClose, onSent }: { ticketId: string; title: string; subtitle: string; onClose: () => void; onSent: () => void }) {
  const tr = usePublicCopy();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await post(`/api/tickets/${ticketId}/transfer`, { email });
      onSent();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div role="dialog" aria-modal="true" aria-label={tr("Transfer ticket")} className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-950/70 p-4 sm:items-center" onClick={() => !busy && onClose()}>
      <form onSubmit={submit} className="relative w-full max-w-md rounded-3xl bg-white p-6 text-slate-950 shadow-2xl" onClick={(event) => event.stopPropagation()}>
        <button type="button" onClick={onClose} disabled={busy} aria-label={tr("Close")} className="absolute end-3 top-3 rounded-full p-2 text-slate-500 hover:bg-slate-100">
          <X className="h-5 w-5" />
        </button>
        <p className="text-xl font-black">{tr("Transfer ticket")}</p>
        <p className="mt-1 pe-8 text-sm text-slate-600">{title}{subtitle ? ` · ${subtitle}` : ""}</p>
        <label className="mt-5 block text-sm font-bold text-slate-700" htmlFor={`transfer-${ticketId}`}>{tr("Their email address")}</label>
        <input
          id={`transfer-${ticketId}`}
          type="email"
          dir="ltr"
          required
          autoFocus
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          placeholder="name@example.com"
          className="mt-1.5 h-12 w-full rounded-2xl border border-slate-300 px-4 text-base outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200"
        />
        <ul className="mt-4 space-y-1.5 text-sm text-slate-600">
          <li>• {tr("They'll get an email and see the ticket in My Tickets. If they don't have an account, it will be waiting when they sign up with this email.")}</li>
          <li>• {tr("When they accept, they get a new QR code and your QR code stops working.")}</li>
          <li>• {tr("You can cancel until they accept. The request expires after 3 days.")}</li>
        </ul>
        {error ? <p className="mt-4 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{tr(error)}</p> : null}
        <button type="submit" disabled={busy || !email.trim()} className="mt-5 inline-flex h-12 w-full items-center justify-center gap-2 rounded-full bg-slate-950 text-sm font-black text-white disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4 rtl:-scale-x-100" />}
          {tr("Send ticket")}
        </button>
      </form>
    </div>
  );
}
