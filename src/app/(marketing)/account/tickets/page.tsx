"use client";

import { usePublicCopy } from "@/lib/use-public-copy";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Ticket } from "lucide-react";
import { Button } from "@/components/ui/button";
import { TicketRow } from "../ticket-row";

export default function TicketsPage() {
  const tr = usePublicCopy();
  const [tickets, setTickets] = useState<Record<string, any>[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const groups = useMemo(() => {
    const grouped = new Map<string, { event: Record<string, any> | null; tickets: Record<string, any>[] }>();
    for (const ticket of tickets) {
      const event = (Array.isArray(ticket.events) ? ticket.events[0] : ticket.events) ?? null;
      const key = event?.id ? `event:${event.id}` : ticket.event_id ? `event:${ticket.event_id}` : `ticket:${ticket.id}`;
      const group = grouped.get(key) ?? { event, tickets: [] as Record<string, any>[] };
      group.tickets.push(ticket);
      grouped.set(key, group);
    }
    return Array.from(grouped, ([key, group]) => ({ key, ...group }));
  }, [tickets]);

  useEffect(() => {
    fetch("/api/account/summary")
      .then(async (response) => {
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error ?? "Sign in to view your tickets.");
        setTickets(data.tickets ?? []);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Unable to load tickets."))
      .finally(() => setLoading(false));
  }, []);

  return (
    <main className="min-h-screen bg-white px-4 py-28 text-slate-900 sm:px-6">
      <div className="mx-auto max-w-4xl">
        <Link href={tr.href("/account")} className="inline-flex items-center gap-2 text-sm font-black text-cyan-700"><ArrowLeft className="h-4 w-4" />  {tr("Back to account")}</Link>
        <div className="mt-6 flex items-center gap-3"><Ticket className="h-7 w-7 text-cyan-600" /><div><p className="text-xs font-black uppercase tracking-[.24em] text-cyan-600">{tr("Buyer account")}</p><h1 className="text-4xl font-black">{tr("My tickets")}</h1></div></div>
        {loading ? <p className="mt-8 text-slate-500">{tr("Loading your tickets…")}</p> : error ? <div className="mt-8"><p className="text-slate-600">{error}</p><Button asChild className="mt-5 rounded-full bg-slate-950 text-white"><Link href={tr.href("/account/login")}>{tr("Sign in")}</Link></Button></div> : tickets.length ? <div className="mt-8 space-y-6">{groups.map((group) => <details key={group.key} open={groups.length === 1} className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-50"><summary className="cursor-pointer px-5 py-4 font-bold text-slate-900"><span>{group.event?.title ?? (tr.locale === "ar" ? "تذكرة فعالية" : "Event ticket")}</span><span className="mx-2 text-sm font-normal text-slate-600">{tr.locale === "ar" ? `(${group.tickets.length} تذاكر)` : `(${group.tickets.length} ${group.tickets.length === 1 ? "ticket" : "tickets"})`}</span></summary><div className="space-y-4 border-t border-slate-200 p-4">{group.tickets.map((ticket) => <TicketRow key={ticket.id} ticket={ticket} />)}</div></details>)}</div> : <div className="mt-8 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500">{tr("No tickets are linked to this account yet.")}</div>}
      </div>
    </main>
  );
}
