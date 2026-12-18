"use client";

import { usePublicCopy } from "@/lib/use-public-copy";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft, Check, Copy, Download, ExternalLink, KeyRound, Lock, Pencil, Search, Share2, Trash2, Unlock, Users } from "lucide-react";
import { GuestListForm } from "@/components/guest-lists/guest-list-form";
import { formatWhen, FullPicture, inputClass, LadiesBadge, primaryButton, secondaryButton, StateBadge, VenueLinks, type HostGuestList } from "@/components/guest-lists/shared";

type Entry = { id: string; name: string; phone: string; gender: "male" | "female" | null; createdAt: string; addedBy: string };

export default function ManageGuestListPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const tr = usePublicCopy();
  const router = useRouter();
  const justCreated = useSearchParams().get("created") === "1";
  const [list, setList] = useState<HostGuestList | null>(null);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"female" | "male">("female");

  const load = useCallback(async () => {
    const response = await fetch(`/api/guest-lists/mine/${id}`, { cache: "no-store" }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    if (!response?.ok) { setError(tr(payload.error ?? "Please try again.")); return; }
    setList(payload.guestList); setEntries(payload.entries);
  }, [id, tr]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 20000); return () => clearInterval(timer); }, [load]);

  const shareUrl = list && typeof window !== "undefined" ? `${window.location.origin}/guest-list/${list.code}` : "";
  const female = useMemo(() => entries.filter((entry) => entry.gender === "female"), [entries]);
  const male = useMemo(() => entries.filter((entry) => entry.gender !== "female"), [entries]);
  const shown = tab === "female" ? female : male;
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? shown.filter((entry) => `${entry.name} ${entry.phone} ${entry.addedBy}`.toLowerCase().includes(q)) : shown;
  }, [shown, query]);

  async function setStatus(status: "open" | "closed") {
    setBusy(true);
    const response = await fetch(`/api/guest-lists/mine/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    setBusy(false);
    if (!response?.ok) { window.alert(tr(payload.error ?? "Please try again.")); return; }
    setList(payload.guestList);
  }
  async function removeEntry(entry: Entry) {
    if (!window.confirm(`${tr("Remove")} ${entry.name}?`)) return;
    const response = await fetch(`/api/guest-lists/mine/${id}/entries/${entry.id}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) await load();
  }
  async function deleteList() {
    if (!window.confirm(tr("Delete this guest list and all its names? This can't be undone."))) return;
    const response = await fetch(`/api/guest-lists/mine/${id}`, { method: "DELETE" }).catch(() => null);
    if (response?.ok) router.push(tr.href("/private-event/guest-lists"));
  }
  async function copyLink() {
    await navigator.clipboard?.writeText(shareUrl).catch(() => undefined);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  }

  if (error) return <main className="min-h-screen bg-slate-50 px-4 py-24 text-center text-slate-900 dark:bg-[#080b12] dark:text-white"><p className="text-xl font-black">{error}</p><Link href={tr.href("/private-event/guest-lists")} className={`${secondaryButton} mt-6`}>{tr("My guest lists")}</Link></main>;
  if (!list) return <main className="min-h-screen bg-slate-50 px-4 py-16 dark:bg-[#080b12]"><div className="mx-auto h-96 max-w-5xl animate-pulse rounded-[2rem] bg-slate-200 dark:bg-white/10" /></main>;

  const bars = [
    { key: "female", label: tr("Ladies"), count: list.femaleCount, max: list.maxFemale, color: "bg-pink-400" },
    ...(list.audience === "female" ? [] : [{ key: "male", label: tr("Men"), count: list.maleCount, max: list.maxMale, color: "bg-cyan-400" }]),
  ];
  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-28 pt-20 text-slate-900 dark:bg-[#080b12] dark:text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-5xl">
        <Link href={tr.href("/private-event/guest-lists")} className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tr("My guest lists")}</Link>

        {justCreated ? <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100">{tr("Your guest list is live! Share the link below so people can join.")}</div> : null}

        <section className="mt-4 overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-xl shadow-slate-200/70 dark:border-white/10 dark:bg-[#11131a] dark:shadow-black/25 sm:flex">
          {list.imageUrl ? <FullPicture src={list.imageUrl} className="h-64 shrink-0 sm:h-auto sm:min-h-64 sm:w-72" /> : <div className="h-48 shrink-0 bg-gradient-to-br from-[#13263b] to-[#151222] sm:h-auto sm:w-72" />}
          <div className="flex-1 p-6">
            <div className="flex flex-wrap items-center gap-2"><StateBadge state={list.state} tr={tr} />{list.audience === "female" ? <LadiesBadge tr={tr} /> : null}{list.benefit ? <span className="text-sm font-bold text-cyan-700 dark:text-cyan-300">{list.benefit}</span> : null}</div>
            <h1 className="mt-2 text-2xl font-black sm:text-3xl">{list.title}</h1>
            {list.startsAt ? <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{formatWhen(list.startsAt, tr.locale)}</p> : null}
            <div className="mt-2 text-sm text-slate-600 dark:text-slate-300"><VenueLinks list={list} tr={tr} /></div>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{tr("List closes")} {formatWhen(list.closesAt, tr.locale)} · {tr("Up to")} {list.maxPerPerson} {tr("names per person")}</p>
            <div className="mt-4 space-y-3">
              <p className="flex items-center gap-2 text-sm font-black"><Users className="h-4 w-4" />{list.guestCount}{list.maxGuests !== null ? ` / ${list.maxGuests}` : ""} {tr("registered")}</p>
              {bars.map((bar) => (
                <div key={bar.key}>
                  <div className="flex justify-between text-sm font-bold"><span>{bar.label}</span><span>{bar.count} / {bar.max === null ? tr("Unlimited") : bar.max}</span></div>
                  {bar.max ? <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-slate-200 dark:bg-white/10"><div className={`h-full rounded-full ${bar.color}`} style={{ width: `${Math.min(100, Math.round((bar.count / bar.max) * 100))}%` }} /></div> : null}
                </div>
              ))}
            </div>
          </div>
        </section>

        {list.accessMode === "code" && list.accessCode ? (
          <section className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-3xl border border-cyan-200 bg-cyan-50 p-5 dark:border-cyan-400/20 dark:bg-cyan-400/10">
            <div>
              <p className="flex items-center gap-1.5 text-sm font-black text-cyan-900 dark:text-cyan-100"><KeyRound className="h-4 w-4" />{tr("Access code")}</p>
              <p className="mt-1 text-xs text-cyan-900/70 dark:text-cyan-100/70">{tr("Give this code to your customers. They need it to see and join the list.")}</p>
            </div>
            <p dir="ltr" className="font-mono text-3xl font-black tracking-[0.25em] text-cyan-950 dark:text-white">{list.accessCode}</p>
          </section>
        ) : null}

        <section className="mt-5 rounded-3xl border border-slate-200 bg-white p-5 dark:border-white/10 dark:bg-[#11131a]">
          <p className="text-sm font-black">{tr("Share link")}</p>
          <div className="mt-2 flex flex-col gap-2 sm:flex-row">
            <input readOnly value={shareUrl} dir="ltr" className={`${inputClass} flex-1`} onFocus={(event) => event.target.select()} />
            <button type="button" onClick={() => void copyLink()} className={secondaryButton}>{copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}{copied ? tr("Copied") : tr("Copy")}</button>
            <a href={`https://wa.me/?text=${encodeURIComponent(`${list.title}${list.benefit ? ` (${list.benefit})` : ""}\n${shareUrl}${list.accessMode === "code" && list.accessCode ? `\n${tr("Access code")}: ${list.accessCode}` : ""}`)}`} target="_blank" rel="noreferrer" className={secondaryButton}><Share2 className="h-4 w-4" />WhatsApp</a>
            <a href={tr.href(`/guest-list/${list.code}`)} className={secondaryButton}><ExternalLink className="h-4 w-4" />{tr("View")}</a>
          </div>
        </section>

        <div className="mt-5 flex flex-wrap gap-2">
          <a href={`/api/guest-lists/mine/${list.id}/export`} className={primaryButton}><Download className="h-4 w-4" />{tr("Download list (Excel)")}</a>
          {list.status === "open" ? <button type="button" disabled={busy} onClick={() => void setStatus("closed")} className={secondaryButton}><Lock className="h-4 w-4" />{tr("Close list now")}</button> : <button type="button" disabled={busy} onClick={() => void setStatus("open")} className={secondaryButton}><Unlock className="h-4 w-4" />{tr("Open list again")}</button>}
          <button type="button" onClick={() => setEditing((value) => !value)} className={secondaryButton}><Pencil className="h-4 w-4" />{editing ? tr("Cancel editing") : tr("Edit details")}</button>
          <button type="button" onClick={() => void deleteList()} className={`${secondaryButton} text-red-600 dark:text-red-300`}><Trash2 className="h-4 w-4" />{tr("Delete")}</button>
        </div>

        {editing ? <div className="mt-5 rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#11131a]"><GuestListForm tr={tr} initial={list} submitLabel={tr("Save changes")} onSaved={(saved) => { setList(saved); setEditing(false); }} /></div> : null}

        <section className="mt-5 rounded-3xl border border-slate-200 bg-white dark:border-white/10 dark:bg-[#11131a]">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 p-5 dark:border-white/10">
            <div className="flex gap-2" role="tablist">
              {(["female", "male"] as const).filter((option) => option === "female" || list.audience !== "female" || male.length > 0).map((option) => (
                <button key={option} type="button" role="tab" aria-selected={tab === option} onClick={() => setTab(option)} className={`h-10 rounded-xl px-4 text-sm font-black transition ${tab === option ? (option === "female" ? "bg-pink-100 text-pink-800 dark:bg-pink-400/20 dark:text-pink-100" : "bg-cyan-100 text-cyan-900 dark:bg-cyan-400/20 dark:text-cyan-100") : "text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-white/10"}`}>{option === "female" ? tr("Female list") : tr("Male list")} ({option === "female" ? female.length : male.length})</button>
              ))}
            </div>
            <div className="relative w-full sm:w-72"><Search className="pointer-events-none absolute start-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={tr("Search name or phone")} className={`${inputClass} h-10 ps-9`} /></div>
          </div>
          {shown.length === 0 ? <p className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">{entries.length === 0 ? tr("No one has joined yet. Share the link to get started.") : tr("No names on this list yet.")}</p> : (
            <div className="overflow-x-auto">
              <table className="w-full text-start text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500 dark:bg-white/[0.03] dark:text-slate-400"><tr><th className="px-5 py-3 text-start">#</th><th className="px-5 py-3 text-start">{tr("Name")}</th><th className="px-5 py-3 text-start">{tr("Phone")}</th><th className="hidden px-5 py-3 text-start md:table-cell">{tr("Added by")}</th><th className="hidden px-5 py-3 text-start sm:table-cell">{tr("Time")}</th><th /></tr></thead>
                <tbody className="divide-y divide-slate-200 dark:divide-white/10">
                  {filtered.map((entry) => (
                    <tr key={entry.id}>
                      <td className="px-5 py-3 text-slate-400">{shown.indexOf(entry) + 1}</td>
                      <td className="px-5 py-3 font-bold">{entry.name}</td>
                      <td className="px-5 py-3" dir="ltr"><a href={`tel:${entry.phone.replace(/[^\d+]/g, "")}`} className="hover:underline">{entry.phone}</a></td>
                      <td className="hidden max-w-[16rem] truncate px-5 py-3 text-slate-500 dark:text-slate-400 md:table-cell">{entry.addedBy}</td>
                      <td className="hidden px-5 py-3 text-slate-500 dark:text-slate-400 sm:table-cell">{formatWhen(entry.createdAt, tr.locale)}</td>
                      <td className="px-3 py-3 text-end"><button type="button" onClick={() => void removeEntry(entry)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-400/10" aria-label={tr("Remove")}><Trash2 className="h-4 w-4" /></button></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
