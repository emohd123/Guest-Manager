"use client";

import { useAutoRefresh } from "@/lib/use-auto-refresh";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EventTicketsDetail, groupTicketsByEvent } from "@/components/account/event-ticket-groups";
import { usePublicCopy } from "@/lib/use-public-copy";

export default function EventTicketsPage() {
  const tr = usePublicCopy();
  const params = useParams<{ eventId: string }>();
  const eventId = decodeURIComponent(String(params?.eventId ?? ""));
  const [tickets, setTickets] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(() => {
    fetch("/api/account/summary", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Sign in to view your tickets.");
        setTickets(data.tickets ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load tickets."))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);
  // Quiet refresh: only replaces the list when the fresh copy arrives.
  useAutoRefresh(() => {
    fetch("/api/account/summary", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => { if (data) setTickets(data.tickets ?? []); })
      .catch(() => undefined);
  });

  const group = useMemo(() => {
    const { upcoming, past } = groupTicketsByEvent(tickets);
    return [...upcoming, ...past].find((entry) => entry.key === eventId) ?? null;
  }, [tickets, eventId]);

  return (
    <main dir={tr.locale === "ar" ? "rtl" : "ltr"} className="min-h-screen bg-slate-50 px-4 pb-28 pt-24 text-slate-900 dark:bg-slate-950 dark:text-white sm:px-6 sm:pt-28 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link href={tr.href("/account/tickets")} className="inline-flex items-center gap-2 text-sm font-black text-cyan-700 dark:text-cyan-300">
          <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          {tr("Back to my tickets")}
        </Link>

        <div className="mt-5">
          {loading ? (
            <div className="space-y-4" aria-busy="true" aria-label={tr("Loading your tickets…")}>
              <div className="h-72 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />
              <div className="h-32 animate-pulse rounded-3xl bg-white dark:bg-slate-900" />
            </div>
          ) : error ? (
            <div className="rounded-3xl border border-slate-200 bg-white p-8 text-center dark:border-slate-800 dark:bg-slate-900">
              <p className="text-slate-600 dark:text-slate-300">{tr(error)}</p>
              <Button asChild className="mt-5 rounded-full bg-slate-950 text-white"><Link href={tr.href("/account/login")}>{tr("Sign in")}</Link></Button>
            </div>
          ) : group ? (
            <EventTicketsDetail group={group} onChanged={load} />
          ) : (
            <div className="rounded-3xl border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500 dark:border-slate-700 dark:bg-slate-900">
              <Ticket className="mx-auto h-8 w-8 text-slate-400" />
              <p className="mt-3">{tr("These tickets are not in your account.")}</p>
              <Button asChild className="mt-5 rounded-full bg-slate-950 text-white"><Link href={tr.href("/account/tickets")}>{tr("My tickets")}</Link></Button>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
