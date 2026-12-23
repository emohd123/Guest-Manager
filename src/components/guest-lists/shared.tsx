"use client";

import Link from "next/link";
import { ArrowRight, Gift, Instagram, KeyRound, Lock, MapPin, Navigation, Play, Star, UserRound } from "lucide-react";

export type PublicGuestList = {
  /** "code" = guests need the host's access code */
  accessMode?: "open" | "code";
  /** true = the visitor hasn't entered the code yet, so details are hidden */
  locked?: boolean;
  code: string;
  title: string;
  description: string;
  benefit: string;
  venue: string;
  venueInstagram: string;
  venueMapUrl: string;
  /** optional "By ..." name (promoter or host), "" = not shown */
  byName?: string;
  imageUrl: string | null;
  /** optional video (hidden while the list is locked) */
  videoUrl?: string | null;
  startsAt: string | null;
  closesAt: string;
  /** null = unlimited */
  maxGuests: number | null;
  maxFemale: number | null;
  maxMale: number | null;
  maxPerPerson: number;
  audience: "mixed" | "female";
  spotsLeft: number | null;
  /** true = no overall limit (spotsLeft is then only a placeholder for older apps) */
  spotsUnlimited?: boolean;
  femaleLeft: number | null;
  maleLeft: number | null;
  state: "open" | "full" | "closed";
};

export type HostGuestList = PublicGuestList & { accessCode?: string; id: string; status: "open" | "closed"; guestCount: number; femaleCount: number; maleCount: number; createdAt: string };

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

export function CodeBadge({ tr }: { tr: Translate }) {
  return <span className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-xs font-black text-white dark:bg-white/15"><KeyRound className="h-3.5 w-3.5" />{tr("Code required")}</span>;
}

export function LadiesBadge({ tr }: { tr: Translate }) {
  return <span className="inline-flex items-center rounded-full bg-pink-100 px-2.5 py-1 text-xs font-black text-pink-800 dark:bg-pink-400/15 dark:text-pink-200">{tr("Ladies only")}</span>;
}

/** Male / Female choice shown for each person. */
export function GenderPicker({ value, onChange, tr, ladiesOnly, full }: { value: "male" | "female" | ""; onChange: (value: "male" | "female") => void; tr: Translate; ladiesOnly?: boolean; full?: { male?: boolean; female?: boolean } }) {
  const options = ladiesOnly ? (["female"] as const) : (["male", "female"] as const);
  return (
    <div className="grid grid-cols-2 gap-2" role="radiogroup">
      {options.map((option) => {
        const selected = value === option;
        const isFull = Boolean(full?.[option]);
        return <button key={option} type="button" role="radio" aria-checked={selected} disabled={isFull} onClick={() => onChange(option)} className={`h-11 rounded-xl border text-sm font-black transition disabled:cursor-not-allowed disabled:opacity-50 ${selected ? (option === "female" ? "border-pink-400 bg-pink-50 text-pink-800 dark:bg-pink-400/15 dark:text-pink-100" : "border-cyan-400 bg-cyan-50 text-cyan-900 dark:bg-cyan-400/15 dark:text-cyan-100") : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"}`}>{option === "male" ? tr("Male") : tr("Female")}{isFull ? ` · ${tr("Full")}` : ""}</button>;
      })}
    </div>
  );
}

/** Shows the whole picture (never cropped), on a blurred copy of itself. */
export function FullPicture({ src, className = "", children }: { src: string; className?: string; children?: React.ReactNode }) {
  return (
    <div className={`relative overflow-hidden bg-[#0b0d14] ${className}`}>
      <div aria-hidden className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-2xl" style={{ backgroundImage: `url(${src})` }} />
      <img src={src} alt="" className="relative mx-auto block h-full max-h-full w-full object-contain" />
      {children}
    </div>
  );
}

/** "12 spots left", or nothing when there is no limit. */
/** Overall spots left, or null when there is no overall limit. */
export function overallLeft(list: Pick<PublicGuestList, "spotsLeft" | "spotsUnlimited">) {
  return list.spotsUnlimited ? null : list.spotsLeft;
}

export function spotsText(full: Pick<PublicGuestList, "spotsLeft" | "spotsUnlimited" | "femaleLeft" | "maleLeft" | "audience">, tr: Translate) {
  const o = overallLeft(full), f = full.femaleLeft ?? null, m = full.maleLeft ?? null;
  if (full.audience === "female") {
    const v = f === null ? o : o === null ? f : Math.min(f, o);
    return v === null ? tr("Unlimited spots") : `${v} ${tr("spots left")}`;
  }
  if (o !== null && (f === null || m === null || o < f + m)) return `${o} ${tr("spots left")}`;
  if (f === null && m === null) return tr("Unlimited spots");
  const ladies = f === null ? tr("Unlimited for ladies") : `${f} ${tr("for ladies")}`;
  const men = m === null ? tr("Unlimited for men") : `${m} ${tr("for men")}`;
  return `${ladies} · ${men}`;
}

