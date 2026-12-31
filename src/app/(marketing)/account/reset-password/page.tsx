"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PASSWORD_HINT, passwordProblem } from "@/lib/password-rule";
import { usePublicCopy } from "@/lib/use-public-copy";
import { AuthCard, AuthMessage, authPrimaryButtonClass } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/auth/password-input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";

function ResetPasswordContent() {
  const tr = usePublicCopy();
  const [status, setStatus] = useState<"checking" | "ready" | "expired">("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (data.user) {
        setEmail(data.user.email ?? "");
        setStatus("ready");
      } else {
        setStatus("expired");
      }
    });
  }, []);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    if (password.length < 8) {
      setError(tr("Password must be at least 8 characters."));
      return;
    }
    if (password !== confirmPassword) {
      setError(tr("The two passwords do not match."));
      return;
    }
    setLoading(true);
    const supabase = createClient();
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      const text = updateError.message.toLowerCase();
      const weakPassword = passwordProblem(updateError);
      setError(
        text.includes("different from the old")
          ? tr("Please choose a password that is different from your old one.")
          : weakPassword ? tr(weakPassword) : updateError.message
      );
      setLoading(false);
      return;
    }
    // Sign out so the person signs in fresh with the new password everywhere.
    await supabase.auth.signOut();
    const target = new URL(tr.href("/account/login"), window.location.origin);
    target.searchParams.set("password_updated", "1");
    window.location.assign(`${target.pathname}${target.search}`);
  }

  if (status === "checking") {
    return (
      <AuthCard homeHref={tr.href("/")} title={tr("Choose a new password")}>
        <p className="mt-6 text-center text-sm text-slate-500 dark:text-white/60">{tr("Please wait...")}</p>
      </AuthCard>
    );
  }

  if (status === "expired") {
    return (
      <AuthCard
        homeHref={tr.href("/")}
        title={tr("This link has expired")}
        subtitle={tr("Reset links work once and only for a short time. Ask for a new one and open it on the same phone or computer.")}
      >
        <Button asChild className={`${authPrimaryButtonClass} mt-6`}>
          <Link href={tr.href("/account/forgot-password")}>{tr("Send me a new link")}</Link>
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
      title={tr("Choose a new password")}
      subtitle={email ? `${tr("For")} ${email}` : undefined}
    >
      <form onSubmit={handleSubmit} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-password">{tr("New password")}</Label>
          <PasswordInput
            id="new-password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            minLength={8}
            showLabel={tr("Show password")}
            hideLabel={tr("Hide password")}
          />
          <p className="text-xs text-slate-500 dark:text-white/50">{tr(PASSWORD_HINT)}</p>
        </div>
        <div className="space-y-2">
          <Label htmlFor="confirm-new-password">{tr("Confirm password")}</Label>
          <PasswordInput
            id="confirm-new-password"
            value={confirmPassword}
            onChange={setConfirmPassword}
            autoComplete="new-password"
            minLength={8}
            showLabel={tr("Show password")}
            hideLabel={tr("Hide password")}
          />
        </div>
        {error ? <AuthMessage tone="error">{error}</AuthMessage> : null}
        <Button type="submit" className={authPrimaryButtonClass} disabled={loading}>
          {loading ? tr("Please wait...") : tr("Save new password")}
        </Button>
      </form>
    </AuthCard>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-white dark:bg-transparent" />}>
      <ResetPasswordContent />
    </Suspense>
  );
}
