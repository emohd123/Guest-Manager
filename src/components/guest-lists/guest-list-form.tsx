"use client";

import { FormEvent, useState } from "react";

const VIDEO_MAX_MB = 50;

/** Sends the video straight to storage with a one-time link (too big for the website's server), reporting progress. */
function uploadVideo(listId: string, file: File, onProgress: (percent: number) => void) {
  return (async () => {
    const start = await fetch(`/api/guest-lists/mine/${listId}/video`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "start", type: file.type || "video/mp4", size: file.size }) });
    const link = await start.json().catch(() => ({}));
    if (!start.ok) throw new Error(link.error ?? "Could not upload the video.");
    await new Promise<void>((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", link.uploadUrl);
      xhr.setRequestHeader("content-type", file.type || "video/mp4");
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error("The video upload failed. Please try again.")));
      xhr.onerror = () => reject(new Error("The video upload failed. Please check your internet and try again."));
      xhr.send(file);
    });
    const finish = await fetch(`/api/guest-lists/mine/${listId}/video`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "finish", path: link.path }) });
    const done = await finish.json().catch(() => ({}));
    if (!finish.ok) throw new Error(done.error ?? "Could not upload the video.");
    return done.guestList as HostGuestList;
  })();
}
import { Film, Globe, ImagePlus, Infinity as InfinityIcon, Instagram, KeyRound, MapPin, Navigation, RefreshCw } from "lucide-react";
import { inputClass, primaryButton, toLocalInput, type HostGuestList, type Translate } from "./shared";

/** A number of guests, or Unlimited. Sends "unlimited" when switched on. */
function LimitField({ name, label, initial, tone, tr }: { name: string; label: string; initial: number | null | undefined; tone: "pink" | "cyan"; tr: Translate }) {
  const [unlimited, setUnlimited] = useState(initial === null);
  const [value, setValue] = useState(String(initial ?? 50));
  const on = tone === "pink" ? "border-pink-400 bg-pink-50 text-pink-800 dark:bg-pink-400/15 dark:text-pink-100" : "border-cyan-400 bg-cyan-50 text-cyan-900 dark:bg-cyan-400/15 dark:text-cyan-100";
  return (
    <div>
      <span className="mb-1.5 block text-sm font-black">{label}</span>
      <input type="hidden" name={name} value={unlimited ? "unlimited" : value} />
      <div className="flex gap-2">
        <input type="number" min={0} max={10000} required={!unlimited} disabled={unlimited} value={unlimited ? "" : value} placeholder={unlimited ? tr("Unlimited") : ""} onChange={(event) => setValue(event.target.value)} aria-label={label} className={`${inputClass} min-w-0 flex-1 disabled:opacity-60`} />
        <button type="button" aria-pressed={unlimited} onClick={() => setUnlimited((v) => !v)} className={`inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-sm font-black transition ${unlimited ? on : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-white/10 dark:text-slate-300 dark:hover:bg-white/[0.06]"}`}><InfinityIcon className="h-4 w-4" />{tr("Unlimited")}</button>
      </div>
    </div>
  );
}

function randomCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** Open to everyone, or only people who have the host's access code. */
function AccessField({ initial, tr }: { initial?: HostGuestList; tr: Translate }) {
  const [mode, setMode] = useState<"open" | "code">(initial?.accessMode ?? "open");
  const [code, setCode] = useState(initial?.accessCode || "");
  const pick = (next: "open" | "code") => { setMode(next); if (next === "code" && !code) setCode(randomCode()); };
  return (
    <div>
      <span className="mb-1.5 block text-sm font-black">{tr("Who can see the guest list")}</span>
      <input type="hidden" name="accessMode" value={mode} />
      <div className="grid grid-cols-2 gap-2" role="radiogroup">
        {(["open", "code"] as const).map((option) => {
          const Icon = option === "open" ? Globe : KeyRound;
          return (
            <button key={option} type="button" role="radio" aria-checked={mode === option} onClick={() => pick(option)} className={`rounded-xl border p-3 text-start transition ${mode === option ? "border-cyan-400 bg-cyan-50 dark:bg-cyan-400/15" : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.06]"}`}>
              <span className="flex items-center gap-1.5 text-sm font-black"><Icon className="h-4 w-4" />{option === "open" ? tr("Open to everyone") : tr("Code required")}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{option === "open" ? tr("Anyone can register") : tr("Only people with your code can join")}</span>
            </button>
          );
        })}
      </div>
      {mode === "code" ? (
        <div className="mt-3">
          <label className="mb-1 block text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="gl-code">{tr("Access code")}</label>
          <div className="flex gap-2">
            <input id="gl-code" name="accessCode" required minLength={3} maxLength={20} pattern="[A-Za-z0-9-]{3,20}" dir="ltr" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, ""))} className={`${inputClass} min-w-0 flex-1 font-mono text-lg font-black tracking-[0.2em] placeholder:font-sans placeholder:text-sm placeholder:font-semibold placeholder:tracking-normal`} />
            <button type="button" onClick={() => setCode(randomCode())} className="inline-flex h-9 shrink-0 items-center gap-1.5 self-center rounded-full border border-cyan-200 bg-cyan-50 px-3 text-xs font-bold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-cyan-100"><RefreshCw className="h-3.5 w-3.5" />{tr("Create code")}</button>
          </div>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{tr("Type your own code or tap Create code. Give it to your customers. They enter it to see and join the list.")}</p>
        </div>
      ) : <input type="hidden" name="accessCode" value="" />}
    </div>
  );
}

