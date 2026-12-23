"use client";

import { usePublicCopy } from "@/lib/use-public-copy";

import { Suspense, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, CreditCard, Ticket } from "lucide-react";
import { toast } from "sonner";
import { loadSupabase } from "@/lib/supabase/lazy";
import { formatMoney } from "@/lib/marketplace";

type PaymentMethod = "card" | "benefit" | "mpgs";

type CartItem = {
  ticketTypeId: string;
  name: string;
  price: number;
  currency: string;
  quantity: number;
};

function parseCart(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is CartItem =>
      !!item && typeof item === "object" &&
      typeof (item as CartItem).ticketTypeId === "string" &&
      typeof (item as CartItem).quantity === "number" &&
      (item as CartItem).quantity > 0,
    );
  } catch {
    return [];
  }
}

function TicketCheckout() {
  const tr = usePublicCopy();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [submitting, setSubmitting] = useState(false);
  const [checkoutError, setCheckoutError] = useState<string | null>(null);
  const [promoCode, setPromoCode] = useState("");
  const [appliedPromo, setAppliedPromo] = useState<{ code: string; percentage: number } | null>(null);
  const [promoLoading, setPromoLoading] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("benefit");
  const [benefitEnabled, setBenefitEnabled] = useState(false);
  const [stripeEnabled, setStripeEnabled] = useState(false);
  const [mpgsEnabled, setMpgsEnabled] = useState(false);
  const [paymentStatusLoaded, setPaymentStatusLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/payments/benefit/status")
      .then((response) => (response.ok ? response.json() : { enabled: false, stripeEnabled: false, mpgsEnabled: false }))
      .then((result: { enabled?: boolean; stripeEnabled?: boolean; mpgsEnabled?: boolean }) => {
        if (!active) return;
        setBenefitEnabled(Boolean(result.enabled));
        setStripeEnabled(Boolean(result.stripeEnabled));
        setMpgsEnabled(Boolean(result.mpgsEnabled));
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setPaymentStatusLoaded(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const companySlug = searchParams.get("company") ?? "";
  const eventSlug = searchParams.get("event") ?? "";
  const selectedSeatIds = (searchParams.get("seats") ?? "").split(",").filter(Boolean);
  const parsedCartItems = useMemo(() => parseCart(searchParams.get("items")), [searchParams]);
  // Seats.io can return only seat IDs after a browser restore or an older
  // chart redirect. Keep checkout usable by synthesising a catalog hint; the
  // server resolves the real active ticket type for the event whenever seats
  // are selected.
  const cartItems = parsedCartItems.length || !selectedSeatIds.length
    ? parsedCartItems
    : [{
        ticketTypeId: "",
        name: "Reserved seating",
        price: 0,
        currency: "BHD",
        quantity: selectedSeatIds.length,
      }];
  const seatsIo = searchParams.get("seatsIo") === "1";
  const seatHoldToken = searchParams.get("hold") ?? undefined;
  const subtotal = cartItems.reduce((total, item) => total + Number(item.price || 0) * item.quantity, 0);
  const currency = cartItems[0]?.currency ?? "BHD";
  const discountAmount = appliedPromo ? subtotal * (appliedPromo.percentage / 100) : 0;
  const discountedSubtotal = Math.max(0, subtotal - discountAmount);
  const serviceFee = discountedSubtotal > 0 ? discountedSubtotal * 0.1 : 0;
  const total = discountedSubtotal + serviceFee;
  const totalTickets = cartItems.reduce((count, item) => count + item.quantity, 0);
  const isBhd = currency.toUpperCase() === "BHD";
  const showBenefit = benefitEnabled && total > 0 && isBhd;
  const showMpgs = mpgsEnabled && total > 0 && isBhd;
  // Visa / Mastercard (Mastercard Gateway) replaces the Stripe card option when it is configured.
  const cardMethod: PaymentMethod | null = showMpgs ? "mpgs" : stripeEnabled ? "card" : null;
  const availableMethods: PaymentMethod[] = [...(showBenefit ? ["benefit" as const] : []), ...(cardMethod ? [cardMethod] : [])];
  const effectivePaymentMethod: PaymentMethod = availableMethods.includes(paymentMethod) ? paymentMethod : (availableMethods[0] ?? "card");
  const showPaymentChoice = showBenefit || showMpgs;
  const onlinePaymentUnavailable = paymentStatusLoaded && total > 0 && availableMethods.length === 0;
  const paymentOptions = [
    { value: "benefit", label: "BENEFIT debit card", hint: "Bahrain debit (ATM) cards" },
    { value: "mpgs", label: "Visa / Mastercard", hint: "Credit and debit cards" },
    { value: "card", label: "Credit card", hint: "Visa, Mastercard and others" },
  ] as const;

  const applyPromo = async () => {
    if (!promoCode.trim()) return;
    setPromoLoading(true);
    try {
      const response = await fetch("/api/promotions/validate", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ companySlug, eventSlug, code: promoCode, ticketCount: totalTickets }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error ?? "Promo code is not valid.");
      setAppliedPromo({ code: result.code, percentage: Number(result.percentage) });
      toast.success(`${result.code} applied`);
    } catch (error) {
      setAppliedPromo(null);
      toast.error(error instanceof Error ? error.message : "Promo code is not valid.");
    } finally {
      setPromoLoading(false);
    }
  };

  const backToEvent = () => {
    if (!companySlug || !eventSlug) return router.push("/");
    router.push(`/e/${companySlug}/${eventSlug}${selectedSeatIds.length ? "?openSeats=1" : ""}#tickets`);
  };

  const submit = async () => {
    if (!companySlug || !eventSlug || !cartItems.length) {
      toast.error("Your ticket selection has expired. Please choose tickets again.");
      return;
    }
    if (submitting) return;
    setCheckoutError(null);
    setSubmitting(true);
    try {
      const supabase = await loadSupabase();
      const { data, error: authError } = await supabase.auth.getUser();
      if (authError || !data.user) {
        window.location.assign(`/account/login?redirectTo=${encodeURIComponent(window.location.pathname + window.location.search)}`);
        return;
      }
      const { data: sessionData } = await supabase.auth.getSession();
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json", ...(sessionData.session?.access_token ? { authorization: `Bearer ${sessionData.session.access_token}` } : {}) },
        body: JSON.stringify({ companySlug, eventSlug, cartItems, selectedSeatIds, seatHoldToken, seatsIo, promoCode: appliedPromo?.code, paymentMethod: effectivePaymentMethod }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? "Checkout failed");
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      if (result.success) {
        toast.success("Your free tickets are now in My Tickets.");
        router.replace("/account/tickets");
        return;
      }
      throw new Error("Checkout could not be started.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Checkout failed";
      setCheckoutError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  };

  if (!cartItems.length) {
    return <main className="min-h-screen bg-zinc-50 text-zinc-950 px-4 py-24"><div className="mx-auto max-w-xl rounded-3xl border border-zinc-200 bg-white p-7 text-center shadow-sm"><Ticket className="mx-auto h-10 w-10 text-cyan-600" /><h1 className="mt-4 text-2xl font-black">{tr("No tickets selected")}</h1><button onClick={backToEvent} className="mt-5 font-bold text-cyan-700">{tr("Back to event")}</button></div></main>;
  }

  return (
    <main className="min-h-screen bg-zinc-50 text-zinc-950 px-4 py-10 sm:py-16">
      <section className="mx-auto max-w-xl rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm sm:p-8">
        <button type="button" onClick={backToEvent} className="inline-flex items-center gap-2 text-sm font-black text-cyan-700 hover:text-cyan-900"><ArrowLeft className="h-4 w-4" />  {tr("Back to tickets")}</button>
        <div className="mt-6 flex items-start gap-3"><div className="rounded-2xl bg-cyan-50 p-3 text-cyan-700"><Ticket className="h-6 w-6" /></div><div><p className="text-xs font-black uppercase tracking-[.18em] text-cyan-700">{tr("Secure checkout")}</p><h1 className="mt-1 text-3xl font-black tracking-tight text-zinc-950">{tr("Confirm your tickets")}</h1><p className="mt-2 text-sm text-zinc-600">{tr("Review your order before")} {subtotal > 0 ? tr("secure payment") : tr("claiming your free tickets")}.</p></div></div>
        <div className="mt-7 space-y-3 rounded-2xl bg-zinc-50 p-4">
          {cartItems.map((item, index) => <div key={`${item.ticketTypeId}-${index}`} className="flex justify-between gap-4 text-sm"><span className="text-zinc-700">{(item as CartItem & { wholeTable?: boolean }).wholeTable ? null : <strong>{item.quantity}× </strong>}{item.name}</span><strong className="whitespace-nowrap text-zinc-950">{subtotal === 0 ? tr("FREE") : formatMoney(item.price * item.quantity, item.currency || currency, tr.locale)}</strong></div>)}
          <div className="flex justify-between border-t border-zinc-200 pt-3 text-sm"><span className="text-zinc-600">{(() => {
            // Name what is booked: the table(s), the seats, or tickets.
            const lines = cartItems as Array<CartItem & { wholeTable?: boolean; table?: string }>;
            const tables = [...new Set(lines.filter((item) => item.wholeTable && item.table).map((item) => item.table as string))];
            const ar = tr.locale === "ar";
            if (tables.length && lines.every((item) => item.wholeTable)) return tables.join(", ");
            if (selectedSeatIds.length) return ar ? `${totalTickets} مقاعد` : `${totalTickets} ${totalTickets === 1 ? "seat" : "seats"}`;
            return `${tr("Tickets")} (${totalTickets})`;
          })()}</span><strong className="text-zinc-950">{subtotal === 0 ? tr("FREE") : formatMoney(subtotal, currency, tr.locale)}</strong></div>
          {discountAmount > 0 && <div className="flex justify-between text-sm text-emerald-700"><span>{tr("Promo code")} ({appliedPromo?.code})</span><strong>-{formatMoney(discountAmount, currency, tr.locale)}</strong></div>}
          {discountedSubtotal > 0 && <div className="flex justify-between text-sm"><span className="text-zinc-600">{tr("Service fee (10%)")}</span><strong className="text-zinc-950">{formatMoney(serviceFee, currency, tr.locale)}</strong></div>}
          <div className="flex justify-between border-t border-zinc-200 pt-3 text-lg font-black text-zinc-950"><span>{tr("Total")}</span><span>{total === 0 ? tr("FREE") : formatMoney(total, currency, tr.locale)}</span></div>
        </div>
        {serviceFee > 0 && <p className="mt-4 text-sm leading-6 text-zinc-600">{tr("Tickets are refundable only for qualifying significant event changes or where required by law. The service charge is excluded from approved refunds unless applicable law requires otherwise.")} <a href={tr.href("/refund-policy")} target="_blank" rel="noopener noreferrer" className="font-semibold text-cyan-700 underline underline-offset-2">{tr("Read the refund policy")}</a>.</p>}
        <div className="mt-5 rounded-xl border border-zinc-200 bg-white p-4">
          <label className="text-xs font-black uppercase tracking-wider text-zinc-600">{tr("Promo code")}</label>
          <div className="mt-2 flex gap-2">
            <input value={promoCode} onChange={(e) => { setPromoCode(e.target.value.toUpperCase()); setAppliedPromo(null); }} placeholder={tr("Enter code")} className="h-11 min-w-0 flex-1 rounded-lg border border-zinc-200 px-3 text-sm font-bold outline-none focus:border-cyan-500" />
            <button type="button" onClick={applyPromo} disabled={promoLoading || !promoCode.trim()} className="h-11 rounded-lg bg-zinc-900 px-4 text-sm font-black text-white disabled:opacity-50">{promoLoading ? tr("Checking…") : tr("Apply")}</button>
          </div>
          {appliedPromo && <p className="mt-2 text-sm font-bold text-emerald-700">{tr.locale === "ar" ? `تم تطبيق خصم ${appliedPromo.percentage}٪.` : `${appliedPromo.percentage}% discount applied.`}</p>}
        </div>
        {subtotal === 0 && <p className="mt-5 flex items-center gap-2 rounded-xl bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"><CheckCircle2 className="h-5 w-5 shrink-0" />  {tr("Free tickets are added directly to your account.")}</p>}
        {showPaymentChoice && (
          <fieldset className="mt-5 rounded-xl border border-zinc-200 bg-white p-4">
            <legend className="px-1 text-xs font-black uppercase tracking-wider text-zinc-600">{tr("Pay with")}</legend>
            <div className={`mt-1 grid gap-2 ${availableMethods.length > 1 ? "sm:grid-cols-2" : ""}`}>
              {paymentOptions.filter((option) => availableMethods.includes(option.value)).map((option) => (
                <label key={option.value} className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm transition ${effectivePaymentMethod === option.value ? "border-cyan-500 bg-cyan-50" : "border-zinc-200 hover:border-zinc-300"}`}>
                  <input type="radio" name="paymentMethod" value={option.value} checked={effectivePaymentMethod === option.value} onChange={() => setPaymentMethod(option.value)} className="mt-1 accent-cyan-600" />
                  <span><strong className="block text-zinc-950">{tr(option.label)}</strong><span className="text-zinc-500">{tr(option.hint)}</span></span>
                </label>
              ))}
            </div>
          </fieldset>
        )}
        {onlinePaymentUnavailable && <p role="status" className="mt-5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-800">{tr("Online payment isn't available yet.")}</p>}
        {checkoutError && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{tr(checkoutError)}</p>}
        <button type="button" disabled={submitting} onClick={submit} className="mt-6 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 px-5 font-black text-white shadow-lg shadow-cyan-500/20 transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60"><CreditCard className="h-5 w-5" />{submitting ? tr("Processing…") : total === 0 ? tr("Get free tickets") : tr("Continue to secure payment")}</button>
      </section>
    </main>
  );
}

export default function TicketCheckoutPage() {
  return <Suspense fallback={<main className="min-h-screen bg-zinc-50 text-zinc-950" />}><TicketCheckout /></Suspense>;
}
