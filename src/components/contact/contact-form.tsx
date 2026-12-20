"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CheckCircle2, Loader2, Send } from "lucide-react";
import {
  AuthMessage,
  authInputClass,
  authPrimaryButtonClass,
} from "@/components/auth/auth-card";
import { usePublicCopy } from "@/lib/use-public-copy";

const emptyForm = {
  name: "",
  email: "",
  phone: "",
  company: "",
  message: "",
  website: "",
};

/** Contact / quote form. Sends to /api/contact, which emails the iTicket inbox. */
export function ContactForm({
  service,
  title,
  subtitle,
}: {
  service?: string;
  title?: string;
  subtitle?: string;
}) {
  const tr = usePublicCopy();
  const [form, setForm] = useState(emptyForm);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");

  const set =
    (key: keyof typeof emptyForm) =>
    (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setForm((current) => ({ ...current, [key]: event.target.value }));

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSending(true);
    setError("");
    try {
      const response = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, service }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(
          data.error ??
            "We couldn't send your message right now. Please email or call us instead.",
        );
      setSent(true);
      setForm(emptyForm);
    } catch (err) {
      setError(
        tr(
          err instanceof Error
            ? err.message
            : "We couldn't send your message right now. Please email or call us instead.",
        ),
      );
    } finally {
      setSending(false);
    }
  }

  const labelClass = "text-sm font-bold text-slate-700 dark:text-white/80";

  return (
    <div className="rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-200/70 sm:p-8 dark:border-white/10 dark:bg-white/5 dark:shadow-none">
      {sent ? (
        <div className="py-8 text-center">
          <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300">
            <CheckCircle2 className="h-7 w-7" />
          </span>
          <h2 className="mt-4 text-2xl font-black">{tr("Message sent")}</h2>
          <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-600 dark:text-white/65">
            {tr("Thank you. We'll reply to your email within 24 hours.")}
          </p>
          <Button
            type="button"
            variant="outline"
            onClick={() => setSent(false)}
            className="mt-6 h-11 rounded-full border-slate-200 bg-white px-6 font-bold text-slate-900 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
          >
            {tr("Send another message")}
          </Button>
        </div>
      ) : (
        <>
          <h2 className="text-2xl font-black">
            {title ?? tr("Send us a message")}
          </h2>
          <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-white/65">
            {subtitle ?? tr("We'll get back to you within 24 hours.")}
          </p>
          <form onSubmit={handleSubmit} className="mt-6 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="name" className={labelClass}>
                  {tr("Full name")}
                </Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={set("name")}
                  autoComplete="name"
                  required
                  maxLength={120}
                  className={authInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="email" className={labelClass}>
                  {tr("Email")}
                </Label>
                <Input
                  id="email"
                  type="email"
                  value={form.email}
                  onChange={set("email")}
                  autoComplete="email"
                  required
                  maxLength={200}
                  className={authInputClass}
                />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="phone" className={labelClass}>
                  {tr("Mobile number (optional)")}
                </Label>
                <Input
                  id="phone"
                  type="tel"
                  dir="ltr"
                  value={form.phone}
                  onChange={set("phone")}
                  autoComplete="tel"
                  maxLength={40}
                  className={authInputClass}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="company" className={labelClass}>
                  {tr("Company (optional)")}
                </Label>
                <Input
                  id="company"
                  value={form.company}
                  onChange={set("company")}
                  autoComplete="organization"
                  maxLength={160}
                  className={authInputClass}
                />
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="message" className={labelClass}>
                {tr("Message")}
              </Label>
              <Textarea
                id="message"
                rows={6}
                value={form.message}
                onChange={set("message")}
                required
                minLength={5}
                maxLength={5000}
                placeholder={tr("How can we help?")}
                className="min-h-36 resize-none rounded-2xl border-slate-200 bg-slate-50 px-4 py-3 text-base text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white"
              />
            </div>
            {/* Hidden from people; catches spam bots. */}
            <input
              type="text"
              name="website"
              value={form.website}
              onChange={set("website")}
              tabIndex={-1}
              autoComplete="off"
              aria-hidden="true"
              className="hidden"
            />
            {error ? <AuthMessage tone="error">{error}</AuthMessage> : null}
            <Button
              type="submit"
              className={`${authPrimaryButtonClass} gap-2`}
              disabled={sending}
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4 rtl:-scale-x-100" />
              )}
              {sending ? tr("Sending...") : tr("Send message")}
            </Button>
          </form>
        </>
      )}
    </div>
  );
}