/** Create or edit form used by hosts. Sends multipart data so the picture can be uploaded. */
export function GuestListForm({ tr, initial, submitLabel, onSaved }: { tr: Translate; initial?: HostGuestList; submitLabel: string; onSaved: (list: HostGuestList) => void }) {
  const [preview, setPreview] = useState<string | null>(initial?.imageUrl ?? null);
  const [audience, setAudience] = useState<"mixed" | "female">(initial?.audience ?? "mixed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [video, setVideo] = useState<File | null>(null);
  const [videoPreview, setVideoPreview] = useState<string | null>(initial?.videoUrl ?? null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError("");
    const form = new FormData(event.currentTarget);
    for (const key of ["startsAt", "closesAt"]) {
      const value = String(form.get(key) ?? "");
      form.set(key, value ? new Date(value).toISOString() : "");
    }
    const image = form.get("image");
    if (image instanceof File && image.size === 0) form.delete("image");
    form.delete("video");
    const response = await fetch(initial ? `/api/guest-lists/mine/${initial.id}` : "/api/guest-lists/mine", { method: initial ? "PATCH" : "POST", body: form }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    setBusy(false);
    if (!response?.ok) { setError(tr(payload.error ?? "Please try again.")); return; }
    let saved = payload.guestList as HostGuestList;
    try {
      if (video) {
        setBusy(true); setProgress(0);
        saved = await uploadVideo(saved.id, video, setProgress);
      } else if (removeVideo && initial?.videoUrl) {
        const removed = await fetch(`/api/guest-lists/mine/${saved.id}/video`, { method: "DELETE" });
        const done = await removed.json().catch(() => ({}));
        if (removed.ok) saved = done.guestList as HostGuestList;
      }
    } catch (cause) {
      // The details are saved; only the video failed. Keep the host on the form to try again.
      setBusy(false); setProgress(null);
      setError(tr(cause instanceof Error ? cause.message : "Could not upload the video."));
      return;
    }
    setBusy(false); setProgress(null);
    onSaved(saved);
  }

  function pickVideo(file: File | undefined) {
    if (!file) return;
    if (file.size > VIDEO_MAX_MB * 1024 * 1024) { setError(tr("The video must be 50 MB or smaller. Try a shorter clip.")); return; }
    setError(""); setVideo(file); setRemoveVideo(false); setVideoPreview(URL.createObjectURL(file));
  }

  const label = "mb-1.5 block text-sm font-black";
  const hint = "mt-1 text-xs text-slate-500 dark:text-slate-400";
  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <span className={label}>{tr("Picture")}</span>
        <label className="relative flex aspect-[16/9] cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 transition hover:border-cyan-400 dark:border-white/15 dark:bg-white/[0.03] dark:text-slate-400">
          {preview ? <><div aria-hidden className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-2xl" style={{ backgroundImage: `url(${preview})` }} /><img src={preview} alt="" className="absolute inset-0 h-full w-full object-contain" /></> : <span className="flex flex-col items-center gap-2 text-sm font-bold"><ImagePlus className="h-8 w-8" />{tr("Tap to add a picture")}</span>}
          <input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) setPreview(URL.createObjectURL(file)); }} />
        </label>
        {preview ? <p className={hint}>{tr("Tap the picture to change it.")}</p> : null}
      </div>
      <div>
        <span className={label}>{tr("Video (optional)")}</span>
        {videoPreview && !removeVideo ? (
          <div className="space-y-2">
            <video src={videoPreview} controls playsInline preload="metadata" className="max-h-80 w-full rounded-2xl bg-black" />
            <div className="flex flex-wrap gap-2">
              <label className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-cyan-200 bg-cyan-50 px-3 text-xs font-black text-cyan-800 dark:border-cyan-400/30 dark:bg-cyan-400/10 dark:text-cyan-100"><Film className="h-3.5 w-3.5" />{tr("Change video")}<input type="file" name="video" accept="video/mp4,video/quicktime,video/webm,video/x-m4v" className="sr-only" onChange={(event) => pickVideo(event.target.files?.[0])} /></label>
              <button type="button" onClick={() => { setVideo(null); setVideoPreview(null); setRemoveVideo(true); }} className="inline-flex h-9 items-center rounded-full border border-slate-200 px-3 text-xs font-black text-slate-600 dark:border-white/10 dark:text-slate-300">{tr("Remove video")}</button>
            </div>
          </div>
        ) : (
          <label className="flex h-24 cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-sm font-bold text-slate-500 transition hover:border-cyan-400 dark:border-white/15 dark:bg-white/[0.03] dark:text-slate-400">
            <Film className="h-6 w-6" />{tr("Tap to add a video")}
            <input type="file" name="video" accept="video/mp4,video/quicktime,video/webm,video/x-m4v" className="sr-only" onChange={(event) => pickVideo(event.target.files?.[0])} />
          </label>
        )}
        <p className={hint}>{tr("A short clip, up to 50 MB (about 30 to 60 seconds). Guests see it on the guest list page.")}</p>
      </div>
      <div>
        <span className={label}>{tr("Who can join")}</span>
        <input type="hidden" name="audience" value={audience} />
        <div className="grid grid-cols-2 gap-2" role="radiogroup">
          {(["mixed", "female"] as const).map((option) => (
            <button key={option} type="button" role="radio" aria-checked={audience === option} onClick={() => setAudience(option)} className={`rounded-xl border p-3 text-start transition ${audience === option ? (option === "female" ? "border-pink-400 bg-pink-50 dark:bg-pink-400/15" : "border-cyan-400 bg-cyan-50 dark:bg-cyan-400/15") : "border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/[0.06]"}`}>
              <span className="block text-sm font-black">{option === "mixed" ? tr("Mixed") : tr("Ladies only")}</span>
              <span className="mt-0.5 block text-xs text-slate-500 dark:text-slate-400">{option === "mixed" ? tr("Men and women can join") : tr("Only women can join")}</span>
            </button>
          ))}
        </div>
        <div className={`mt-3 grid gap-3 ${audience === "mixed" ? "sm:grid-cols-2" : ""}`}>
          <LimitField name="maxFemale" label={tr("How many ladies")} initial={initial ? initial.maxFemale : 50} tone="pink" tr={tr} />
          {audience === "mixed" ? <LimitField name="maxMale" label={tr("How many men")} initial={initial ? initial.maxMale : 50} tone="cyan" tr={tr} /> : null}
        </div>
      </div>
      <AccessField initial={initial} tr={tr} />
      <div><label className={label} htmlFor="gl-title">{tr("Event name")}</label><input id="gl-title" name="title" required maxLength={160} defaultValue={initial?.title} className={inputClass} /></div>
      <div><label className={label} htmlFor="gl-by">{tr("By (optional)")}</label><input id="gl-by" name="byName" maxLength={80} defaultValue={initial?.byName} placeholder={tr("e.g. your name or the promoter's name")} className={inputClass} /><p className={hint}>{tr("Shown on the guest list card as \"By ...\". Leave empty to hide it.")}</p></div>
      <div><label className={label} htmlFor="gl-benefit">{tr("Guest list benefit")}</label><input id="gl-benefit" name="benefit" maxLength={240} defaultValue={initial?.benefit} placeholder={tr("e.g. Free entry before 11pm")} className={inputClass} /></div>
      <div><label className={label} htmlFor="gl-starts">{tr("Event date and time")}</label><input id="gl-starts" name="startsAt" type="datetime-local" defaultValue={toLocalInput(initial?.startsAt)} className={inputClass} /></div>
      <fieldset className="space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-white/10">
        <legend className="px-1 text-sm font-black">{tr("Place")}</legend>
        <div><label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="gl-venue"><MapPin className="h-3.5 w-3.5" />{tr("Place name")}</label><input id="gl-venue" name="venue" maxLength={160} defaultValue={initial?.venue} className={inputClass} /></div>
        <div><label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="gl-ig"><Instagram className="h-3.5 w-3.5" />{tr("Instagram page (optional)")}</label><input id="gl-ig" name="venueInstagram" maxLength={300} dir="ltr" defaultValue={initial?.venueInstagram} placeholder="@placename" className={inputClass} /></div>
        <div><label className="mb-1 flex items-center gap-1.5 text-xs font-bold text-slate-600 dark:text-slate-300" htmlFor="gl-map"><Navigation className="h-3.5 w-3.5" />{tr("Google Maps link (optional)")}</label><input id="gl-map" name="venueMapUrl" maxLength={600} dir="ltr" inputMode="url" defaultValue={initial?.venueMapUrl} placeholder="https://maps.app.goo.gl/..." className={inputClass} /><p className={hint}>{tr("In Google Maps, open the place, tap Share, then Copy link and paste it here.")}</p></div>
      </fieldset>
      <div><label className={label} htmlFor="gl-description">{tr("Description")}</label><textarea id="gl-description" name="description" rows={4} maxLength={4000} defaultValue={initial?.description} className={`${inputClass} h-auto py-3`} /></div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className={label} htmlFor="gl-closes">{tr("List closes at")}</label><input id="gl-closes" name="closesAt" type="datetime-local" required defaultValue={toLocalInput(initial?.closesAt)} className={inputClass} /></div>
        <div><label className={label} htmlFor="gl-per">{tr("Names one person can add")}</label><input id="gl-per" name="maxPerPerson" type="number" min={1} max={50} required defaultValue={initial?.maxPerPerson ?? 5} className={inputClass} /></div>
      </div>
      {error ? <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700 dark:bg-red-400/10 dark:text-red-200">{error}</p> : null}
      <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>{progress !== null ? `${tr("Uploading video...")} ${progress}%` : busy ? tr("Saving...") : submitLabel}</button>
    </form>
  );
}
