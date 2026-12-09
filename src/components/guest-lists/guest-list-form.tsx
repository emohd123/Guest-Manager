"use client";

import { FormEvent, useState } from "react";
import { ImagePlus } from "lucide-react";
import { inputClass, primaryButton, toLocalInput, type HostGuestList, type Translate } from "./shared";

/** Create or edit form used by hosts. Sends multipart data so the picture can be uploaded. */
export function GuestListForm({ tr, initial, submitLabel, onSaved }: { tr: Translate; initial?: HostGuestList; submitLabel: string; onSaved: (list: HostGuestList) => void }) {
  const [preview, setPreview] = useState<string | null>(initial?.imageUrl ?? null);
  const [audience, setAudience] = useState<"mixed" | "female">(initial?.audience ?? "mixed");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
    const response = await fetch(initial ? `/api/guest-lists/mine/${initial.id}` : "/api/guest-lists/mine", { method: initial ? "PATCH" : "POST", body: form }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    setBusy(false);
    if (!response?.ok) { setError(tr(payload.error ?? "Please try again.")); return; }
    onSaved(payload.guestList as HostGuestList);
  }

  const label = "mb-1.5 block text-sm font-black";
  const hint = "mt-1 text-xs text-slate-500 dark:text-slate-400";
  return (
    <form onSubmit={submit} className="space-y-5">
      <div>
        <span className={label}>{tr("Picture")}</span>
        <label className="relative flex aspect-[16/9] cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 text-slate-500 transition hover:border-cyan-400 dark:border-white/15 dark:bg-white/[0.03] dark:text-slate-400">
          {preview ? <img src={preview} alt="" className="absolute inset-0 h-full w-full object-cover" /> : <span className="flex flex-col items-center gap-2 text-sm font-bold"><ImagePlus className="h-8 w-8" />{tr("Tap to add a picture")}</span>}
          <input type="file" name="image" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => { const file = event.target.files?.[0]; if (file) setPreview(URL.createObjectURL(file)); }} />
        </label>
        {preview ? <p className={hint}>{tr("Tap the picture to change it.")}</p> : null}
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
      </div>
      <div><label className={label} htmlFor="gl-title">{tr("Event name")}</label><input id="gl-title" name="title" required maxLength={160} defaultValue={initial?.title} className={inputClass} /></div>
      <div><label className={label} htmlFor="gl-benefit">{tr("Guest list benefit")}</label><input id="gl-benefit" name="benefit" maxLength={240} defaultValue={initial?.benefit} placeholder={tr("e.g. Free entry before 11pm")} className={inputClass} /></div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div><label className={label} htmlFor="gl-starts">{tr("Event date and time")}</label><input id="gl-starts" name="startsAt" type="datetime-local" defaultValue={toLocalInput(initial?.startsAt)} className={inputClass} /></div>
        <div><label className={label} htmlFor="gl-venue">{tr("Place")}</label><input id="gl-venue" name="venue" maxLength={160} defaultValue={initial?.venue} className={inputClass} /></div>
      </div>
      <div><label className={label} htmlFor="gl-description">{tr("Description")}</label><textarea id="gl-description" name="description" rows={4} maxLength={4000} defaultValue={initial?.description} className={`${inputClass} h-auto py-3`} /></div>
      <div className="grid gap-5 sm:grid-cols-3">
        <div><label className={label} htmlFor="gl-closes">{tr("List closes at")}</label><input id="gl-closes" name="closesAt" type="datetime-local" required defaultValue={toLocalInput(initial?.closesAt)} className={inputClass} /></div>
        <div><label className={label} htmlFor="gl-max">{tr("Max number of people")}</label><input id="gl-max" name="maxGuests" type="number" min={1} max={10000} required defaultValue={initial?.maxGuests ?? 100} className={inputClass} /></div>
        <div><label className={label} htmlFor="gl-per">{tr("Names one person can add")}</label><input id="gl-per" name="maxPerPerson" type="number" min={1} max={50} required defaultValue={initial?.maxPerPerson ?? 5} className={inputClass} /></div>
      </div>
      {error ? <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700 dark:bg-red-400/10 dark:text-red-200">{error}</p> : null}
      <button type="submit" disabled={busy} className={`${primaryButton} w-full`}>{busy ? tr("Saving...") : submitLabel}</button>
    </form>
  );
}
