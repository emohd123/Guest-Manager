"use client";

import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { usePublicCopy } from "@/lib/use-public-copy";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EventTicketGroups, groupTicketsByEvent } from "@/components/account/event-ticket-groups";
import { IncomingTransfers, type IncomingTransfer } from "@/components/account/ticket-transfer";

export default function TicketsPage() {
  const tr = usePublicCopy();
  const [tickets, setTickets] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [incoming, setIncoming] = useState<IncomingTransfer[]>([]);

  const load = useCallback(() => {
    fetch("/api/account/summary", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Sign in to view your tickets.");
        setTickets(data.tickets ?? []);
        setIncoming(data.incomingTransfers ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load tickets."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  // Quiet refresh: only replaces the list when the fresh copy arrives.
  useAutoRefresh(() => {
    fetch("/api/account/summary", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (data) { setTickets(data.tickets ?? []); setIncoming(data.incomingTransfers ?? []); } })
      .catch(() => undefined);
  });

  const summary = useMemo(() => {
    const { upcoming } = groupTicketsByEvent(tickets);
    return { upcomingEvents: upcoming.length, upcomingTickets: upcoming.reduce((sum, group) => sum + group.tickets.length, 0) };
  }, [tickets]);

  return (
    <main dir={tr.locale === "ar" ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 px-4 pb-28 pt-24 text-slate-900 dark:bg-slate-950 dark:text-white sm:px-6 sm:pt-28 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href={tr.href("/account")} className="inline-flex items-center gap-2 text-sm font-black text-cyan-700 dark:text-cyan-300">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {tr("Back to account")}
        </Link>
        <div className="mt-5 flex items-center gap-3">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-slate-950 text-white dark:bg-white dark:text-slate-950">
            <Ticket className="h-6 w-6" />
          </span>
          <div>
            <h1 className="text-3xl font-black tracking-tight sm:text-4xl">{tr("My tickets")}</h1>
            {!loading && !error && tickets.length ? (
              <p className="mt-0.5 text-sm text-slate-600 dark:text-slate-300">
                {summary.upcomingTickets} {summary.upcomingTickets === 1 ? tr("ticket") : tr("tickets")} · {summary.upcomingEvents} {summary.upcomingEvents === 1 ? tr("upcoming event") : tr("upcoming events")}
              </p>
            ) : null}
          </div>
        </div>

        {loading ? (
          <div className="mt-8 space-y-4" aria-busy="true" aria-label={tr("Loading your tickets…")}>
            {[0, 1].map((key) => <div key={key} className="h-56 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />)}
          </div>
        ) : error ? (
          <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
            <p className="text-slate-600 dark:text-slate-300">{tr(error)}</p>
            <Button asChild className="mt-5 rounded-full bg-slate-950 text-white"><Link href={tr.href("/account/login")}>{tr("Sign in")}</Link></Button>
          </div>
        ) : tickets.length || incoming.length ? (
          <div className="mt-8 space-y-10">
            <IncomingTransfers transfers={incoming} onChanged={load} />
            {tickets.length ? <EventTicketGroups tickets={tickets} /> : null}
          </div>
        ) : (
          <div className="mt-8 rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900">
            <Ticket className="mx-auto h-8 w-8 text-slate-400" />
            <p className="mt-3">{tr("No tickets are linked to this account yet.")}</p>
            <Button asChild className="mt-5 rounded-full bg-slate-950 text-white"><Link href={tr.href("/events")}>{tr("Browse events")}</Link></Button>
          </div>
        )}
      </div>
    </main>
  );
}
