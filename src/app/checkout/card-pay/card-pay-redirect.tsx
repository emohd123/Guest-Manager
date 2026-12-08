"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CreditCard, XCircle } from "lucide-react";

type HostedCheckout = {
  configure: (config: { session: { id: string } }) => void;
  showPaymentPage: () => void;
};

declare global {
  interface Window {
    Checkout?: HostedCheckout;
  }
}

export default function CardPayRedirect({ gatewayUrl, sessionId }: { gatewayUrl: string | null; sessionId: string | null }) {
  const [error, setError] = useState<string | null>(
    !gatewayUrl ? "Card payments are not available right now." : !sessionId ? "This payment link is not valid. Please start checkout again." : null,
  );

  useEffect(() => {
    if (!gatewayUrl || !sessionId) return;
    let cancelled = false;
    const start = () => {
      if (cancelled) return;
      try {
        if (!window.Checkout) throw new Error("Checkout script not loaded");
        window.Checkout.configure({ session: { id: sessionId } });
        window.Checkout.showPaymentPage();
      } catch (err) {
        console.error("[card-pay] Could not open the payment page:", err);
        setError("The card payment page could not be opened. Please try again.");
      }
    };

    const src = `${gatewayUrl}/static/checkout/checkout.min.js`;
    const existing = document.querySelector<HTMLScriptElement>(`script[src="${src}"]`);
    if (existing && window.Checkout) {
      start();
      return () => {
        cancelled = true;
      };
    }
    const script = existing ?? document.createElement("script");
    script.src = src;
    script.async = true;
    script.addEventListener("load", start);
    script.addEventListener("error", () => setError("The card payment page could not be loaded. Please try again."));
    if (!existing) document.body.appendChild(script);
    return () => {
      cancelled = true;
      script.removeEventListener("load", start);
    };
  }, [gatewayUrl, sessionId]);

  return (
    <main className="min-h-screen bg-zinc-50 px-4 py-16">
      <section className="mx-auto max-w-xl rounded-3xl border border-zinc-200 bg-white p-7 text-center shadow-sm sm:p-9">
        <div className={`mx-auto flex h-14 w-14 items-center justify-center rounded-2xl ${error ? "bg-rose-50 text-rose-700" : "bg-cyan-50 text-cyan-700"}`}>
          {error ? <XCircle className="h-7 w-7" /> : <CreditCard className="h-7 w-7" />}
        </div>
        <p className="mt-5 text-xs font-black uppercase tracking-[.18em] text-cyan-700">Card payment</p>
        <h1 className="mt-1 text-3xl font-black tracking-tight text-zinc-950">
          {error ? "Payment not started" : "Opening secure payment…"}
        </h1>
        <p className="mt-3 text-sm text-zinc-600">
          {error ?? "You are being taken to the bank's secure page to pay with Visa or Mastercard."}
        </p>
        {error && (
          <div className="mt-7 flex justify-center">
            <Link href="/" className="rounded-xl bg-cyan-600 px-5 py-3 font-black text-white hover:bg-cyan-700">
              Back to iTicket
            </Link>
          </div>
        )}
      </section>
    </main>
  );
}
