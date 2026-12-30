"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Download, Gift, Loader2, Search, Trophy } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc/client";
import { cn } from "@/lib/utils";

const bahrain = (value: Date | string, options: Intl.DateTimeFormatOptions) => new Date(value).toLocaleString("en-GB", { timeZone: "Asia/Bahrain", hour12: true, ...options });
const moment = { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" } as const;

export default function DrawEntriesPage() {
  const id = decodeURIComponent(String(useParams().id));
  const utils = trpc.useUtils();
  const query = trpc.draws.entries.useQuery({ id }, { refetchInterval: 60_000 });
  const [search, setSearch] = useState("");
  const [confirming, setConfirming] = useState(false);
  const pick = trpc.draws.pickWinner.useMutation({
    onSuccess: (winner) => { toast.success(`The winner is ${winner.name}`); void utils.draws.entries.invalidate({ id }); },
    onError: (error) => { toast.error(error.message); },
    onSettled: () => setConfirming(false),
  });
  const saveTags = trpc.draws.setTags.useMutation({
    onSuccess: () => { toast.success("Tags saved"); },
    onError: (error) => { toast.error(error.message); },
    onSettled: () => { void utils.draws.entries.invalidate({ id }); },
  });
  const excel = trpc.draws.exportExcel.useMutation({
    onSuccess: ({ filename, base64 }) => {
      const url = URL.createObjectURL(new Blob([Uint8Array.from(atob(base64), (char) => char.charCodeAt(0))], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
    onError: (error) => { toast.error(error.message); },
  });

  const entries = query.data?.entries ?? [];
  const winners = entries.filter((entry) => entry.wonAt).sort((a, b) => +new Date(b.wonAt!) - +new Date(a.wonAt!));
  const words = search.trim().toLowerCase();
  const digits = words.replace(/\D/g, "");
  const shown = entries.filter((entry) => !words || [entry.name, entry.instagram, entry.email, entry.reference].some((text) => text.toLowerCase().includes(words.replace(/^@/, ""))) || (digits.length > 2 && entry.phone.includes(digits)));

  return (
    <div className="space-y-8 pb-20">
      <div>
        <Link href="/dashboard/whats-on" className="inline-flex min-h-9 items-center gap-2 text-sm font-bold text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />What&apos;s on in Bahrain</Link>
        <h1 className="mt-2 text-4xl font-black tracking-tighter">Draw entries</h1>
        {query.data ? <p className="mt-2 text-sm text-muted-foreground">{query.data.title} · {query.data.draw.tickets} tickets · {query.data.open ? "Closes" : "Closed"} {bahrain(query.data.draw.closes, { ...moment, weekday: "short" })} Bahrain time</p> : null}
      </div>

      {query.isLoading ? <div className="theme-panel rounded-3xl p-8 text-muted-foreground">Loading entries…</div> : null}
      {query.error ? <div role="alert" className="theme-panel rounded-3xl p-8">{query.error.message}</div> : null}

      {query.data ? (
        <>
          <div className="theme-panel flex flex-wrap items-center gap-x-8 gap-y-4 rounded-3xl p-5">
            <div><p className="text-4xl font-black tracking-tighter">{entries.length}</p><p className="text-sm text-muted-foreground">{entries.length === 1 ? "person entered" : "people entered"}</p></div>
            <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
              <Button variant="outline" disabled={!entries.length || excel.isPending} onClick={() => excel.mutate({ id })}>{excel.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Download Excel</Button>
              {confirming ? (
                <>
                  <span className="text-sm">{winners.length ? "Pick one more person?" : "Pick the winner now?"}</span>
                  <Button disabled={pick.isPending} onClick={() => pick.mutate({ id })}>{pick.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Yes, pick</Button>
                  <Button variant="ghost" disabled={pick.isPending} onClick={() => setConfirming(false)}>Cancel</Button>
                </>
              ) : <Button disabled={query.data.open || entries.length === winners.length} onClick={() => setConfirming(true)}><Trophy className="mr-2 h-4 w-4" />{winners.length ? "Pick another winner" : "Pick a winner"}</Button>}
            </div>
            <p className="w-full text-sm text-muted-foreground">{query.data.open ? "You can pick the winner after the draw closes. First type how many different friends each person tagged on Instagram. Everyone starts at 1." : winners.length ? "If the winner doesn't answer or doesn't follow the rules, pick another one." : "The winner is picked at random. Each tag is one chance."}</p>
          </div>

          {winners.map((winner, index) => (
            <div key={winner.id} className={cn("theme-panel flex flex-wrap items-center gap-4 rounded-3xl p-5", index ? "opacity-70" : "border-amber-400")}>
              <Trophy className="h-8 w-8 shrink-0 text-amber-500" />
              <div className="min-w-0 flex-1 basis-56"><p className="text-xs font-bold text-muted-foreground">{index ? "Picked before" : "Winner"} · {bahrain(winner.wonAt!, moment)}</p><p className="text-xl font-black">{winner.name}</p><p className="font-mono text-sm text-muted-foreground">{winner.reference}</p></div>
              <p className="text-sm"><a dir="ltr" className="font-bold underline-offset-4 hover:underline" href={`tel:${winner.phone}`}>{winner.phone}</a><br /><a className="underline-offset-4 hover:underline" href={`https://www.instagram.com/${winner.instagram}/`} target="_blank" rel="noopener noreferrer">@{winner.instagram}</a></p>
            </div>
          ))}

          {entries.length ? (
            <div className="space-y-4">
              {winners.length ? null : <TagList id={id} />}
              <div className="relative max-w-md"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search entries" placeholder="Search name, mobile, Instagram, email or reference" className="pl-9" value={search} onChange={(event) => setSearch(event.target.value)} /></div>
              <div className="theme-panel overflow-x-auto rounded-3xl">
                <table className="w-full min-w-[820px] text-left text-sm">
                  <thead className="text-xs text-muted-foreground"><tr>{["Reference", "Name", "Mobile", "Instagram", "Tags", "Email", "Entered"].map((title) => <th key={title} scope="col" className="px-4 py-3 font-bold">{title}</th>)}</tr></thead>
                  <tbody>
                    {shown.map((entry) => (
                      <tr key={entry.id} className="border-t border-border">
                        <td className="whitespace-nowrap px-4 py-3 font-mono text-muted-foreground">{entry.reference}</td>
                        <td className="px-4 py-3 font-bold">{entry.name}{entry.wonAt ? <Trophy aria-label="Winner" className="ml-2 inline h-4 w-4 text-amber-500" /> : null}</td>
                        <td className="whitespace-nowrap px-4 py-3">{entry.phone}</td>
                        <td className="px-4 py-3"><a className="underline-offset-4 hover:underline" href={`https://www.instagram.com/${entry.instagram}/`} target="_blank" rel="noopener noreferrer">@{entry.instagram}</a></td>
                        <td className="px-4 py-2"><TagsBox key={entry.tags} name={entry.name} value={entry.tags} disabled={winners.length > 0} onSave={(tags) => saveTags.mutate({ id, entryId: entry.id, tags })} /></td>
                        <td className="px-4 py-3">{entry.email}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{bahrain(entry.createdAt, moment)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {!shown.length ? <p className="p-6 text-sm text-muted-foreground">Nobody matches this search.</p> : null}
              </div>
            </div>
          ) : <EmptyState icon={Gift} title="No entries yet" description="People who register for the draw in the app appear here." />}
        </>
      ) : null}
    </div>
  );
}

/** Saves when the person leaves the box or presses Enter. */
function TagsBox({ name, value, disabled, onSave }: { name: string; value: number; disabled: boolean; onSave: (tags: number) => void }) {
  const [text, setText] = useState(String(value));
  const save = () => {
    const tags = Math.min(999, Math.max(1, Math.floor(Number(text)) || 1));
    setText(String(tags));
    if (tags !== value) onSave(tags);
  };
  return <Input type="number" min={1} max={999} aria-label={`Friends tagged by ${name}`} disabled={disabled} className="h-9 w-20" value={text} onChange={(event) => setText(event.target.value)} onBlur={save} onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }} />;
}

/** Fills in everyone's tags at once from a pasted list. */
function TagList({ id }: { id: string }) {
  const utils = trpc.useUtils();
  const [text, setText] = useState("");
  const save = trpc.draws.setTagList.useMutation({
    onSuccess: () => { setText(""); void utils.draws.entries.invalidate({ id }); },
    onError: (error) => { toast.error(error.message); },
  });
  const names = (list: string[]) => list.slice(0, 30).map((name) => `@${name}`).join(", ") + (list.length > 30 ? ` and ${list.length - 30} more` : "");
  const result = save.data;
  return (
    <details className="theme-panel rounded-3xl p-5">
      <summary className="cursor-pointer font-bold">Fill in all tags at once</summary>
      <div className="mt-4 space-y-3 text-sm">
        <label htmlFor="tag-list" className="block text-muted-foreground">Paste one person on each line: the Instagram username, then the number of friends tagged. People not on the list keep their number.</label>
        <textarea id="tag-list" dir="ltr" rows={5} className="w-full rounded-2xl border border-border bg-background p-3 font-mono text-sm" placeholder={"@username 3\n@another.name 5"} value={text} onChange={(event) => setText(event.target.value)} />
        <Button disabled={!text.trim() || save.isPending} onClick={() => save.mutate({ id, text })}>{save.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}Save tags</Button>
        {result ? (
          <div role="status" className="space-y-1">
            <p className="font-bold">Tags saved for {result.saved} {result.saved === 1 ? "person" : "people"}.</p>
            {result.notEntered.length ? <p>Tagged friends but did not register in the app: {names(result.notEntered)}</p> : null}
            {result.twice.length ? <p>The same Instagram is on more than one entry, please check: {names(result.twice)}</p> : null}
            {result.unread.length ? <p>Could not read these lines: {result.unread.slice(0, 10).join(" | ")}</p> : null}
          </div>
        ) : null}
      </div>
    </details>
  );
}
