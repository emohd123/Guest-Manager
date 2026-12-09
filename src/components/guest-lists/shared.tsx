"use client";

import Link from "next/link";
import { CalendarDays, Clock3, Gift, MapPin, Users } from "lucide-react";

export type PublicGuestList = {
  code: string;
  title: string;
  description: string;
  benefit: string;
  venue: string;
  imageUrl: string | null;
  startsAt: string | null;
  closesAt: string;
  maxGuests: number;
  maxPerPerson: number;
  audience: "mixed" | "female";
  spotsLeft: number;
  state: "open" | "full" | "closed";
};

export type HostGuestList = PublicGuestList & { id: string; status: "open" | "closed"; guestCount: number; createdAt: string };

export type Translate = ((text: string) => string) & { locale: string; href: (path: string) => string };

export function formatWhen(value: string | null | undefined, locale: string) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-BH", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(date);
}

export function StateBadge({ state, tr }: { state: PublicGuestList["state"]; tr: Translate }) {
  const styles = {
    open: "bg-emerald-100 text-emerald-800 dark:bg-emerald-400/15 dark:text-emerald-200",
    full: "bg-amber-100 text-amber-800 dark:bg-amber-400/15 dark:text-amber-200",
    closed: "bg-slate-200 text-slate-700 dark:bg-white/10 dark:text-slate-300",
  }[state];
  const label = { open: tr("Open now"), full: tr("Full"), closed: tr("Closed") }[state];
  return <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-black ${styles}`}>{label}</span>;
}

export function LadiesBadge({ tr }: { tr: Translate }) {
  return <span className="inline-flex items-center rounded-full bg-pink-100 px-2.5 py-1 text-xs font-black text-pink-800 dark:bg-pink-400/15 dark:text-pink-200">{tr("Ladies only")}</span>;
}

/** Male / Female choice shown for each person. */
export function GenderPicker({ value, onChange, tr, ladiesOnly }: { value: "male" | "female" | ""; onChange: (value: "male" | "female") => void; tr: Translate; ladiesOnly?: boolean }) {
  const options = ladiesOnly ? (["female"] as const) : (["male", "female"] as const);
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      {options.map((option) => {
        const selected = value === option;
        return <button key={option} type="button" role="radio" aria-checked={selected} onClick={() => onChange(option)} className={`h-11 rounded-xl border text-sm font-black transition ${selected ? (option === "female" ? "border-pink-400 bg-pink-50 text-pink-800 dark:bg-pink-400/15 dark:text-pink-100" : "border-cyan-400 bg-cyan-50 text-cyan-900 dark:bg-cyan-400/15 dark:text-cyan-100") : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"}`}>{option === "male" ? tr("Male") : tr("Female")}</button>;
      })}
    </div>
  );
}

export function GuestListCard({ list, href, tr, footer }: { list: PublicGuestList; href: string; tr: Translate; footer?: React.ReactNode }) {
  return (
    <article className="group overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-lg shadow-slate-200/60 transition hover:-translate-y-1 hover:shadow-xl dark:border-white/10 dark:bg-[#11131a] dark:shadow-black/20">
      <Link href={href} className="block">
        <div className="relative h-44 bg-gradient-to-br from-[#13263b] to-[#151222] bg-cover bg-center" style={list.imageUrl ? { backgroundImage: `linear-gradient(180deg, rgba(8,8,8,0.02), rgba(8,8,8,0.6)), url(${list.imageUrl})` } : undefined}>
          <div className="absolute start-4 top-4 flex gap-2"><StateBadge state={list.state} tr={tr} />{list.audience === "female" ? <LadiesBadge tr={tr} /> : null}</div>
          {list.benefit ? <div className="absolute inset-x-0 bottom-0 p-4"><span className="inline-flex max-w-full items-center gap-2 rounded-full bg-black/55 px-3 py-1.5 text-xs font-bold text-white backdrop-blur"><Gift className="h-3.5 w-3.5 shrink-0 text-cyan-200" /><span className="truncate">{list.benefit}</span></span></div> : null}
        </div>
        <div className="p-5">
          {list.startsAt ? <p className="flex items-center gap-2 text-sm font-bold text-cyan-700 dark:text-cyan-200"><CalendarDays className="h-4 w-4" /> {formatWhen(list.startsAt, tr.locale)}</p> : null}
          <h3 className="mt-2 text-xl font-black leading-tight">{list.title}</h3>
          {list.venue ? <p className="mt-2 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><MapPin className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300" /><span className="truncate">{list.venue}</span></p> : null}
          <div className="mt-4 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-slate-500 dark:text-slate-400">
            <span className="flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{tr("Closes")} {formatWhen(list.closesAt, tr.locale)}</span>
            {list.state === "open" ? <span className="flex items-center gap-1.5"><Users className="h-3.5 w-3.5" />{list.spotsLeft} {tr("spots left")}</span> : null}
          </div>
        </div>
      </Link>
      {footer ? <div className="border-t border-slate-200 px-5 py-3 dark:border-white/10">{footer}</div> : null}
    </article>
  );
}

export const inputClass = "h-12 w-full rounded-xl border border-slate-200 bg-white px-4 text-sm text-slate-900 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-200 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:focus:ring-cyan-400/20";
export const primaryButton = "inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-cyan-300 px-5 text-sm font-black text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-60";
export const secondaryButton = "inline-flex h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04] dark:text-white dark:hover:bg-white/[0.08]";

/** Turns an ISO time into the value a datetime-local input expects (the visitor's own clock). */
export function toLocalInput(value: string | null | undefined) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function loginHref() {
  if (typeof window === "undefined") return "/account/login";
  return `/account/login?redirectTo=${encodeURIComponent(window.location.pathname + window.location.search)}`;
}
