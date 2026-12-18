"use client";

import { usePublicCopy } from "@/lib/use-public-copy";
import { FormEvent, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, CalendarDays, CheckCircle2, Clock3, Gift, KeyRound, LogIn, Unlock, Plus, Settings2, Trash2, Users, X } from "lucide-react";
import { ByLine, CodeBadge, GuestListVideo, formatWhen, GenderPicker, overallLeft, inputClass, LadiesBadge, loginHref, primaryButton, secondaryButton, spotsText, StateBadge, VenueLinks, type PublicGuestList } from "@/components/guest-lists/shared";

type Entry = { id: string; name: string; phone: string; gender: "male" | "female" | null; createdAt: string };
type Payload = { guestList: PublicGuestList; wrongCode?: boolean; signedIn: boolean; isHost: boolean; hostListId: string | null; myEntries: Entry[] };
type Row = { name: string; phone: string; gender: "male" | "female" | "" };

export default function GuestListPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = use(params);
  const tr = usePublicCopy();
  const [data, setData] = useState<Payload | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [rows, setRows] = useState<Row[]>([{ name: "", phone: "", gender: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  // Access code for lists that need one: from ?code= in the link, or remembered in this browser tab.
  const [accessCode, setAccessCode] = useState<string | null>(null);
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [checking, setChecking] = useState(false);
  const storageKey = `guest-list-code:${code}`;
  useEffect(() => {
    const fromLink = new URLSearchParams(window.location.search).get("code");
    setAccessCode(fromLink || window.sessionStorage.getItem(storageKey) || "");
  }, [storageKey]);

  const load = useCallback(async () => {
    if (accessCode === null) return;
    const query = accessCode ? `?accessCode=${encodeURIComponent(accessCode)}` : "";
    const response = await fetch(`/api/guest-lists/public/${encodeURIComponent(code)}${query}`, { cache: "no-store" }).catch(() => null);
    if (!response?.ok) { setNotFound(true); return; }
    const payload = (await response.json()) as Payload;
    if (accessCode && !payload.guestList.locked) window.sessionStorage.setItem(storageKey, accessCode);
    if (payload.wrongCode) window.sessionStorage.removeItem(storageKey);
    setData(payload);
  }, [code, accessCode, storageKey]);
  useEffect(() => { void load(); }, [load]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    const value = codeInput.trim().toUpperCase();
    if (!value) { setCodeError(tr("Please enter the access code.")); return; }
    setChecking(true); setCodeError("");
    const response = await fetch(`/api/guest-lists/public/${encodeURIComponent(code)}?accessCode=${encodeURIComponent(value)}`, { cache: "no-store" }).catch(() => null);
    const payload = response?.ok ? ((await response.json()) as Payload) : null;
    setChecking(false);
    if (!payload || payload.guestList.locked) { setCodeError(tr("That code isn't right. Please check it with the host.")); return; }
    window.sessionStorage.setItem(storageKey, value);
    setAccessCode(value);
    setData(payload);
  }

  const list = data?.guestList;
  const canAddMore = list ? Math.min(list.maxPerPerson - (data?.myEntries.length ?? 0), overallLeft(list) ?? Infinity) : 0;

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setError(""); setSuccess("");
    const ladiesOnly = list?.audience === "female";
    const people = rows.filter((row) => row.name.trim() || row.phone.trim()).map((row) => ({ ...row, gender: ladiesOnly ? "female" : row.gender }));
    if (people.some((row) => !row.gender)) { setBusy(false); setError(tr("Please choose male or female for every person.")); return; }
    const response = await fetch(`/api/guest-lists/public/${encodeURIComponent(code)}/register`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ people, accessCode: accessCode || undefined }) }).catch(() => null);
    const payload = response ? await response.json().catch(() => ({})) : {};
    setBusy(false);
    if (!response?.ok) {
      if (payload.reason === "sign_in") { window.location.assign(loginHref()); return; }
      setError(tr(payload.error ?? "Please try again."));
      return;
    }
    setRows([{ name: "", phone: "", gender: "" }]);
    setSuccess(people.length === 1 ? tr("You're on the guest list!") : `${people.length} ${tr("names added to the guest list!")}`);
    await load();
  }

  async function remove(entryId: string) {
    if (!window.confirm(tr("Remove this name from the guest list?"))) return;
    const response = await fetch(`/api/guest-lists/public/${encodeURIComponent(code)}/register`, { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entryId }) }).catch(() => null);
    if (!response?.ok) { const payload = response ? await response.json().catch(() => ({})) : {}; setError(tr(payload.error ?? "Please try again.")); return; }
    setSuccess(""); await load();
  }

  if (notFound) {
    return <main className="min-h-screen bg-slate-50 px-4 py-24 text-center text-slate-900 dark:bg-[#080b12] dark:text-white"><h1 className="text-2xl font-black">{tr("This guest list was not found.")}</h1><Link href={tr.href("/private-event")} className={`${secondaryButton} mt-6`}><ArrowLeft className="h-4 w-4" />{tr("Private events")}</Link></main>;
  }
  if (!data || !list) {
    return <main className="min-h-screen bg-slate-50 px-4 py-16 dark:bg-[#080b12]"><div className="mx-auto h-96 max-w-3xl animate-pulse rounded-[2rem] bg-slate-200 dark:bg-white/10" /></main>;
  }

  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-28 pt-20 text-slate-900 dark:bg-[#080b12] dark:text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-3xl">
        <Link href={tr.href("/private-event")} className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tr("Private events")}</Link>

        <section className="mt-4 overflow-hidden rounded-[2rem] border border-slate-200 bg-white shadow-xl shadow-slate-200/70 dark:border-white/10 dark:bg-[#11131a] dark:shadow-black/25">
          {list.imageUrl ? (
            <div className="relative overflow-hidden bg-[#0b0d14]">
              <div aria-hidden className="absolute inset-0 scale-110 bg-cover bg-center opacity-60 blur-2xl" style={{ backgroundImage: `url(${list.imageUrl})` }} />
              <img src={list.imageUrl} alt="" className="relative mx-auto block h-auto max-h-[85vh] w-auto max-w-full" />
            </div>
          ) : <div className="h-40 bg-[radial-gradient(circle_at_20%_0%,rgba(34,211,238,0.25),transparent_37%),linear-gradient(135deg,#13263b,#090c14_66%,#151222)]" />}
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-center gap-2"><StateBadge state={list.state} tr={tr} />{list.audience === "female" ? <LadiesBadge tr={tr} /> : null}{list.accessMode === "code" ? <CodeBadge tr={tr} /> : null}<span className="text-xs font-black uppercase tracking-[0.18em] text-cyan-700 dark:text-cyan-300">{tr("Guest list")}</span></div>
            <h1 className="mt-3 text-3xl font-black tracking-tight sm:text-4xl">{list.title}</h1>
            {list.byName ? <ByLine name={list.byName} tr={tr} className="mt-2 text-sm" /> : null}
            {list.locked ? (
              <form onSubmit={unlock} className="mt-6 rounded-2xl border border-cyan-200 bg-cyan-50 p-5 dark:border-cyan-400/20 dark:bg-cyan-400/10">
                <p className="flex items-center gap-2 text-lg font-black"><KeyRound className="h-5 w-5 text-cyan-600 dark:text-cyan-300" />{tr("This guest list needs a code")}</p>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{tr("Enter the access code you got from the host to see the details and join.")}</p>
                <div className="mt-4 flex gap-2">
                  <input value={codeInput} onChange={(event) => setCodeInput(event.target.value.toUpperCase())} placeholder={tr("Access code")} aria-label={tr("Access code")} autoCapitalize="characters" autoComplete="off" dir="ltr" maxLength={20} className={`${inputClass} min-w-0 flex-1 font-mono text-lg font-black tracking-[0.2em] placeholder:font-sans placeholder:text-sm placeholder:font-semibold placeholder:tracking-normal`} />
                  <button type="submit" disabled={checking} className="inline-flex h-12 shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-br from-cyan-500 to-cyan-700 px-4 text-sm font-black text-white shadow-md shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-60"><Unlock className="h-4 w-4" />{checking ? tr("Checking...") : tr("Unlock")}</button>
                </div>
                {codeError || data.wrongCode ? <p className="mt-3 text-sm font-bold text-red-700 dark:text-red-300">{codeError || tr("That code isn't right. Please check it with the host.")}</p> : null}
              </form>
            ) : null}
            {list.locked ? null : <>
            {list.benefit ? <div className="mt-5 flex items-start gap-3 rounded-2xl bg-cyan-50 p-4 text-cyan-950 dark:bg-cyan-300/10 dark:text-cyan-50"><Gift className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" /><div><p className="text-xs font-black uppercase tracking-[0.16em] text-cyan-700 dark:text-cyan-300">{tr("Guest list benefit")}</p><p className="mt-1 text-lg font-black">{list.benefit}</p></div></div> : null}
            {list.videoUrl ? <GuestListVideo src={list.videoUrl} poster={list.imageUrl} className="mt-5" /> : null}
            <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2">
              {list.startsAt ? <p className="flex items-center gap-2"><CalendarDays className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />{formatWhen(list.startsAt, tr.locale)}</p> : null}
              <p className="flex items-center gap-2"><Clock3 className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />{tr("List closes")} {formatWhen(list.closesAt, tr.locale)}</p>
              <p className="flex items-center gap-2"><Users className="h-4 w-4 text-cyan-600 dark:text-cyan-300" />{list.state === "open" ? (spotsText(list, tr) || tr("Open now")) : list.state === "full" ? tr("The guest list is full") : tr("The guest list is closed")}</p>
            </div>
            <div className="mt-5 text-sm"><VenueLinks list={list} tr={tr} /></div>
            {list.description ? <p className="mt-5 whitespace-pre-line text-sm leading-7 text-slate-600 dark:text-slate-300">{list.description}</p> : null}
            </>}
            {data.isHost && data.hostListId ? <Link href={tr.href(`/private-event/guest-lists/${data.hostListId}`)} className={`${secondaryButton} mt-6`}><Settings2 className="h-4 w-4" />{tr("Manage this guest list")}</Link> : null}
          </div>
        </section>

        {success ? <div className="mt-6 flex items-center gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 font-bold text-emerald-900 dark:border-emerald-400/20 dark:bg-emerald-400/10 dark:text-emerald-100"><CheckCircle2 className="h-5 w-5" />{success}</div> : null}

        {data.myEntries.length > 0 ? (
          <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#11131a]">
            <h2 className="text-lg font-black">{tr("Names you added")}</h2>
            <ul className="mt-4 divide-y divide-slate-200 dark:divide-white/10">
              {data.myEntries.map((entry) => (
                <li key={entry.id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0"><p className="truncate font-bold">{entry.name}{entry.gender ? <span className={`ms-2 rounded-full px-2 py-0.5 text-xs font-black ${entry.gender === "female" ? "bg-pink-100 text-pink-800 dark:bg-pink-400/15 dark:text-pink-200" : "bg-cyan-100 text-cyan-900 dark:bg-cyan-400/15 dark:text-cyan-100"}`}>{entry.gender === "female" ? tr("Female") : tr("Male")}</span> : null}</p><p className="text-sm text-slate-500 dark:text-slate-400" dir="ltr">{entry.phone}</p></div>
                  {list.state !== "closed" ? <button type="button" onClick={() => void remove(entry.id)} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-400/10" aria-label={tr("Remove")}><Trash2 className="h-4 w-4" /></button> : null}
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {list.locked ? null : <section className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#11131a]">
          {list.state !== "open" ? (
            <p className="text-center font-bold text-slate-600 dark:text-slate-300">{list.state === "full" ? tr("Sorry, this guest list is full.") : tr("Sorry, this guest list is closed.")}</p>
          ) : !data.signedIn ? (
            <div className="text-center">
              <h2 className="text-xl font-black">{tr("Join the guest list")}</h2>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{tr("Sign in or create a free iTicket account to add your name.")}</p>
              <a href={loginHref()} className={`${primaryButton} mt-5`}><LogIn className="h-4 w-4" />{tr("Sign in to join")}</a>
            </div>
          ) : canAddMore <= 0 ? (
            <p className="text-center font-bold text-slate-600 dark:text-slate-300">{tr("You've added the most names allowed for one person.")}</p>
          ) : (
            <form onSubmit={submit}>
              <h2 className="text-xl font-black">{data.myEntries.length > 0 ? tr("Add more names") : tr("Join the guest list")}</h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">{list.audience === "female" ? <span className="font-bold text-pink-700 dark:text-pink-300">{tr("This guest list is for ladies only.")} </span> : null}{tr("Add a name and phone number for each person.")} {tr("You can add up to")} {canAddMore}.</p>
              <div className="mt-5 space-y-3">
                {rows.map((row, index) => (
                  <div key={index} className="rounded-2xl border border-slate-200 p-3 dark:border-white/10">
                    <div className="mb-2 flex items-center justify-between px-1 text-xs font-black uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                      <span>{tr("Person")} {index + 1}</span>
                      {rows.length > 1 ? <button type="button" onClick={() => setRows((all) => all.filter((_, i) => i !== index))} className="flex items-center gap-1 rounded-lg px-2 py-1 normal-case tracking-normal text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-white/10" aria-label={tr("Remove")}><X className="h-3.5 w-3.5" />{tr("Remove")}</button> : null}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input className={inputClass} placeholder={tr("Full name")} value={row.name} autoComplete={index === 0 ? "name" : "off"} onChange={(event) => setRows((all) => all.map((item, i) => i === index ? { ...item, name: event.target.value } : item))} />
                      <input className={inputClass} placeholder={tr("Phone number")} inputMode="tel" dir="ltr" value={row.phone} autoComplete={index === 0 ? "tel" : "off"} onChange={(event) => setRows((all) => all.map((item, i) => i === index ? { ...item, phone: event.target.value } : item))} />
                    </div>
                    {list.audience === "female" ? null : <div className="mt-2"><GenderPicker value={row.gender} tr={tr} full={{ male: list.maleLeft === 0, female: list.femaleLeft === 0 }} onChange={(gender) => setRows((all) => all.map((item, i) => i === index ? { ...item, gender } : item))} /></div>}
                  </div>
                ))}
              </div>
              {rows.length < canAddMore ? <button type="button" onClick={() => setRows((all) => [...all, { name: "", phone: "", gender: "" }])} className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-cyan-700 hover:text-cyan-900 dark:text-cyan-300"><Plus className="h-4 w-4" />{tr("Add another person")}</button> : null}
              {error ? <p className="mt-4 rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700 dark:bg-red-400/10 dark:text-red-200">{error}</p> : null}
              <button type="submit" disabled={busy} className={`${primaryButton} mt-5 w-full`}>{busy ? tr("Adding...") : rows.length > 1 ? `${tr("Add")} ${rows.length} ${tr("names")}` : tr("Add me to the guest list")}</button>
            </form>
          )}
        </section>}
      </div>
    </main>
  );
}
