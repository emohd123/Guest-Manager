"use client";

import { Suspense, use, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { format } from "date-fns";
import { arSA } from "date-fns/locale";
import { Calendar, CheckCircle2, Loader2, Mail, MapPin, Minus, Plus, Ticket } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { hasSignInCookie, loadSupabase } from "@/lib/supabase/lazy";
import { formatMoney } from "@/lib/marketplace";
import { eventLocalTime, parseDbTimestamp } from "@/lib/timezones";
import { readSeatsIoChartKey } from "@/lib/seatsio";
import { newWalkInKey, WalkInTicketQrs, type WalkInTicket } from "@/components/public/walk-in-ticket-qrs";

type PaymentMethod = "benefit" | "mpgs" | "card";

const MAX_TICKETS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const copy = {
  en: {
    walkIn: "Quick tickets",
    notFound: "This event is not available.",
    notFoundBody: "It may have ended or is not on sale right now.",
    choose: "1. Choose your tickets",
    details: "2. Where should we send them?",
    email: "Email",
    emailHint: "Your tickets (with the entry QR) arrive here.",
    name: "Your name (optional)",
    payWith: "3. Pay with",
    benefit: "BENEFIT debit card",
    card: "Visa / Mastercard",
    total: "Total",
    serviceFee: "Service fee (10%)",
    free: "FREE",
    soldOut: "Sold out",
    left: "left",
    pay: "Pay",
    getFree: "Get my free tickets",
    working: "Please wait…",
    noAccount: "No account needed.",
    pickTicket: "Choose at least one ticket.",
    badEmail: "Please type a valid email.",
    maxTickets: `Up to ${MAX_TICKETS} tickets per order.`,
    seatsTitle: "This event has a seating map",
    seatsBody: "Choose your seats on the event page.",
    openEvent: "Choose seats",
    noTickets: "No tickets are on sale right now.",
    payUnavailable: "Online payment isn't available right now. Please ask the staff at the door.",
    doneTitle: "You're in!",
    doneBody: "Your tickets were sent to",
    doneHint: "Show the QR code from the email at the door.",
    buyMore: "Buy more tickets",
    terms: "By continuing you accept the",
    termsLink: "terms",
    refunds: "refund policy",
    and: "and",
    failed: "Could not start the payment. Please try again.",
  },
  ar: {
    walkIn: "تذاكر سريعة",
    notFound: "هذه الفعالية غير متاحة.",
    notFoundBody: "ربما انتهت أو أن التذاكر غير معروضة للبيع الآن.",
    choose: "١. اختر تذاكرك",
    details: "٢. أين نرسل التذاكر؟",
    email: "البريد الإلكتروني",
    emailHint: "ستصلك التذاكر (مع رمز QR للدخول) هنا.",
    name: "اسمك (اختياري)",
    payWith: "٣. الدفع عبر",
    benefit: "بطاقة بنفت (خصم مباشر)",
    card: "فيزا / ماستركارد",
    total: "المجموع",
    serviceFee: "رسوم الخدمة (10%)",
    free: "مجاني",
    soldOut: "نفدت",
    left: "متبقية",
    pay: "ادفع",
    getFree: "احصل على تذاكري المجانية",
    working: "يرجى الانتظار…",
    noAccount: "لا حاجة لإنشاء حساب.",
    pickTicket: "اختر تذكرة واحدة على الأقل.",
    badEmail: "يرجى كتابة بريد إلكتروني صحيح.",
    maxTickets: `بحد أقصى ${MAX_TICKETS} تذاكر لكل طلب.`,
    seatsTitle: "هذه الفعالية لها خريطة مقاعد",
    seatsBody: "اختر مقاعدك من صفحة الفعالية.",
    openEvent: "اختر المقاعد",
    noTickets: "لا توجد تذاكر معروضة للبيع الآن.",
    payUnavailable: "الدفع الإلكتروني غير متاح حالياً. يرجى سؤال الموظفين عند الباب.",
    doneTitle: "تم الحجز!",
    doneBody: "أرسلنا تذاكرك إلى",
    doneHint: "اعرض رمز QR من البريد عند الباب.",
    buyMore: "شراء تذاكر أخرى",
    terms: "بالمتابعة فإنك توافق على",
    termsLink: "الشروط",
    refunds: "سياسة الاسترداد",
    and: "و",
    failed: "تعذر بدء الدفع. يرجى المحاولة مرة أخرى.",
  },
} as const;

function WalkInBuy({ companySlug, eventSlug }: { companySlug: string; eventSlug: string }) {
  const searchParams = useSearchParams();
  const router = useRouter();
  const locale = searchParams.get("locale") === "ar" ? "ar" : "en";
  const t = copy[locale];
  const withLocale = (path: string) => (locale === "ar" ? `${path}${path.includes("?") ? "&" : "?"}locale=ar` : path);

  const { data: event, isLoading: eventLoading } = trpc.events.getBySlug.useQuery({ companySlug, eventSlug });
  const { data: ticketTypes, isLoading: ticketsLoading } = trpc.ticketTypes.listPublic.useQuery(
    { eventId: event?.id as string },
    { enabled: !!event?.id },
  );

  const [quantities, setQuantities] = useState<Record<string, number>>({});
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [method, setMethod] = useState<PaymentMethod>("benefit");
  const [payments, setPayments] = useState<{ loaded: boolean; benefit: boolean; mpgs: boolean; stripe: boolean }>({ loaded: false, benefit: false, mpgs: false, stripe: false });
  const [hasSeatMap, setHasSeatMap] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doneEmail, setDoneEmail] = useState<string | null>(null);
  const [doneTickets, setDoneTickets] = useState<WalkInTicket[]>([]);

  useEffect(() => {
    // A signed-in visitor gets their email filled in; guests just type one.
    if (hasSignInCookie()) loadSupabase().then((supabase) => supabase.auth.getUser()).then(({ data }) => {
      if (data.user?.email) setEmail((current) => current || data.user!.email!);
    }).catch(() => undefined);
    fetch("/api/payments/benefit/status")
      .then((response) => (response.ok ? response.json() : {}))
      .then((result: { enabled?: boolean; mpgsEnabled?: boolean; stripeEnabled?: boolean }) =>
        setPayments({ loaded: true, benefit: Boolean(result.enabled), mpgs: Boolean(result.mpgsEnabled), stripe: Boolean(result.stripeEnabled) }))
      .catch(() => setPayments((current) => ({ ...current, loaded: true })));
  }, []);

  useEffect(() => {
    if (!event?.id) return;
    fetch(`/api/events/${event.id}/seating`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        const plan = payload?.plan;
        const seats = (plan?.sections ?? []).reduce((sum: number, section: any) =>
          sum + (section.rows ?? []).reduce((rowSum: number, row: any) => rowSum + (row.seats?.length ?? 0), 0), 0);
        const usesSeatsIo = Boolean(readSeatsIoChartKey(event.settings) && process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY);
        setHasSeatMap(Boolean((plan?.enabled && plan.sections?.length && seats > 0) || usesSeatsIo));
      })
      .catch(() => undefined);
  }, [event?.id, event?.settings]);

  const now = Date.now();
  const onSale = useMemo(() => (ticketTypes ?? []).filter((ticket) => {
    const starts = ticket.saleStartsAt ? parseDbTimestamp(ticket.saleStartsAt).getTime() : null;
    const ends = ticket.saleEndsAt ? parseDbTimestamp(ticket.saleEndsAt).getTime() : null;
    return (starts === null || starts <= now) && (ends === null || ends >= now);
  }), [ticketTypes, now]);

  const settings = (event?.settings ?? {}) as { publicPage?: { isPaidEvent?: boolean } };
  const isPaidEvent = onSale.some((ticket) => Number(ticket.price ?? 0) > 0) || settings.publicPage?.isPaidEvent === true;
  const lines = onSale
    .map((ticket) => ({ ticket, quantity: quantities[ticket.id] ?? 0, price: isPaidEvent ? Number(ticket.price ?? 0) : 0 }))
    .filter((line) => line.quantity > 0);
  const count = lines.reduce((sum, line) => sum + line.quantity, 0);
  const currency = (onSale[0]?.currency ?? "BHD").toUpperCase();
  const subtotal = lines.reduce((sum, line) => sum + line.price * line.quantity, 0);
  const fee = subtotal > 0 ? subtotal * 0.1 : 0;
  const total = subtotal + fee;
  const isBhd = currency === "BHD";
  const methods: PaymentMethod[] = [
    ...(payments.benefit && isBhd ? ["benefit" as const] : []),
    ...(payments.mpgs && isBhd ? ["mpgs" as const] : payments.stripe ? ["card" as const] : []),
  ];
  const chosenMethod = methods.includes(method) ? method : methods[0];
  const paidButUnavailable = isPaidEvent && payments.loaded && methods.length === 0;

  const remainingFor = (ticket: (typeof onSale)[number]) =>
    ticket.quantityTotal === null || ticket.quantityTotal === undefined
      ? MAX_TICKETS
      : Math.max(0, ticket.quantityTotal - (ticket.quantitySold ?? 0));

  const change = (ticketId: string, delta: number, max: number) => {
    setError(null);
    setQuantities((current) => {
      const next = Math.max(0, Math.min(max, (current[ticketId] ?? 0) + delta));
      const others = Object.entries(current).reduce((sum, [id, qty]) => (id === ticketId ? sum : sum + qty), 0);
      if (others + next > MAX_TICKETS) {
        setError(t.maxTickets);
        return current;
      }
      return { ...current, [ticketId]: next };
    });
  };

  const submit = async () => {
    if (submitting || !event) return;
    if (!count) return setError(t.pickTicket);
    const cleanEmail = email.trim();
    if (!EMAIL_PATTERN.test(cleanEmail)) return setError(t.badEmail);
    setError(null);
    setSubmitting(true);
    try {
      const supabase = await loadSupabase();
      const { data: sessionData } = await supabase.auth.getSession();
      const token = sessionData.session?.access_token;
      const response = await fetch("/api/orders", {
        method: "POST",
        headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({
          walkIn: true,
          walkInKey: newWalkInKey(),
          companySlug,
          eventSlug,
          attendeeEmail: cleanEmail,
          attendeeName: name.trim() || undefined,
          cartItems: lines.map((line) => ({
            ticketTypeId: line.ticket.id,
            name: line.ticket.name,
            price: line.price,
            currency: line.ticket.currency ?? "BHD",
            quantity: line.quantity,
          })),
          paymentMethod: total > 0 ? chosenMethod : undefined,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error ?? t.failed);
      if (result.checkoutUrl) {
        window.location.assign(result.checkoutUrl);
        return;
      }
      if (result.success) {
        setDoneEmail(cleanEmail);
        setDoneTickets(Array.isArray(result.tickets) ? result.tickets : []);
        setQuantities({});
        window.scrollTo({ top: 0, behavior: "smooth" });
        return;
      }
      throw new Error(t.failed);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : t.failed);
    } finally {
      setSubmitting(false);
    }
  };

  const dir = locale === "ar" ? "rtl" : "ltr";
  const shell = (children: React.ReactNode) => (
    <main dir={dir} className="min-h-screen bg-zinc-50 px-4 pb-16 pt-6">
      <div className="mx-auto max-w-md">
        <div className="mb-5 flex items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/iticket-logo.png" alt="iTicket" className="h-8 w-auto" />
          <button
            type="button"
            onClick={() => {
              const params = new URLSearchParams(searchParams.toString());
              if (locale === "ar") params.delete("locale"); else params.set("locale", "ar");
              router.replace(`?${params.toString()}`);
            }}
            className="rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-black text-zinc-700"
          >
            {locale === "ar" ? "English" : "عربي"}
          </button>
        </div>
        {children}
      </div>
    </main>
  );

  if (eventLoading || (event && ticketsLoading)) {
    return shell(<div className="flex justify-center py-24"><Loader2 className="h-8 w-8 animate-spin text-cyan-600" /></div>);
  }

  if (!event) {
    return shell(
      <section className="rounded-3xl border border-zinc-200 bg-white p-7 text-center shadow-sm">
        <Ticket className="mx-auto h-10 w-10 text-cyan-600" />
        <h1 className="mt-4 text-2xl font-black text-zinc-950">{t.notFound}</h1>
        <p className="mt-2 text-sm text-zinc-600">{t.notFoundBody}</p>
      </section>,
    );
  }

  const title = (locale === "ar" && (event.settings as any)?.publicPage?.ar?.headline) || event.title;
  const startsAt = eventLocalTime(event.startsAt, event.timezone);
  const venue = (event.settings as any)?.publicPage?.venueName || (event.settings as any)?.publicPage?.locationText || "";
  const eventPage = withLocale(`/e/${companySlug}/${eventSlug}`);

  const header = (
    <section className="overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-sm">
      {event.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={event.coverImageUrl} alt="" className="h-40 w-full object-cover" />
      )}
      <div className="p-5">
        <p className="text-xs font-black uppercase tracking-[.18em] text-cyan-700">{t.walkIn}</p>
        <h1 className="mt-1 text-2xl font-black leading-tight tracking-tight text-zinc-950">{title}</h1>
        <div className="mt-3 space-y-1.5 text-sm text-zinc-600">
          <p className="flex items-center gap-2"><Calendar className="h-4 w-4 shrink-0 text-cyan-600" />{format(startsAt, "EEE d MMM · h:mm a", { locale: locale === "ar" ? arSA : undefined })}</p>
          {venue && <p className="flex items-center gap-2"><MapPin className="h-4 w-4 shrink-0 text-cyan-600" />{venue}</p>}
        </div>
      </div>
    </section>
  );

  if (doneEmail) {
    return shell(
      <>
        {header}
        <section className="mt-4 rounded-3xl border border-emerald-200 bg-white p-7 text-center shadow-sm">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700"><CheckCircle2 className="h-7 w-7" /></div>
          <h2 className="mt-4 text-2xl font-black text-zinc-950">{t.doneTitle}</h2>
          <p className="mt-2 text-sm text-zinc-600">{t.doneBody} <strong className="text-zinc-950">{doneEmail}</strong></p>
          {doneTickets.length === 0 && <p className="mt-1 text-sm text-zinc-600">{t.doneHint}</p>}
          <WalkInTicketQrs tickets={doneTickets} locale={locale} />
          <button type="button" onClick={() => { setDoneEmail(null); setDoneTickets([]); }} className="mt-6 h-12 w-full rounded-xl border border-zinc-200 font-black text-zinc-800">{t.buyMore}</button>
        </section>
      </>,
    );
  }

  if (hasSeatMap) {
    return shell(
      <>
        {header}
        <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-6 text-center shadow-sm">
          <h2 className="text-lg font-black text-zinc-950">{t.seatsTitle}</h2>
          <p className="mt-1 text-sm text-zinc-600">{t.seatsBody}</p>
          <Link href={eventPage} className="mt-5 flex h-12 items-center justify-center rounded-xl bg-cyan-600 font-black text-white">{t.openEvent}</Link>
        </section>
      </>,
    );
  }

  return shell(
    <>
      {header}

      <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-black text-zinc-950">{t.choose}</h2>
        {onSale.length === 0 && <p className="mt-3 text-sm text-zinc-600">{t.noTickets}</p>}
        <div className="mt-3 divide-y divide-zinc-100">
          {onSale.map((ticket) => {
            const remaining = remainingFor(ticket);
            const max = Math.min(remaining, ticket.maxPerOrder ?? MAX_TICKETS, MAX_TICKETS);
            const quantity = quantities[ticket.id] ?? 0;
            const price = isPaidEvent ? Number(ticket.price ?? 0) : 0;
            return (
              <div key={ticket.id} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-black text-zinc-950">{ticket.name}</p>
                  <p className="text-sm font-bold text-cyan-700">{price > 0 ? formatMoney(price, ticket.currency ?? currency, locale) : t.free}</p>
                  {remaining === 0 ? (
                    <p className="text-xs font-bold text-rose-600">{t.soldOut}</p>
                  ) : ticket.quantityTotal != null && remaining <= 20 ? (
                    <p className="text-xs text-zinc-500">{remaining} {t.left}</p>
                  ) : null}
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <button type="button" aria-label="-" disabled={quantity === 0} onClick={() => change(ticket.id, -1, max)} className="flex h-10 w-10 items-center justify-center rounded-full border border-zinc-200 text-zinc-800 disabled:opacity-30"><Minus className="h-4 w-4" /></button>
                  <span className="w-6 text-center text-lg font-black tabular-nums text-zinc-950">{quantity}</span>
                  <button type="button" aria-label="+" disabled={remaining === 0 || quantity >= max} onClick={() => change(ticket.id, 1, max)} className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-600 text-white disabled:opacity-30"><Plus className="h-4 w-4" /></button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
        <h2 className="text-sm font-black text-zinc-950">{t.details}</h2>
        <label className="mt-3 block text-xs font-black uppercase tracking-wider text-zinc-600" htmlFor="walkin-email">{t.email}</label>
        <div className="relative mt-1">
          <Mail className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400 ltr:left-3 rtl:right-3" />
          <input id="walkin-email" type="email" inputMode="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => { setEmail(e.target.value); setError(null); }} placeholder="name@email.com" className="h-12 w-full rounded-xl border border-zinc-200 px-10 text-base outline-none focus:border-cyan-500" />
        </div>
        <p className="mt-1 text-xs text-zinc-500">{t.emailHint} {t.noAccount}</p>
        <label className="mt-4 block text-xs font-black uppercase tracking-wider text-zinc-600" htmlFor="walkin-name">{t.name}</label>
        <input id="walkin-name" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-12 w-full rounded-xl border border-zinc-200 px-3 text-base outline-none focus:border-cyan-500" />
      </section>

      {total > 0 && methods.length > 1 && (
        <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-black text-zinc-950">{t.payWith}</h2>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {methods.map((option) => (
              <button key={option} type="button" onClick={() => setMethod(option)} className={`rounded-xl border p-3 text-sm font-black ${chosenMethod === option ? "border-cyan-500 bg-cyan-50 text-cyan-800" : "border-zinc-200 text-zinc-700"}`}>
                {option === "benefit" ? t.benefit : t.card}
              </button>
            ))}
          </div>
        </section>
      )}

      <section className="mt-4 rounded-3xl border border-zinc-200 bg-white p-5 shadow-sm">
        {subtotal > 0 && (
          <div className="mb-2 flex justify-between text-sm text-zinc-600"><span>{t.serviceFee}</span><span>{formatMoney(fee, currency, locale)}</span></div>
        )}
        <div className="flex justify-between text-lg font-black text-zinc-950"><span>{t.total}</span><span>{count === 0 ? "—" : total === 0 ? t.free : formatMoney(total, currency, locale)}</span></div>
        {paidButUnavailable && <p role="status" className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800">{t.payUnavailable}</p>}
        {error && <p role="alert" className="mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm font-semibold text-red-800">{error}</p>}
        <button type="button" onClick={submit} disabled={submitting || count === 0 || (total > 0 && !chosenMethod)} className="mt-4 flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-cyan-600 text-base font-black text-white shadow-lg shadow-cyan-500/20 disabled:opacity-50">
          {submitting ? <><Loader2 className="h-5 w-5 animate-spin" />{t.working}</> : total > 0 ? `${t.pay} ${formatMoney(total, currency, locale)}` : isPaidEvent ? t.pay : t.getFree}
        </button>
        <p className="mt-3 text-center text-xs text-zinc-500">
          {t.terms} <a href={withLocale("/terms-of-service")} target="_blank" rel="noopener noreferrer" className="underline">{t.termsLink}</a> {t.and} <a href={withLocale("/refund-policy")} target="_blank" rel="noopener noreferrer" className="underline">{t.refunds}</a>.
        </p>
      </section>
    </>,
  );
}

export default function WalkInPage({ params }: { params: Promise<{ companySlug: string; eventSlug: string }> }) {
  const { companySlug, eventSlug } = use(params);
  return (
    <Suspense fallback={<main className="min-h-screen bg-zinc-50" />}>
      <WalkInBuy companySlug={companySlug} eventSlug={eventSlug} />
    </Suspense>
  );
}
