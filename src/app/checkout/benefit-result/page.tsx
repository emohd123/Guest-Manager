"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { hasSignInCookie, loadSupabase } from "@/lib/supabase/lazy";
import { readStoredWalkInKey, WalkInTicketQrs, type WalkInTicket } from "@/components/public/walk-in-ticket-qrs";

function BenefitResult() {
  const searchParams = useSearchParams();
  const status = searchParams.get("status") ?? "failed";
  const message = searchParams.get("message") ?? "";
  const orderNumber = searchParams.get("order");
  const company = searchParams.get("company");
  const event = searchParams.get("event");
  const via = searchParams.get("via");
  // Walk-in guests (bought from the event's walk-in QR) have no account:
  // send them back to the quick-buy page instead of My Tickets / sign-in.
  const [guest, setGuest] = useState(false);
  useEffect(() => {
    const signedIn = hasSignInCookie() ? loadSupabase().then((supabase) => supabase.auth.getUser()).then(({ data }) => Boolean(data.user)) : Promise.resolve(false);
    signedIn.then((yes) => setGuest(!yes)).catch(() => undefined);
  }, []);
  // Walk-in quick buy: show the entry QR codes here, right after paying.
  const [walkInTickets, setWalkInTickets] = useState<WalkInTicket[]>([]);
  useEffect(() => {
    const key = readStoredWalkInKey();
    if (status !== "paid" || !orderNumber || !key) return;
    fetch("/api/orders/walk-in-tickets", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ order: orderNumber, key }),
    })
      .then((response) => (response.ok ? response.json() : { tickets: [] }))
      .then((result: { tickets?: WalkInTicket[] }) => setWalkInTickets(Array.isArray(result.tickets) ? result.tickets : []))
      .catch(() => undefined);
  }, [status, orderNumber]);
  const walkInBuy = walkInTickets.length > 0;
  const eventHref = company && event ? (guest || walkInBuy ? `/w/${company}/${event}` : `/e/${company}/${event}#tickets`) : "/";

  const paid = status === "paid";
  const review = status === "review";
  const Icon = paid ? CheckCircle2 : review ? AlertTriangle : XCircle;
  const title = paid ? "Payment successful" : review ? "Payment received" : "Payment not completed";
  const tone = paid
    ? "bg-emerald-50 text-emerald-700"
    : review
      ? "bg-amber-50 text-amber-700"
      : "bg-rose-50 text-rose-700";

  return (
    <main dir="ltr" className="min-h-screen bg-zinc-50 text-zinc-950 px-4 py-16">
      <section className="mx-auto max-w-xl rounded-3xl border border-zinc-200 bg-white p-7 text-center shadow-sm sm:p-9">
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${tone}`}>
          <Icon className="h-7 w-7" />
        </div>
        <p className="mt-5 text-xs font-black uppercase tracking-[.18em] text-cyan-700">{via === "card" ? "Card payment" : "BENEFIT payment"}</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-zinc-950">{title}</h1>
        <p className="mt-3 text-sm text-zinc-600">
          {paid ? (walkInBuy ? "Your tickets have been emailed to you too." : guest ? "Your tickets have been emailed to you. Show the QR code in the email at the door." : "Your tickets are ready and have been emailed to you.") : message}
        </p>
        {orderNumber && <p className="mt-2 text-xs font-bold text-zinc-500">Order {orderNumber}</p>}
        {paid && <div className="mx-auto max-w-sm text-left"><WalkInTicketQrs tickets={walkInTickets} /></div>}
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:justify-center">
          {(paid || review) && (guest || walkInBuy) ? null : paid || review ? (
            <Link href="/account/tickets" className="rounded-xl bg-cyan-600 px-5 py-3 font-black text-white hover:bg-cyan-700">
              View my tickets
            </Link>
          ) : (
            <Link href={eventHref} className="rounded-xl bg-cyan-600 px-5 py-3 font-black text-white hover:bg-cyan-700">
              Try again
            </Link>
          )}
          <Link href={paid || review ? eventHref : "/contact"} className="rounded-xl border border-zinc-200 px-5 py-3 font-black text-zinc-800 hover:bg-zinc-50">
            {paid || review ? (guest || walkInBuy ? "Buy more tickets" : "Back to event") : "Contact support"}
          </Link>
        </div>
      </section>
    </main>
  );
}

export default function BenefitResultPage() {
  return (
    <Suspense fallback={<main className="min-h-screen bg-zinc-50 text-zinc-950" />}>
      <BenefitResult />
    </Suspense>
  );
}