/** Place name with Instagram and Google Maps buttons when the host added them. */
export function VenueLinks({ list, tr, compact }: { list: Pick<PublicGuestList, "venue" | "venueInstagram" | "venueMapUrl">; tr: Translate; compact?: boolean }) {
  if (!list.venue && !list.venueInstagram && !list.venueMapUrl) return null;
  const chip = "inline-flex h-10 items-center gap-2 rounded-full border px-4 text-sm font-black transition";
  return (
    <div className="space-y-2">
      {list.venue ? <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-cyan-600 dark:text-cyan-300" /><span className={compact ? "truncate" : ""}>{list.venue}</span></p> : null}
      {list.venueInstagram || list.venueMapUrl ? (
        <div className="flex flex-wrap gap-2">
          {list.venueInstagram ? <a href={list.venueInstagram} target="_blank" rel="noopener noreferrer" className={`${chip} border-pink-200 bg-pink-50 text-pink-800 hover:bg-pink-100 dark:border-pink-400/30 dark:bg-pink-400/10 dark:text-pink-100`}><Instagram className="h-4 w-4" />{tr("Instagram")}</a> : null}
          {list.venueMapUrl ? <a href={list.venueMapUrl} target="_blank" rel="noopener noreferrer" className={`${chip} border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-400/30 dark:bg-emerald-400/10 dark:text-emerald-100`}><Navigation className="h-4 w-4" />{tr("Open in Google Maps")}</a> : null}
        </div>
      ) : null}
    </div>
  );
}

/** "By <name>" line for the optional promoter / host name. */
export function ByLine({ name, tr, className = "" }: { name: string; tr: Translate; className?: string }) {
  return <p className={`flex items-center gap-1.5 text-xs font-bold text-slate-500 dark:text-slate-400 ${className}`}><UserRound className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-300" /><span className="truncate">{tr("By")} <span className="font-black text-slate-800 dark:text-slate-100">{name}</span></span></p>;
}

/** The host's video, played inline with the picture as its cover. */
export function GuestListVideo({ src, poster, className = "" }: { src: string; poster?: string | null; className?: string }) {
  return <video src={src} poster={poster ?? undefined} controls playsInline preload="metadata" className={`block max-h-[75vh] w-full rounded-2xl bg-black ${className}`} />;
}

/** Section heading on the private events page: title, a thin accent line and an optional count. */
export function SectionTitle({ title, count }: { title: string; count?: string }) {
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <h2 className="text-2xl font-black tracking-tight sm:text-3xl">{title}</h2>
        {count ? <p className="pb-1 text-sm font-black text-cyan-700 dark:text-cyan-300">{count}</p> : null}
      </div>
      <div aria-hidden className="mt-2 h-0.5 w-16 rounded-full bg-gradient-to-r from-cyan-600 to-transparent rtl:bg-gradient-to-l" />
    </div>
  );
}

/** Small see-through label on the picture. */
function GlassChip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return <span className={`inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-[#080a10]/60 px-2.5 py-1 text-[11px] font-extrabold text-white backdrop-blur ${className}`}>{children}</span>;
}

/** Guest list card: the full poster, then the name, date and the few details guests need. */
export function GuestListCard({ list, href, tr, footer }: { list: PublicGuestList; href: string; tr: Translate; footer?: string }) {
  const state = { open: { label: <span className="capitalize">{tr("open")}</span>, dot: "bg-emerald-400" }, full: { label: tr("Full"), dot: "bg-amber-400" }, closed: { label: tr("Closed"), dot: "bg-slate-400" } }[list.state];
  const note = footer || (list.state === "open" && !list.locked ? spotsText(list, tr) : "");
  const icon = "h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300";
  return (
    <Link href={href} className="group flex flex-col overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_8px_18px_rgba(0,0,0,0.08)] transition hover:-translate-y-1 hover:shadow-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 dark:border-white/10 dark:bg-[#11131a] dark:shadow-none">
      <div className="relative h-60 shrink-0">
        {list.imageUrl
          ? <FullPicture src={list.imageUrl} className="h-full" />
          : <div className="flex h-full items-center justify-center bg-[linear-gradient(135deg,#0E7490,#0B1A1F_50%,#05070B)]"><Star className="h-9 w-9 text-white/35" /></div>}
        <div className="absolute inset-x-3.5 top-3.5 flex flex-wrap gap-1.5">
          <GlassChip><span className={`h-1.5 w-1.5 rounded-full ${state.dot}`} />{state.label}</GlassChip>
          {list.audience === "female" ? <GlassChip className="!text-pink-200">{tr("Ladies only")}</GlassChip> : null}
          {list.accessMode === "code" ? <GlassChip><Lock className="h-3 w-3" />{tr("Code")}</GlassChip> : null}
          {list.videoUrl ? <GlassChip><Play className="h-3 w-3" />{tr("Video")}</GlassChip> : null}
        </div>
      </div>
      <div className="flex flex-1 flex-col gap-2.5 px-5 pb-5 pt-4">
        {list.startsAt ? <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{formatWhen(list.startsAt, tr.locale)}</p> : null}
        <h3 className="line-clamp-2 text-[22px] font-black leading-7 tracking-tight">{list.title}</h3>
        {list.venue ? <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><MapPin className={icon} /><span className="truncate">{list.venue}</span></p> : null}
        {list.byName ? <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><UserRound className={icon} /><span className="truncate">{tr("By")} <span className="font-extrabold text-slate-900 dark:text-white">{list.byName}</span></span></p> : null}
        {list.benefit ? <p className="flex max-w-full items-center gap-2 self-start rounded-[14px] bg-cyan-600/10 px-3 py-2 text-[13px] font-extrabold dark:bg-cyan-300/10"><Gift className={icon} /><span className="truncate">{list.benefit}</span></p> : null}
        <div className="mt-auto flex items-center gap-3 border-t border-slate-200 pt-3.5 dark:border-white/10">
          <div className="min-w-0 flex-1">
            <p className="text-xs text-slate-600 dark:text-slate-400">{tr("Closes")} {formatWhen(list.closesAt, tr.locale)}</p>
            {note ? <p className={`mt-0.5 text-[13px] font-extrabold ${footer ? "text-cyan-700 dark:text-cyan-300" : ""}`}>{note}</p> : null}
          </div>
          <span aria-hidden className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-cyan-600 to-cyan-700 text-white transition group-hover:scale-105"><ArrowRight className="h-[18px] w-[18px] rtl:rotate-180" /></span>
        </div>
      </div>
    </Link>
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
