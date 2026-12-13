"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MailCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { usePublicCopy } from "@/lib/use-public-copy";
import { AuthCard, AuthMessage, authInputClass, authPrimaryButtonClass } from "@/components/auth/auth-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function ForgotPasswordContent() {
  const tr = usePublicCopy();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState(searchParams.get("email") ?? "");
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleReset(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");

    const next = tr.href("/account/reset-password");
    const { error: resetError } = await createClient().auth.resetPasswordForEmail(email.trim(), {
      redirectTo: `${window.location.origin}/auth/callback?redirectTo=${encodeURIComponent(next)}`,
    });

    setLoading(false);
    if (resetError) {
      const text = resetError.message.toLowerCase();
      setError(
        text.includes("rate limit") || text.includes("seconds")
          ? tr("Too many attempts. Please wait a few minutes and try again.")
          : resetError.message
      );
      return;
    }
    setSent(true);
  }

  if (sent) {
    return (
      <AuthCard homeHref={tr.href("/")} title={tr("Check your email")}>
        <div className="mt-6 flex flex-col items-center text-center">
          <span className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
            <MailCheck className="h-7 w-7" />
          </span>
          <p className="mt-4 text-sm leading-6 text-slate-600 dark:text-white/70">
            {tr("If an account exists for this email, we sent a link to reset your password:")}
          </p>
          <p className="mt-1 break-all font-black">{email}</p>
          <p className="mt-4 text-xs leading-5 text-slate-500 dark:text-white/50">
            {tr("Open the link on this phone or computer. It can take a minute to arrive, so check your spam folder too.")}
          </p>
        </div>
        <Button type="button" variant="outline" className="mt-6 h-12 w-full rounded-2xl font-bold" onClick={() => setSent(false)}>
          {tr("Send it again")}
        </Button>
        <Link href={tr.href("/account/login")} className="mt-4 block text-center text-sm font-bold text-blue-600 hover:underline dark:text-blue-400">
          {tr("Back to sign in")}
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      homeHref={tr.href("/")}
      title={tr("Forgot your password?")}
      subtitle={tr("Enter the email you use for iTicket and we will send you a link to choose a new password.")}
    >
      <form onSubmit={handleReset} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="email">{tr("Email")}</Label>
          <Input
            id="email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            placeholder="you@example.com"
            required
            className={authInputClass}
          />
        </div>
        {error ? <AuthMessage tone="error">{error}</AuthMessage> : null}
        <Button type="submit" className={authPrimaryButtonClass} disabled={loading}>
          {loading ? tr("Please wait...") : tr("Send reset link")}
        </Button>
      </form>
      <Link href={tr.href("/account/login")} className="mt-6 block text-center text-sm font-bold text-blue-600 hover:underline dark:text-blue-400">
        {tr("Back to sign in")}
      </Link>
    </AuthCard>
  );
}

export default function ForgotPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white dark:bg-transparent" />}>
      <ForgotPasswordContent />
    </Suspense>
  );
}
