"use client";

import { useEffect, useState } from "react";
import { Bell, Send, Smartphone, Users, CalendarDays, FlaskConical } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { ImageUpload } from "@/components/shared/ImageUpload";

type Summary = { canSendToEveryone: boolean; phones: number; newEventPhones: number };
type Audience = "everyone" | "event" | "test";
const NO_LINK = "none";

export default function NotificationsPage() {
  const [summary, setSummary] = useState<Summary | null>(null);
  const [loadError, setLoadError] = useState("");
  const [audience, setAudience] = useState<Audience>("event");
  const [eventId, setEventId] = useState("");
  const [linkEventId, setLinkEventId] = useState(NO_LINK);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [titleAr, setTitleAr] = useState("");
  const [bodyAr, setBodyAr] = useState("");
  const [previewAr, setPreviewAr] = useState(false);
  const [imageUrl, setImageUrl] = useState("");
  const [testRecipients, setTestRecipients] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [lastResult, setLastResult] = useState("");

  const { data: eventsData } = trpc.events.list.useQuery({ status: "published", limit: 100, offset: 0 });
  const events = eventsData?.events ?? [];

  async function loadSummary() {
    try {
      const response = await fetch("/api/dashboard/push", { cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Could not load notification settings.");
      setSummary(payload);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load notification settings.");
    }
  }
  useEffect(() => { void loadSummary(); }, []);

  const selectedEvent = events.find((event) => event.id === eventId);
  const ready = title.trim() && body.trim() && (audience === "everyone" || (audience === "event" && eventId) || (audience === "test" && testRecipients.trim()));
  const audienceText =
    audience === "test"
      ? `only these test accounts: ${testRecipients.split(/[\n,;]+/).map((item) => item.trim()).filter(Boolean).join(", ")}`
      : audience === "everyone"
      ? `everyone with notifications on (${summary?.phones ?? 0} phone${summary?.phones === 1 ? "" : "s"})`
      : `ticket holders and guests of "${selectedEvent?.title ?? "this event"}"`;

  async function send() {
    setSending(true);
    setLastResult("");
    try {
      const response = await fetch("/api/dashboard/push", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          audience,
          eventId: audience === "event" ? eventId : undefined,
          testRecipients: audience === "test" ? testRecipients : undefined,
          linkEventId: audience !== "event" && linkEventId !== NO_LINK ? linkEventId : undefined,
          title: title.trim(),
          body: body.trim(),
          titleAr: titleAr.trim() || undefined,
          bodyAr: bodyAr.trim() || undefined,
          imageUrl: imageUrl || undefined,
        }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Sending failed.");
      const missing = [
        ...(payload.unknown?.length ? [`No account found for: ${payload.unknown.join(", ")}.`] : []),
        ...(payload.noPhone?.length ? [`These accounts haven't turned on notifications in the app: ${payload.noPhone.join(", ")}.`] : []),
      ].join(" ");
      const message =
        (payload.sent > 0
          ? `Sent to ${payload.sent} phone${payload.sent === 1 ? "" : "s"}.`
          : audience === "event"
            ? "Saved in the app's Updates for these guests, but none of them have notifications turned on yet."
            : audience === "test"
              ? "No test phone received it."
              : "Nobody has turned on notifications in the app yet.") + (missing ? ` ${missing}` : "");
      setLastResult(message);
      toast.success(message);
      if (payload.sent > 0 && audience !== "test") { setTitle(""); setBody(""); setTitleAr(""); setBodyAr(""); setImageUrl(""); }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Sending failed.");
    } finally {
      setSending(false);
      setConfirmOpen(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-2 pb-20">
      <div>
        <h1 className="flex items-center gap-3 text-3xl font-black tracking-tight text-foreground">
          <Bell className="h-7 w-7 text-primary" /> App notifications
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Send a message that pops up on people&apos;s phones through the iTicket app.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <StatCard icon={Smartphone} label="Phones with notifications on" value={summary?.phones} />
        <StatCard icon={CalendarDays} label="Want new event alerts" value={summary?.newEventPhones} />
      </div>
      {loadError ? <p className="text-sm text-destructive">{loadError}</p> : null}

      <div className="grid gap-8 lg:grid-cols-[1fr_320px]">
        <div className="space-y-6 rounded-3xl border border-border bg-card p-6 dark:border-white/10 dark:bg-white/5">
          <div className="space-y-3">
            <Label>Who should get it?</Label>
            <div className="grid gap-3 sm:grid-cols-3">
              <AudienceButton
                active={audience === "event"}
                icon={CalendarDays}
                title="People going to one event"
                text="Ticket holders and guests of an event you choose."
                onClick={() => setAudience("event")}
              />
              <AudienceButton
                active={audience === "everyone"}
                icon={Users}
                title="Everyone"
                text={summary?.canSendToEveryone === false ? "Only the iTicket team can use this." : "Every phone that turned notifications on."}
                disabled={summary?.canSendToEveryone === false}
                onClick={() => setAudience("everyone")}
              />
              <AudienceButton
                active={audience === "test"}
                icon={FlaskConical}
                title="Test first"
                text={summary?.canSendToEveryone === false ? "Only the iTicket team can use this." : "Only the accounts you type below."}
                disabled={summary?.canSendToEveryone === false}
                onClick={() => setAudience("test")}
              />
            </div>
          </div>

          {audience === "event" ? (
            <div className="space-y-2">
              <Label>Event</Label>
              <Select value={eventId} onValueChange={setEventId}>
                <SelectTrigger className="h-12 rounded-xl"><SelectValue placeholder="Choose a published event" /></SelectTrigger>
                <SelectContent>
                  {events.map((event) => <SelectItem key={event.id} value={event.id}>{event.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <>
            {audience === "test" ? (
              <div className="space-y-2">
                <Label htmlFor="push-test">Test accounts</Label>
                <Textarea id="push-test" rows={3} className="rounded-xl" value={testRecipients} onChange={(e) => setTestRecipients(e.target.value)} placeholder={"you@example.com\n+973 3xxx xxxx"} />
                <p className="text-xs text-muted-foreground">Emails or mobile numbers of app accounts, one per line (up to 10). Only their phones get it, and only if they are signed in to the app with notifications on.</p>
              </div>
            ) : null}
            <div className="space-y-2">
              <Label>Open an event when tapped (optional)</Label>
              <Select value={linkEventId} onValueChange={setLinkEventId}>
                <SelectTrigger className="h-12 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NO_LINK}>Just open the app</SelectItem>
                  {events.map((event) => <SelectItem key={event.id} value={event.id}>{event.title}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            </>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            <div className="space-y-4 rounded-2xl border border-border p-4 dark:border-white/10">
              <p className="text-sm font-bold text-foreground">English <span className="font-normal text-muted-foreground">(phones with the app in English)</span></p>
              <div className="space-y-2">
                <Label htmlFor="push-title">Title</Label>
                <Input id="push-title" className="h-12 rounded-xl" maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} onFocus={() => setPreviewAr(false)} placeholder="Tonight: 20% off all tickets" />
                <p className="text-right text-xs text-muted-foreground">{title.length}/100</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="push-body">Message</Label>
                <Textarea id="push-body" rows={4} className="rounded-xl" maxLength={500} value={body} onChange={(e) => setBody(e.target.value)} onFocus={() => setPreviewAr(false)} placeholder="Use code TONIGHT at checkout. Ends at midnight." />
                <p className="text-right text-xs text-muted-foreground">{body.length}/500</p>
              </div>
            </div>
            <div className="space-y-4 rounded-2xl border border-border p-4 dark:border-white/10">
              <p className="text-sm font-bold text-foreground">العربية <span className="font-normal text-muted-foreground">(phones with the app in Arabic)</span></p>
              <div className="space-y-2">
                <Label htmlFor="push-title-ar">العنوان</Label>
                <Input id="push-title-ar" dir="rtl" className="h-12 rounded-xl text-right" maxLength={100} value={titleAr} onChange={(e) => setTitleAr(e.target.value)} onFocus={() => setPreviewAr(true)} placeholder="الليلة: خصم 20% على جميع التذاكر" />
                <p className="text-left text-xs text-muted-foreground">{titleAr.length}/100</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="push-body-ar">الرسالة</Label>
                <Textarea id="push-body-ar" dir="rtl" rows={4} className="rounded-xl text-right" maxLength={500} value={bodyAr} onChange={(e) => setBodyAr(e.target.value)} onFocus={() => setPreviewAr(true)} placeholder="استخدم الكود TONIGHT عند الدفع. ينتهي العرض منتصف الليل." />
                <p className="text-left text-xs text-muted-foreground">{bodyAr.length}/500</p>
              </div>
            </div>
          </div>
          {title.trim() && body.trim() && (!titleAr.trim() || !bodyAr.trim()) ? (
            <p className="text-xs text-amber-600 dark:text-amber-400">Arabic is empty, so phones with the app in Arabic will get the English text.</p>
          ) : null}

          <div className="space-y-2">
            <Label>Picture (optional)</Label>
            <ImageUpload value={imageUrl} onChange={setImageUrl} onRemove={() => setImageUrl("")} className="max-w-md" />
            <p className="text-xs text-muted-foreground">A wide picture works best (2:1, like 1000 × 500), JPG or PNG under 1 MB. Android phones show it when the notification is opened down.</p>
          </div>

          <Button className="h-12 w-full gap-2 rounded-xl text-base font-bold" disabled={!ready || sending} onClick={() => setConfirmOpen(true)}>
            <Send className="h-5 w-5" /> Send notification
          </Button>
          {lastResult ? <p className="text-sm text-muted-foreground">{lastResult}</p> : null}
        </div>

        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <Label>Preview</Label>
            <div className="flex rounded-full border border-border p-0.5 text-xs dark:border-white/10">
              <button type="button" className={cn("rounded-full px-3 py-1", !previewAr && "bg-primary text-white")} onClick={() => setPreviewAr(false)}>English</button>
              <button type="button" className={cn("rounded-full px-3 py-1", previewAr && "bg-primary text-white")} onClick={() => setPreviewAr(true)}>العربية</button>
            </div>
          </div>
          <div className="rounded-[2rem] bg-gradient-to-b from-slate-800 to-slate-950 p-4 shadow-xl">
            <p className="mb-6 text-center text-xs font-semibold text-white/60">12:00</p>
            <div className="rounded-2xl bg-white/90 p-3 text-slate-900 shadow">
              <div className="mb-1 flex items-center gap-2 text-[11px] text-slate-500">
                <span className="flex h-4 w-4 items-center justify-center rounded bg-[#235CF5] text-[9px] font-black text-white">i</span>
                iTicket · now
              </div>
              <div dir={previewAr ? "rtl" : "ltr"}>
                <p className="text-sm font-bold">{(previewAr && titleAr.trim()) || title || (previewAr ? "العنوان" : "Your title")}</p>
                <p className="text-sm text-slate-700">{(previewAr && bodyAr.trim()) || body || (previewAr ? "ستظهر رسالتك هنا." : "Your message will show here.")}</p>
              </div>
              {imageUrl ? <img src={imageUrl} alt="" className="mt-2 aspect-[2/1] w-full rounded-xl object-cover" /> : null}
            </div>
          </div>
          <p className="text-xs text-muted-foreground">
            People only get this if they turned on notifications in the iTicket app. The event option also saves it in the app&apos;s Updates list.
          </p>
        </div>
      </div>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Send this notification?</AlertDialogTitle>
            <AlertDialogDescription>
              &quot;{title}&quot; will go to {audienceText}. This can&apos;t be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={sending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={sending} onClick={(e) => { e.preventDefault(); void send(); }}>
              {sending ? "Sending…" : "Send now"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: typeof Bell; label: string; value?: number }) {
  return (
    <div className="flex items-center gap-4 rounded-3xl border border-border bg-card p-5 dark:border-white/10 dark:bg-white/5">
      <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-primary/10 text-primary"><Icon className="h-5 w-5" /></span>
      <div>
        <p className="text-2xl font-black text-foreground">{value ?? "…"}</p>
        <p className="text-xs text-muted-foreground">{label}</p>
      </div>
    </div>
  );
}

function AudienceButton({ active, icon: Icon, title, text, disabled, onClick }: { active: boolean; icon: typeof Bell; title: string; text: string; disabled?: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex items-start gap-3 rounded-2xl border p-4 text-left transition",
        active ? "border-primary bg-primary/10" : "border-border hover:border-primary/50 dark:border-white/10",
        disabled && "cursor-not-allowed opacity-50",
      )}
    >
      <Icon className={cn("mt-0.5 h-5 w-5 shrink-0", active ? "text-primary" : "text-muted-foreground")} />
      <span>
        <span className="block font-bold text-foreground">{title}</span>
        <span className="block text-xs text-muted-foreground">{text}</span>
      </span>
    </button>
  );
}
