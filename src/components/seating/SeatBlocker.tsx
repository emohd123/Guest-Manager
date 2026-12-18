"use client";

import { useEffect, useMemo, useState } from "react";
import { Ban, Check, Loader2, RotateCcw } from "lucide-react";
import { trpc } from "@/lib/trpc/client";
import { CustomerHallMap } from "@/components/seating/CustomerHallMap";

/**
 * Organizer tool on the event overview: tap tables or seats to block them so
 * nobody can buy them, tap again to put them back on sale. Sold seats and
 * seats in someone's checkout right now can't be changed here.
 */
export function SeatBlocker({ eventId, eventTitle, currency }: { eventId: string; eventTitle: string; currency: string }) {
  const utils = trpc.useUtils();
  const { data: plan, dataUpdatedAt } = trpc.seating.get.useQuery({ eventId });
  const [savedOk, setSavedOk] = useState(0);
  const save = trpc.seating.setBlocked.useMutation({
    onSuccess: (fresh) => {
      utils.seating.get.setData({ eventId }, fresh as any);
      setSavedOk((n) => n + 1);
    },
  });
  return (
    <SeatBlockerView
      plan={plan}
      dataUpdatedAt={dataUpdatedAt}
      eventTitle={eventTitle}
      currency={currency}
      saving={save.isPending}
      error={save.error?.message ?? null}
      savedOk={savedOk}
      onSave={(blockedSeatIds) => save.mutate({ eventId, blockedSeatIds })}
    />
  );
}

export function SeatBlockerView({
  plan,
  dataUpdatedAt,
  eventTitle,
  currency,
  saving,
  error,
  savedOk,
  onSave,
}: {
  plan: unknown;
  dataUpdatedAt: number;
  eventTitle: string;
  currency: string;
  saving: boolean;
  error: string | null;
  savedOk: number;
  onSave: (blockedSeatIds: string[]) => void;
}) {
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    if (savedOk) setSaved(true);
  }, [savedOk]);

  const seats = useMemo(
    () =>
      ((plan as any)?.sections ?? []).flatMap((section: any) =>
        (section.rows ?? []).flatMap((row: any) => row.seats ?? []),
      ) as any[],
    [plan],
  );
  const savedBlocked = useMemo(
    () => seats.filter((seat) => seat.inventory_status === "blocked").map((seat) => seat.id as string),
    [seats],
  );
  useEffect(() => {
    setBlocked(savedBlocked);
  }, [savedBlocked]);

  // On this map blocked seats show as picked; only sold and in-checkout seats are locked.
  const mapPlan = useMemo(() => {
    if (!plan) return null;
    const now = dataUpdatedAt;
    return {
      ...(plan as any),
      sections: ((plan as any).sections ?? []).map((section: any) => ({
        ...section,
        rows: (section.rows ?? []).map((row: any) => ({
          ...row,
          seats: (row.seats ?? []).map((seat: any) => {
            const holds = Array.isArray(seat.seat_holds) ? seat.seat_holds : seat.seat_holds ? [seat.seat_holds] : [];
            const held = holds.some((hold: any) => hold.status === "pending" && new Date(hold.expires_at).getTime() > now);
            return { ...seat, inventory_status: "available", unavailable: Boolean(seat.sold_ticket_id) || held };
          }),
        })),
      })),
    };
  }, [plan, dataUpdatedAt]);

  if (!plan || !mapPlan || !seats.length || !blocked) return null;

  const sold = seats.filter((seat) => seat.sold_ticket_id).length;
  const changed = blocked.length !== savedBlocked.length || blocked.some((id) => !savedBlocked.includes(id));
  const tables = ((plan as any).metadata?.tables ?? {}) as Record<string, unknown>;
  const isTables = Object.keys(tables).length > 0;
  const blockedTables = ((plan as any).sections ?? []).filter(
    (section: any) =>
      tables[section.name] &&
      (section.rows ?? []).every((row: any) => (row.seats ?? []).every((seat: any) => blocked.includes(seat.id))),
  ).length;
  const what = isTables ? "tables and seats" : "seats";

  return (
    <section
      data-seat-blocker
      className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900/60 sm:p-8"
    >
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h3 className="flex items-center gap-2 text-xl font-black text-slate-900 dark:text-white">
            <Ban className="h-5 w-5 text-rose-500" /> Block {what}
          </h3>
          <p className="mt-1 max-w-xl text-sm text-slate-500 dark:text-slate-400">
            Tap a {isTables ? "table or seat" : "seat"} to block it, so nobody can buy it. Tap it again to put it back on
            sale, then press Save. Sold seats can&apos;t be blocked.
          </p>
        </div>
        <div className="flex flex-wrap gap-2 text-xs font-bold">
          <span className="rounded-full bg-rose-50 px-3 py-1.5 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200">
            {isTables ? `${blockedTables} tables · ` : ""}
            {blocked.length} seats blocked
          </span>
          <span className="rounded-full bg-slate-100 px-3 py-1.5 text-slate-700 dark:bg-white/10 dark:text-slate-200">
            {sold} sold
          </span>
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200">
            {Math.max(0, seats.length - sold - blocked.length)} on sale
          </span>
        </div>
      </div>

      <div className="mt-4 overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10">
        <CustomerHallMap
          plan={mapPlan}
          blockMode
          selectedSeatIds={blocked}
          onChange={(ids) => {
            setSaved(false);
            setBlocked(ids);
          }}
          currency={currency}
          locale="en"
          eventContext={{ title: eventTitle, date: "", time: "", location: "" }}
        />
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!changed || saving}
          onClick={() => onSave(blocked)}
          className="inline-flex items-center gap-2 rounded-full bg-rose-600 px-5 py-2.5 text-sm font-black text-white shadow disabled:opacity-40"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Ban className="h-4 w-4" />} Save blocked {what}
        </button>
        {changed ? (
          <button
            type="button"
            onClick={() => setBlocked(savedBlocked)}
            className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 px-4 py-2 text-sm font-bold text-slate-700 dark:border-white/10 dark:text-slate-200"
          >
            <RotateCcw className="h-4 w-4" /> Undo changes
          </button>
        ) : null}
        {blocked.length ? (
          <button
            type="button"
            onClick={() => {
              setSaved(false);
              setBlocked([]);
            }}
            className="text-sm font-bold text-slate-500 underline-offset-2 hover:underline"
          >
            Put everything back on sale
          </button>
        ) : null}
        {saved && !changed ? (
          <span className="inline-flex items-center gap-1 text-sm font-bold text-emerald-600">
            <Check className="h-4 w-4" /> Saved. Buyers can no longer pick the blocked ones.
          </span>
        ) : null}
        {error ? <span className="text-sm font-bold text-rose-600">{error}</span> : null}
      </div>
    </section>
  );
}
