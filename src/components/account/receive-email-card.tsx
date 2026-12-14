"use client";

import { useState } from "react";
import { Loader2, Mail } from "lucide-react";
import { usePublicCopy } from "@/lib/use-public-copy";

async function call(method: "POST" | "DELETE", body?: Record<string, string>) {
  const response = await fetch("/api/account/receive-email", { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? "Something went wrong. Please try again.");
  return data;
}

/**
 * "Email for receiving tickets". Shown to people whose account email is a
 * private Apple address, so friends can send them tickets at their real email.
 */
export function ReceiveEmailCard({ accountEmail, receiveEmail, onChanged }: { accountEmail: string; receiveEmail: string | null; onChanged: () => void }) {
  const tr = usePublicCopy();
  const [step, setStep] = useState<"view" | "email" | "code">("view");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try { await action(); } catch (err) { setError(err instanceof Error ? err.message : String(err)); } finally { setBusy(false); }
  };

  return (
    <div className="mt-8 rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
      <div className="flex items-start gap-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700"><Mail className="h-5 w-5" /></span>
        <div className="min-w-0 flex-1">
          <p className="text-lg font-black">{tr("Email for receiving tickets")}</p>
          <p className="mt-1 text-sm text-slate-600">
            {tr("You signed in with Apple and chose to hide your email, so your account uses a private Apple address. Add your real email so friends can send you tickets.")}
          </p>
          <p className="mt-2 break-all text-xs text-slate-500">{tr("Account email")}: <span dir="ltr">{accountEmail}</span></p>

          {step === "view" ? (
            receiveEmail ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <p className="break-all font-black" dir="ltr">{receiveEmail}</p>
                <span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-black text-emerald-700">{tr("Confirmed")}</span>
                <button type="button" onClick={() => { setStep("email"); setEmail(""); }} className="text-sm font-black text-cyan-700">{tr("Change")}</button>
                <button type="button" disabled={busy} onClick={() => void run(async () => { await call("DELETE"); onChanged(); })} className="text-sm font-black text-slate-500">{tr("Remove")}</button>
              </div>
            ) : (
              <button type="button" onClick={() => setStep("email")} className="mt-4 inline-flex h-11 items-center rounded-full bg-slate-950 px-5 text-sm font-black text-white">{tr("Add your email")}</button>
            )
          ) : null}

          {step === "email" ? (
            <form className="mt-4 flex flex-wrap gap-3" onSubmit={(event) => { event.preventDefault(); void run(async () => {
              // A code already on its way (asked again within a minute): just go to the code box.
              try { await call("POST", { email }); } catch (err) { if (!(err instanceof Error && /just sent a code/i.test(err.message))) throw err; }
              setCode(""); setStep("code");
            }); }}>
              <input type="email" dir="ltr" required autoFocus value={email} onChange={(event) => setEmail(event.target.value)} placeholder="name@example.com" className="h-11 min-w-0 flex-1 rounded-2xl border border-slate-300 px-4 outline-none focus:border-cyan-500" />
              <button type="submit" disabled={busy} className="inline-flex h-11 items-center gap-2 rounded-full bg-slate-950 px-5 text-sm font-black text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{tr("Send code")}</button>
              <button type="button" onClick={() => { setStep("view"); setError(""); }} className="h-11 px-2 text-sm font-black text-slate-500">{tr("Cancel")}</button>
            </form>
          ) : null}

          {step === "code" ? (
            <form className="mt-4 space-y-3" onSubmit={(event) => { event.preventDefault(); void run(async () => { await call("POST", { code }); setStep("view"); onChanged(); }); }}>
              <p className="text-sm text-slate-600">{tr("We sent a 6-digit code to")} <strong dir="ltr">{email}</strong></p>
              <div className="flex flex-wrap gap-3">
                <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required autoFocus value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))} placeholder="123456" className="h-11 w-36 rounded-2xl border border-slate-300 px-4 text-center font-mono text-lg tracking-[0.3em] outline-none focus:border-cyan-500" />
                <button type="submit" disabled={busy || code.length !== 6} className="inline-flex h-11 items-center gap-2 rounded-full bg-cyan-600 px-5 text-sm font-black text-white disabled:opacity-50">{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}{tr("Confirm")}</button>
                <button type="button" disabled={busy} onClick={() => void run(async () => { await call("POST", { email }); })} className="h-11 px-2 text-sm font-black text-cyan-700">{tr("Send a new code")}</button>
              </div>
            </form>
          ) : null}

          {error ? <p className="mt-3 rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{tr(error)}</p> : null}
        </div>
      </div>
    </div>
  );
}
