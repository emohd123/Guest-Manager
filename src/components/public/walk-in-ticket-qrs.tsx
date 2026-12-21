"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";

export type WalkInTicket = { ticketTypeName: string; qrValue: string };

export const WALK_IN_KEY_STORAGE = "iticket-walkin-key";

/** A random key kept on this phone so the payment result page can show the tickets. */
export function newWalkInKey() {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  const key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  try {
    localStorage.setItem(WALK_IN_KEY_STORAGE, key);
  } catch {
    // Private mode: the tickets still arrive by email.
  }
  return key;
}

export function readStoredWalkInKey() {
  try {
    return localStorage.getItem(WALK_IN_KEY_STORAGE);
  } catch {
    return null;
  }
}

const labels = {
  en: { title: "Your entry QR", show: "Show this at the door. A copy is also in your email.", ticket: "Ticket", of: "of" },
  ar: { title: "رمز الدخول", show: "اعرض هذا الرمز عند الباب. نسخة منه أيضاً في بريدك.", ticket: "تذكرة", of: "من" },
};

/** Entry QR codes shown on screen right after a walk-in purchase. */
export function WalkInTicketQrs({ tickets, locale = "en" }: { tickets: WalkInTicket[]; locale?: "en" | "ar" }) {
  const [images, setImages] = useState<string[]>([]);
  const t = labels[locale];

  useEffect(() => {
    let active = true;
    Promise.all(tickets.map((ticket) => QRCode.toDataURL(ticket.qrValue, { width: 480, margin: 2, errorCorrectionLevel: "M" })))
      .then((urls) => active && setImages(urls))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [tickets]);

  if (!tickets.length) return null;
  return (
    <div className="mt-5 space-y-4">
      <p className="text-sm font-black text-zinc-950">{t.title}</p>
      <p className="-mt-3 text-xs text-zinc-500">{t.show}</p>
      {tickets.map((ticket, index) => (
        <div key={ticket.qrValue} className="rounded-2xl border border-zinc-200 bg-white p-4 text-center">
          <p className="text-xs font-black uppercase tracking-wider text-cyan-700">
            {t.ticket} {index + 1} {t.of} {tickets.length}
          </p>
          <p className="mt-0.5 font-black text-zinc-950">{ticket.ticketTypeName}</p>
          {images[index] ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={images[index]} alt={`QR ${index + 1}`} className="mx-auto mt-2 h-60 w-60" />
          ) : (
            <div className="mx-auto mt-2 h-60 w-60 animate-pulse rounded-xl bg-zinc-100" />
          )}
        </div>
      ))}
    </div>
  );
}
