"use client";

import { usePublicCopy } from "@/lib/use-public-copy";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, ClipboardList, LogIn, Plus, Users } from "lucide-react";
import { GuestListCard, loginHref, primaryButton, type HostGuestList } from "@/components/guest-lists/shared";

type Mine = { canHost: boolean; guestLists: HostGuestList[] };

/** Host home: the guest lists this account created, and the create button. */
export default function MyGuestListsPage() {
  const tr = usePublicCopy();
  const [state, setState] = useState<"loading" | "signed-out" | "ready">("loading");
  const [mine, setMine] = useState<Mine>({ canHost: false, guestLists: [] });

  useEffect(() => {
    void fetch("/api/guest-lists/mine", { cache: "no-store" }).then(async (response) => {
      if (response.status === 401) { setState("signed-out"); return; }
      setMine((await response.json()) as Mine);
      setState("ready");
    }).catch(() => setState("ready"));
  }, []);

  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-28 pt-20 text-slate-900 dark:bg-[#080b12] dark:text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-6xl">
        <Link href={tr.href("/private-event")} className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tr("Private events")}</Link>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-700 dark:text-cyan-300">{tr("Host")}</p><h1 className="mt-2 text-3xl font-black tracking-tight sm:text-4xl">{tr("My guest lists")}</h1></div>
          {mine.canHost ? <Link href={tr.href("/private-event/guest-lists/new")} className={primaryButton}><Plus className="h-4 w-4" />{tr("Create guest list")}</Link> : null}
        </div>

        {state === "loading" ? <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3"><div className="h-80 animate-pulse rounded-3xl bg-slate-200 dark:bg-white/10" /><div className="h-80 animate-pulse rounded-3xl bg-slate-200 dark:bg-white/10" /></div>
          : state === "signed-out" ? <Empty icon={<LogIn className="h-8 w-8" />} text={tr("Sign in to see your guest lists.")} action={<a href={loginHref()} className={primaryButton}>{tr("Sign in")}</a>} />
          : !mine.canHost && mine.guestLists.length === 0 ? <Empty icon={<ClipboardList className="h-8 w-8" />} text={tr("Your account can't create guest lists yet. Ask iTicket to give you access.")} />
          : mine.guestLists.length === 0 ? <Empty icon={<ClipboardList className="h-8 w-8" />} text={tr("You haven't created a guest list yet.")} action={<Link href={tr.href("/private-event/guest-lists/new")} className={primaryButton}><Plus className="h-4 w-4" />{tr("Create guest list")}</Link>} />
          : (
            <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
              {mine.guestLists.map((list) => (
                <GuestListCard key={list.id} list={list} tr={tr} href={tr.href(`/private-event/guest-lists/${list.id}`)} footer={
                  <div className="flex items-center justify-between text-sm font-bold"><span className="flex items-center gap-2"><Users className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />{list.guestCount}{list.maxGuests !== null ? ` / ${list.maxGuests}` : ""} {tr("registered")}</span><Link href={tr.href(`/private-event/guest-lists/${list.id}`)} className="text-cyan-700 hover:underline dark:text-cyan-300">{tr("Manage")}</Link></div>
                } />
              ))}
            </div>
          )}
      </div>
    </main>
  );
}

function Empty({ icon, text, action }: { icon: React.ReactNode; text: string; action?: React.ReactNode }) {
  return <div className="mt-8 flex flex-col items-center gap-4 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-14 text-center text-slate-600 dark:border-white/15 dark:bg-white/[0.03] dark:text-slate-300"><span className="text-slate-400">{icon}</span><p className="max-w-md font-bold">{text}</p>{action}</div>;
}
