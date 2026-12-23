"use client";

import { parseDbTimestamp } from "@/lib/timezones";
import { usePublicCopy } from "@/lib/use-public-copy";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CalendarDays, ClipboardList, MapPin, Plus } from "lucide-react";
import { GuestListCard, SectionTitle, type PublicGuestList } from "@/components/guest-lists/shared";

type PrivateConference = { id: string; title: string; description: string; coverImageUrl: string | null; startsAt: string; venueName: string; accessConfigured: boolean; hasEnded?: boolean };

function formatConferenceDate(value: string, locale = "en") {
  // Saved in UTC without saying so; shown in Bahrain time.
  const date = parseDbTimestamp(value);
  if (Number.isNaN(date.getTime())) return locale === "ar" ? "يحدد التاريخ لاحقاً" : "Date to be confirmed";
  return new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-BH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bahrain" }).format(date);
}

export default function PrivateEventPage() {
  const tr = usePublicCopy();
  const [conferences, setConferences] = useState<PrivateConference[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  // null until the lists have loaded
  const [guestLists, setGuestLists] = useState<PublicGuestList[] | null>(null);
  const [canHost, setCanHost] = useState(false);
  const [hasHostedLists, setHasHostedLists] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void fetch("/api/private-events/list", { signal: controller.signal })
      .then(async (response) => response.ok ? (await response.json()) as { conferences?: PrivateConference[] } : { conferences: [] })
      .then((payload) => setConferences(payload.conferences ?? []))
      .catch(() => undefined)
      .finally(() => { if (!controller.signal.aborted) setIsLoading(false); });
    void fetch("/api/guest-lists", { signal: controller.signal })
      .then(async (response) => response.ok ? (await response.json()) as { guestLists?: PublicGuestList[] } : { guestLists: [] })
      .then((payload) => setGuestLists(payload.guestLists ?? []))
      .catch(() => { if (!controller.signal.aborted) setGuestLists([]); });
    void fetch("/api/guest-lists/mine", { signal: controller.signal })
      .then(async (response) => response.ok ? (await response.json()) as { canHost?: boolean; guestLists?: unknown[] } : null)
      .then((payload) => { setCanHost(Boolean(payload?.canHost)); setHasHostedLists((payload?.guestLists?.length ?? 0) > 0); })
      .catch(() => undefined);
    return () => controller.abort();
  }, []);

  const lists = guestLists ?? [];
  const isHost = canHost || hasHostedLists;
  const loading = isLoading || guestLists === null;
  const cards = "mt-5 grid gap-5 md:grid-cols-2 xl:grid-cols-3";
  const pill = "inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full px-5 text-sm font-black transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-600 sm:flex-none";

  return (
    <main className="min-h-screen bg-white px-4 pb-28 pt-[4.5rem] text-slate-900 dark:bg-[#080b12] dark:text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-6xl space-y-8 sm:space-y-12">
        <section className="relative overflow-hidden rounded-[30px] bg-[linear-gradient(135deg,#0E7490,#0B1A1F_50%,#05070B)] px-6 py-8 text-white sm:px-12 sm:py-14">
          <div aria-hidden className="absolute -end-10 -top-16 h-52 w-52 rounded-full bg-cyan-400/15 sm:h-80 sm:w-80" />
          <div className="relative">
            <p className="text-xs font-black uppercase tracking-[0.22em] text-cyan-300">{tr("Private events")}</p>
            <h1 className="mt-2.5 text-3xl font-black tracking-tight sm:text-5xl">{tr("Exclusive access")}</h1>
            <p className="mt-2.5 text-[15px] leading-6 text-slate-200/85 sm:text-lg">{tr("Guest lists and invite-only events.")}</p>
          </div>
        </section>

        {lists.length > 0 || isHost ? (
          <section>
            <SectionTitle title={tr("Guest lists")} count={lists.length ? `${lists.length.toLocaleString(tr.locale === "ar" ? "ar-BH" : "en-BH")} ${tr("open")}` : ""} />
            {isHost ? (
              <div className="mt-5 flex gap-2">
                <Link href={tr.href("/private-event/guest-lists")} className={`${pill} border border-cyan-600/30 text-cyan-700 hover:bg-cyan-50 dark:border-cyan-300/30 dark:text-cyan-300 dark:hover:bg-cyan-300/10`}><ClipboardList className="h-4 w-4" />{tr("My lists")}</Link>
                {canHost ? <Link href={tr.href("/private-event/guest-lists/new")} className={`${pill} bg-gradient-to-br from-cyan-600 to-cyan-700 text-white hover:from-cyan-700`}><Plus className="h-4 w-4" />{tr("New list")}</Link> : null}
              </div>
            ) : null}
            {lists.length > 0
              ? <div className={cards}>{lists.map((list) => <GuestListCard key={list.code} list={list} tr={tr} href={tr.href(`/guest-list/${list.code}`)} />)}</div>
              : guestLists ? <p className="mt-5 text-sm text-slate-600 dark:text-slate-300">{tr("No guest lists are open right now.")}</p> : null}
          </section>
        ) : null}

        {conferences.length > 0 ? (
          <section>
            <SectionTitle title={tr("Conferences")} />
            <div className={cards}>
              {conferences.map((conference) => (
                <article key={conference.id} className="flex flex-col overflow-hidden rounded-[28px] border border-slate-200 bg-white shadow-[0_8px_18px_rgba(0,0,0,0.08)] dark:border-white/10 dark:bg-[#11131a] dark:shadow-none">
                  {conference.coverImageUrl ? <img src={conference.coverImageUrl} alt="" loading="lazy" className="h-48 w-full object-cover" /> : null}
                  <div className="flex flex-1 flex-col gap-2.5 p-5">
                    <p className="text-xs font-black uppercase tracking-[0.14em] text-cyan-700 dark:text-cyan-300">{formatConferenceDate(conference.startsAt, tr.locale)}</p>
                    <h3 className="text-[22px] font-black leading-7 tracking-tight">{conference.title}</h3>
                    {conference.description ? <p className="line-clamp-2 text-sm leading-6 text-slate-600 dark:text-slate-300">{conference.description}</p> : null}
                    {conference.venueName ? <p className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300"><MapPin className="h-4 w-4 shrink-0 text-cyan-700 dark:text-cyan-300" /><span className="truncate">{conference.venueName}</span></p> : null}
                    <div className="mt-auto pt-3">
                      {conference.accessConfigured && !conference.hasEnded
                        ? <Link href={tr.href(`/private-event/access/${conference.id}`)} className={`${pill} w-full bg-gradient-to-br from-cyan-600 to-cyan-700 text-white hover:from-cyan-700`}>{tr("Enter with your code")}</Link>
                        : <p className="flex h-11 items-center justify-center rounded-full border border-slate-200 px-4 text-sm font-bold text-slate-600 dark:border-white/10 dark:text-slate-400">{conference.hasEnded ? tr("Ended") : tr("Opening soon")}</p>}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </section>
        ) : null}

        {loading && !lists.length && !conferences.length ? (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3"><div className="h-96 animate-pulse rounded-[28px] bg-slate-100 dark:bg-white/10" /><div className="hidden h-96 animate-pulse rounded-[28px] bg-slate-100 dark:bg-white/10 md:block" /></div>
        ) : null}
        {!loading && !lists.length && !conferences.length && !isHost ? (
          <div className="flex flex-col items-center gap-3 py-8 text-center text-slate-600 dark:text-slate-300"><CalendarDays className="h-7 w-7 text-cyan-700 dark:text-cyan-300" /><p className="text-[15px]">{tr("Nothing open right now. New private events will show up here.")}</p></div>
        ) : null}
      </div>
    </main>
  );
}
