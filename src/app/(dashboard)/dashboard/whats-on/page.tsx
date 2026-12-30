"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { CheckCircle2, Compass, Edit3, ExternalLink, Gift, ImagePlus, Loader2, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AppPictureCheck } from "@/components/shared/AppPictureCheck";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { createClient } from "@/lib/supabase/client";
import { trpc } from "@/lib/trpc/client";
import { addDays, bahrainToday, whatsOnCategories, whatsOnDates, type WhatsOnItem } from "@/lib/whats-on";
import { cn } from "@/lib/utils";

type Form = Omit<WhatsOnItem, "id" | "checked"> & { id?: string };

const emptyForm: Form = {
  title: "", titleAr: "", category: "concerts", from: "", to: "", hours: "", hoursAr: "", venue: "", venueAr: "",
  free: false, url: "", imageUrl: "", imageCredit: "", officialImage: false, alsoCategory: "", repeats: "", repeatsAr: "",
};

/** The first readable reason from a server error (validation errors arrive as JSON). */
function reason(message: string) {
  try {
    const issues = JSON.parse(message) as Array<{ message?: string }>;
    return issues[0]?.message ?? message;
  } catch {
    return message;
  }
}

export default function WhatsOnPage() {
  const utils = trpc.useUtils();
  const list = trpc.whatsOn.list.useQuery();
  const drawCounts = trpc.draws.counts.useQuery(undefined, { enabled: !!list.data?.items.some((item) => item.draw) });
  const [form, setForm] = useState<Form | null>(null);
  const [uploading, setUploading] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const today = bahrainToday();
  const recheckBefore = addDays(today, -7);

  const refresh = () => void utils.whatsOn.list.invalidate();
  const onError = (error: { message: string }) => { toast.error(reason(error.message)); };
  const save = trpc.whatsOn.save.useMutation({ onSuccess: () => { toast.success("Saved. It shows in the app and website within a minute."); setForm(null); refresh(); }, onError });
  const remove = trpc.whatsOn.remove.useMutation({ onSuccess: () => { toast.success("Event removed"); setRemoving(null); refresh(); }, onError });
  const markChecked = trpc.whatsOn.markChecked.useMutation({ onSuccess: () => { toast.success("Marked as checked today"); refresh(); }, onError });
  const setEnabled = trpc.whatsOn.setEnabled.useMutation({ onSuccess: (next) => { toast.success(next.enabled ? "The section is showing" : "The section is hidden"); refresh(); }, onError });
  const startUpload = trpc.whatsOn.startImageUpload.useMutation();

  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((current) => (current ? { ...current, [key]: value } : current));

  function edit(item: WhatsOnItem | null) {
    setRemoving(null);
    if (!item) setForm(emptyForm);
    else {
      const { checked: _checked, ...rest } = item;
      setForm(rest);
    }
    window.requestAnimationFrame(() => document.getElementById("whats-on-form")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }

  async function upload(file: File) {
    setUploading(true);
    try {
      const target = await startUpload.mutateAsync({ type: file.type, size: file.size });
      const { error } = await createClient().storage.from("events").uploadToSignedUrl(target.path, target.token, file, { contentType: file.type });
      if (error) throw error;
      setForm((current) => (current ? { ...current, imageUrl: target.publicUrl, imageCredit: "", officialImage: false } : current));
      toast.success("Picture added. Press Save to keep it.");
    } catch (error) {
      toast.error(error instanceof Error ? reason(error.message) : "The picture could not be uploaded.");
    } finally {
      setUploading(false);
    }
  }

  const items = [...(list.data?.items ?? [])].sort((a, b) => Number(a.to < today) - Number(b.to < today) || a.from.localeCompare(b.from));

  return (
    <div className="space-y-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-black uppercase tracking-[0.24em] text-primary">App and website home page</p>
          <h1 className="mt-2 text-4xl font-black tracking-tighter">What&apos;s on in Bahrain</h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">Events by other organizers. iTicket doesn&apos;t sell these; each one opens the organizer&apos;s own page. Events disappear by themselves after their last day.</p>
        </div>
        <Button onClick={() => edit(null)}><Plus className="mr-2 h-4 w-4" /> Add event</Button>
      </div>

      <div className="theme-panel flex items-center justify-between gap-4 rounded-3xl p-5">
        <div>
          <p id="whats-on-enabled" className="font-bold">Show this section</p>
          <p className="text-sm text-muted-foreground">Turn off to hide it from the app and the website.</p>
        </div>
        <Switch aria-labelledby="whats-on-enabled" checked={list.data?.enabled ?? false} disabled={!list.data || setEnabled.isPending} onCheckedChange={(enabled) => setEnabled.mutate({ enabled })} />
      </div>

      {form ? (
        <form id="whats-on-form" className="theme-panel scroll-mt-6 rounded-3xl p-5 sm:p-7" onSubmit={(event) => { event.preventDefault(); save.mutate(form); }}>
          <div className="mb-6 flex items-center justify-between gap-4">
            <h2 className="text-xl font-black">{form.id ? "Edit event" : "New event"}</h2>
            <Button type="button" variant="ghost" size="icon" aria-label="Close" onClick={() => setForm(null)}><X className="h-5 w-5" /></Button>
          </div>
          <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
            <div className="space-y-3">
              <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border bg-muted">
                {form.imageUrl ? <img src={form.imageUrl} alt="" className="h-full w-full object-cover" /> : <div className="flex h-full items-center justify-center text-sm text-muted-foreground">No picture yet</div>}
              </div>
              <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
              <Button type="button" variant="outline" className="w-full" disabled={uploading} onClick={() => fileInput.current?.click()}>
                {uploading ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <ImagePlus className="mr-2 h-4 w-4" />}{form.imageUrl ? "Change picture" : "Upload picture"}
              </Button>
              <AppPictureCheck url={form.imageUrl} />
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-current" checked={form.officialImage} onChange={(event) => set("officialImage", event.target.checked)} />
                <span>This is the event&apos;s own poster or photo from the organizer. Write their name as the credit, and ask for their OK to use it. <span className="text-muted-foreground">If not ticked, it is labelled &quot;Illustration photo&quot;.</span></span>
              </label>
              <Field id="wo-credit" label="Photo credit"><Input id="wo-credit" value={form.imageCredit} placeholder="Photo: name / source" onChange={(event) => set("imageCredit", event.target.value)} /></Field>
            </div>
            <div className="grid content-start gap-4 sm:grid-cols-2">
              <Field id="wo-title" label="Event name *"><Input id="wo-title" required value={form.title} onChange={(event) => set("title", event.target.value)} /></Field>
              <Field id="wo-title-ar" label="Event name in Arabic"><Input id="wo-title-ar" dir="rtl" value={form.titleAr} onChange={(event) => set("titleAr", event.target.value)} /></Field>
              <Field id="wo-from" label="First day *"><Input id="wo-from" type="date" required value={form.from} onChange={(event) => setForm((current) => (current ? { ...current, from: event.target.value, to: !current.to || current.to < event.target.value ? event.target.value : current.to } : current))} /></Field>
              <Field id="wo-to" label="Last day *"><Input id="wo-to" type="date" required min={form.from || undefined} value={form.to} onChange={(event) => set("to", event.target.value)} /></Field>
              <Field id="wo-repeats" label="Repeats (shown instead of the dates)"><Input id="wo-repeats" value={form.repeats ?? ""} placeholder="Every Friday" onChange={(event) => set("repeats", event.target.value)} /></Field>
              <Field id="wo-repeats-ar" label="Repeats in Arabic"><Input id="wo-repeats-ar" dir="rtl" value={form.repeatsAr ?? ""} onChange={(event) => set("repeatsAr", event.target.value)} /></Field>
              <Field id="wo-hours" label="Times"><Input id="wo-hours" value={form.hours} placeholder="From 5:00 PM" onChange={(event) => set("hours", event.target.value)} /></Field>
              <Field id="wo-hours-ar" label="Times in Arabic"><Input id="wo-hours-ar" dir="rtl" value={form.hoursAr} onChange={(event) => set("hoursAr", event.target.value)} /></Field>
              <Field id="wo-venue" label="Place *"><Input id="wo-venue" required value={form.venue} onChange={(event) => set("venue", event.target.value)} /></Field>
              <Field id="wo-venue-ar" label="Place in Arabic"><Input id="wo-venue-ar" dir="rtl" value={form.venueAr} onChange={(event) => set("venueAr", event.target.value)} /></Field>
              <Field id="wo-category" label="Category">
                <select id="wo-category" value={form.category} onChange={(event) => set("category", event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  {whatsOnCategories.map((category) => <option key={category.slug} value={category.slug}>{category.label}</option>)}
                </select>
              </Field>
              <Field id="wo-also" label="Also show in">
                <select id="wo-also" value={form.alsoCategory ?? ""} onChange={(event) => set("alsoCategory", event.target.value)} className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm text-foreground">
                  <option value="">Nowhere else</option>
                  {whatsOnCategories.map((category) => <option key={category.slug} value={category.slug}>{category.label}</option>)}
                </select>
              </Field>
              <label className="flex items-center gap-3 self-end pb-2 text-sm"><input type="checkbox" className="h-4 w-4 accent-current" checked={form.free} onChange={(event) => set("free", event.target.checked)} /> Free entry</label>
              <div className="sm:col-span-2"><Field id="wo-url" label="Official page *"><Input id="wo-url" type="url" required value={form.url} placeholder="https://" onChange={(event) => set("url", event.target.value)} /></Field></div>
            </div>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="ghost" onClick={() => setForm(null)}>Cancel</Button>
            <Button type="submit" disabled={save.isPending || uploading}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />} Save</Button>
          </div>
        </form>
      ) : null}

      {list.isLoading ? <div className="theme-panel rounded-3xl p-8 text-muted-foreground">Loading events…</div> : null}
      {list.error ? <div role="alert" className="theme-panel rounded-3xl p-8">{reason(list.error.message)}</div> : null}
      {list.data && !items.length ? <EmptyState icon={Compass} title="No events yet" description="Add an event and it appears in the app and on the website." /> : null}
      <ul className="space-y-3">
        {items.map((item) => {
          const ended = item.to < today;
          const stale = !ended && item.checked < recheckBefore;
          return (
            <li key={item.id} className={cn("theme-panel flex flex-wrap items-center gap-4 rounded-3xl p-3 pr-4", ended && "opacity-60")}>
              <img src={item.imageUrl} alt="" loading="lazy" className="h-20 w-28 shrink-0 rounded-2xl bg-muted object-cover" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="font-bold leading-snug">{item.title}</p>
                <p className="text-sm text-muted-foreground">{whatsOnDates(item, "en")} · {item.venue}</p>
                <p className={cn("mt-1 text-xs", stale ? "font-bold text-amber-600 dark:text-amber-400" : "text-muted-foreground")}>
                  {ended ? "Ended, no longer shown" : item.hidden ? "Hidden, not shown on the website or in the app" : stale ? `Check the dates again. Last checked ${item.checked}` : `Checked ${item.checked}`}{item.officialImage ? "" : " · Illustration photo"}
                </p>
              </div>
              {item.draw ? <Button asChild size="sm" variant="outline"><Link href={`/dashboard/whats-on/draw/${encodeURIComponent(item.id)}`}><Gift className="mr-2 h-4 w-4" />Draw entries{drawCounts.data ? ` (${drawCounts.data[item.id] ?? 0})` : ""}</Link></Button> : null}
              {removing === item.id ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm">Remove it?</span>
                  <Button size="sm" variant="destructive" disabled={remove.isPending} onClick={() => remove.mutate({ id: item.id })}>Remove</Button>
                  <Button size="sm" variant="ghost" onClick={() => setRemoving(null)}>Keep</Button>
                </div>
              ) : (
                <div className="flex items-center gap-1">
                  <Button asChild size="icon" variant="ghost"><a href={item.url} target="_blank" rel="noopener noreferrer" aria-label={`Open the official page of ${item.title}`} title="Official page"><ExternalLink className="h-4 w-4" /></a></Button>
                  {!ended ? <Button size="icon" variant="ghost" aria-label={`Mark ${item.title} as checked today`} title="I checked the dates today" disabled={markChecked.isPending} onClick={() => markChecked.mutate({ id: item.id })}><CheckCircle2 className="h-4 w-4" /></Button> : null}
                  <Button size="icon" variant="ghost" aria-label={`Edit ${item.title}`} title="Edit" onClick={() => edit(item)}><Edit3 className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label={`Remove ${item.title}`} title="Remove" onClick={() => setRemoving(item.id)}><Trash2 className="h-4 w-4" /></Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Field({ id, label, children }: { id: string; label: string; children: React.ReactNode }) {
  return <div className="space-y-2"><Label htmlFor={id}>{label}</Label>{children}</div>;
}
