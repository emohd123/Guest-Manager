"use client";

import { usePublicCopy } from "@/lib/use-public-copy";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BadgeCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AuthCard, AuthMessage, authInputClass, authPrimaryButtonClass } from "@/components/auth/auth-card";
import { PasswordInput } from "@/components/auth/password-input";
import { cn } from "@/lib/utils";
import { PASSWORD_HINT, passwordProblem } from "@/lib/password-rule";
import { sanitizeRedirect } from "@/lib/safe-redirect";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { isPlausiblePhone, splitPhone } from "@/lib/countries";
import { Label } from "@/components/ui/label";

function BuyerLoginPageContent() {
  const tr = usePublicCopy();
  const searchParams = useSearchParams();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [phoneCountry, setPhoneCountry] = useState("BH");
  const [nationality, setNationality] = useState("");
  const [mode, setMode] = useState<"login" | "signup">(searchParams.get("mode") === "signup" ? "signup" : "login");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<"info" | "error" | "success">("info");
  const postLoginRedirect = tr.href(sanitizeRedirect(searchParams.get("redirectTo")) ?? "/account");

  useEffect(() => {
    createClient().auth.getUser().then(({ data }) => {
      const user = data.user;
      if (user) {
        const redirectTo = sanitizeRedirect(searchParams.get("redirectTo"));
        if (redirectTo) {
          window.location.replace(redirectTo);
          return;
        }
        setEmail(user.email ?? "");
      }
    });
  }, [searchParams]);

  function showMessage(text: string, tone: "info" | "error" | "success" = "error") {
    setMessage(text);
    setMessageTone(tone);
  }

  async function handleEmailAuth(event: React.FormEvent) {
    event.preventDefault();
    setMessage("");
    if (mode === "signup" && !isPlausiblePhone(splitPhone(phone, phoneCountry).number)) {
      showMessage(tr("Enter a valid mobile number."));
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      showMessage(tr("The two passwords do not match."));
      return;
    }
    setLoading(true);
    const supabase = createClient();

    const result =
      mode === "login"
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({
            email,
            password,
            options: {
              data: {
                name: name || email.split("@")[0],
                phone,
                mobile: phone,
                mobileCountry: phoneCountry,
                nationality,
                role: "visitor",
              },
              emailRedirectTo: `${window.location.origin}/auth/callback?redirectTo=${encodeURIComponent(postLoginRedirect)}`,
            },
          });

    if (result.error) {
      showMessage(friendlyAuthError(result.error, tr));
      setLoading(false);
      return;
    }

    if (mode === "signup" && !result.data.session) {
      showMessage(tr("Check your email to confirm your account, then sign in here."), "success");
      setLoading(false);
      return;
    }

    window.location.assign(postLoginRedirect);
  }

  // Google and Facebook block sign-in inside embedded app WebViews
  // ("disallowed_useragent"). Inside the iTicket Android app we hand the
  // provider URL to the app, which opens it in a secure Chrome Custom Tab and
  // returns the one-time code to /auth/callback in this WebView.
  function getAppBridge() {
    if (typeof window === "undefined") return null;
    const bridge = (window as unknown as { ReactNativeWebView?: { postMessage: (data: string) => void } })
      .ReactNativeWebView;
    return bridge && /iTicketApp\//.test(window.navigator.userAgent) ? bridge : null;
  }

  function isOutdatedAppWebView() {
    if (typeof window === "undefined") return false;
    // Older app builds load the site with ?mobile_app=1 in a plain Android WebView.
    return !getAppBridge() && /; wv\)/.test(window.navigator.userAgent);
  }

  async function handleOAuth(provider: "google" | "facebook") {
    setLoading(true);
    setMessage("");

    if (isOutdatedAppWebView()) {
      showMessage(
        tr("Please update the iTicket app from Google Play to sign in with Google or Facebook, or use your email below.")
      );
      setLoading(false);
      return;
    }

    const supabase = createClient();
    const appBridge = getAppBridge();

    if (appBridge) {
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider,
        options: { redirectTo: "eventshub://auth", skipBrowserRedirect: true },
      });
      if (error || !data?.url) {
        showMessage(error?.message ?? tr("Could not start sign-in. Please try again."));
        setLoading(false);
        return;
      }
      appBridge.postMessage(JSON.stringify({ type: "iticket:oauth", url: data.url, next: postLoginRedirect }));
      return;
    }

    if (provider === "google") {
      // Google sign-in through iTicket's own address, so Google's screen names
      // iticket.info instead of the Supabase project address.
      const start = new URL("/auth/google/start", window.location.origin);
      start.searchParams.set("redirectTo", postLoginRedirect);
      start.searchParams.set("locale", tr.locale);
      window.location.assign(start.toString());
      return;
    }

    const { error } = await supabase.auth.signInWithOAuth({
      provider,
      options: {
        redirectTo: `${window.location.origin}/auth/callback?redirectTo=${encodeURIComponent(postLoginRedirect)}`,
      },
    });
    if (error) {
      showMessage(error.message);
      setLoading(false);
    }
  }

  useEffect(() => {
    // The app tells us when the user closed the sign-in tab without finishing.
    const reset = () => setLoading(false);
    window.addEventListener("iticket:oauth-cancelled", reset);
    return () => window.removeEventListener("iticket:oauth-cancelled", reset);
  }, []);

  const oauthError = searchParams.get("oauth_error") || searchParams.get("error");
  const oauthErrorMessage = oauthError
    ? oauthError === "auth_callback_error"
      ? tr("Sign-in did not finish. Please try again.")
      : oauthError
    : "";
  const passwordUpdated = searchParams.get("password_updated") === "1";
  const displayMessage =
    message || oauthErrorMessage || (passwordUpdated ? tr("Your password was changed. Sign in with your new password.") : "");
  const displayTone = message ? messageTone : oauthErrorMessage ? "error" : "success";

  const isSignup = mode === "signup";
  const forgotHref = tr.href(email ? `/account/forgot-password?email=${encodeURIComponent(email)}` : "/account/forgot-password");

  return (
    <AuthCard
      homeHref={tr.href("/")}
      title={isSignup ? tr("Create buyer account") : tr("Open your tickets")}
      subtitle={tr("Use the same email you used at checkout to see your orders, QR tickets, favorites, and event updates.")}
    >
      <div role="tablist" aria-label={tr("Account")} className="mt-6 grid grid-cols-2 gap-1 rounded-2xl bg-slate-100 p-1 dark:bg-white/10">
        {(["login", "signup"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={mode === tab}
            onClick={() => {
              setMode(tab);
              setMessage("");
              setConfirmPassword("");
            }}
            className={cn(
              "h-11 rounded-xl text-sm font-black transition-colors",
              mode === tab
                ? "bg-white text-slate-900 shadow-sm dark:bg-white/15 dark:text-white"
                : "text-slate-500 hover:text-slate-900 dark:text-white/60 dark:hover:text-white"
            )}
          >
            {tab === "login" ? tr("Sign in") : tr("Create account")}
          </button>
        ))}
      </div>

      <form onSubmit={handleEmailAuth} className="mt-6 space-y-4">
        {isSignup ? (
          <>
            <div className="space-y-2">
              <Label htmlFor="name">{tr("Full name")}</Label>
              <Input id="name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required className={authInputClass} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="phone">{tr("Mobile number")}</Label>
              <PhoneInput id="phone" value={phone} country={phoneCountry} onChange={setPhone} onCountry={setPhoneCountry} locale={tr.locale} required inputClassName="h-12 rounded-2xl border-slate-200 bg-slate-50 text-base dark:border-white/10 dark:bg-white/5 dark:text-white" />
            </div>
            <div className="space-y-2">
              <Label htmlFor="nationality">{tr("Nationality")}</Label>
              <Input id="nationality" value={nationality} onChange={(event) => setNationality(event.target.value)} autoComplete="country-name" required className={authInputClass} />
            </div>
          </>
        ) : null}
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
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <Label htmlFor="password">{tr("Password")}</Label>
            {!isSignup ? (
              <Link href={forgotHref} className="text-sm font-bold text-blue-600 hover:underline dark:text-blue-400">
                {tr("Forgot password?")}
              </Link>
            ) : null}
          </div>
          <PasswordInput
            id="password"
            value={password}
            onChange={setPassword}
            autoComplete={isSignup ? "new-password" : "current-password"}
            minLength={isSignup ? 8 : 6}
            showLabel={tr("Show password")}
            hideLabel={tr("Hide password")}
          />
          {isSignup ? (
            <p className="text-xs text-slate-500 dark:text-white/50">{tr(PASSWORD_HINT)}</p>
          ) : null}
        </div>
        {isSignup ? (
          <div className="space-y-2">
            <Label htmlFor="confirm-password">{tr("Confirm password")}</Label>
            <PasswordInput
              id="confirm-password"
              value={confirmPassword}
              onChange={setConfirmPassword}
              autoComplete="new-password"
              minLength={8}
              showLabel={tr("Show password")}
              hideLabel={tr("Hide password")}
            />
          </div>
        ) : null}
        {displayMessage ? <AuthMessage tone={displayTone}>{displayMessage}</AuthMessage> : null}
        <Button type="submit" className={authPrimaryButtonClass} disabled={loading}>
          {loading ? tr("Please wait...") : isSignup ? tr("Create account") : tr("Sign in")}
        </Button>
      </form>

      <div className="my-6 flex items-center gap-3 text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-white/50">
        <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
        {tr("or")}
        <span className="h-px flex-1 bg-slate-200 dark:bg-white/10" />
      </div>

      <div className="space-y-3">
        <Button
          type="button"
          variant="outline"
          className="h-12 w-full gap-3 rounded-2xl border-slate-200 bg-white text-base font-bold text-slate-900 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
          onClick={() => handleOAuth("google")}
          disabled={loading}
        >
          <GoogleIcon />
          {tr("Continue with Google")}
        </Button>
        <Button
          type="button"
          className="h-12 w-full gap-3 rounded-2xl bg-[#1877F2] text-base font-bold text-white hover:bg-[#166fe5]"
          onClick={() => handleOAuth("facebook")}
          disabled={loading}
        >
          <FacebookIcon />
          {tr("Continue with Facebook")}
        </Button>
      </div>

      <div className="mt-6 border-t border-slate-100 pt-5 text-center dark:border-white/10">
        <Link
          href={tr.href("/staff-access")}
          className="inline-flex items-center gap-2 text-sm font-black text-cyan-800 hover:underline dark:text-cyan-300"
        >
          <BadgeCheck className="h-4 w-4" />
          {tr("Staff Access / Check-in")}
        </Link>
        <p className="mt-1 text-xs text-slate-500 dark:text-white/50">
          {tr("For event staff. Use the access code and PIN shared by the organiser.")}
        </p>
      </div>
    </AuthCard>
  );
}

function GoogleIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5">
      <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1z" />
      <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84A11 11 0 0 0 12 23z" />
      <path fill="#FBBC05" d="M5.84 14.1A6.6 6.6 0 0 1 5.5 12c0-.73.13-1.44.34-2.1V7.07H2.18A11 11 0 0 0 1 12c0 1.77.42 3.45 1.18 4.93l3.66-2.84z" />
      <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" />
    </svg>
  );
}

function FacebookIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="currentColor">
      <path d="M24 12.07C24 5.41 18.63 0 12 0S0 5.4 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.8-4.7 4.54-4.7 1.31 0 2.68.24 2.68.24v2.97h-1.5c-1.5 0-1.96.93-1.96 1.89v2.26h3.33l-.53 3.5h-2.8V24C19.62 23.1 24 18.1 24 12.07z" />
    </svg>
  );
}

/** Turns Supabase's English error codes into short, friendly sentences. */
function friendlyAuthError(error: { message: string; code?: string }, tr: (text: string) => string) {
  const raw = error.message;
  const text = raw.toLowerCase();
  if (text.includes("invalid login credentials")) return tr("Wrong email or password. Try again, or tap Forgot password?");
  if (text.includes("email not confirmed")) return tr("Please confirm your email first. Check your inbox for the link we sent.");
  if (text.includes("already registered") || text.includes("already been registered")) {
    return tr("This email already has an account. Sign in instead, or reset your password.");
  }
  if (text.includes("rate limit") || text.includes("too many")) return tr("Too many attempts. Please wait a few minutes and try again.");
  const weakPassword = passwordProblem(error);
  if (weakPassword) return tr(weakPassword);
  return raw;
}

export default function BuyerLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-background" />}>
      <BuyerLoginPageContent />
    </Suspense>
  );
}

