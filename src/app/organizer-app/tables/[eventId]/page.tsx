"use client";

import { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CustomerHallMap } from "@/components/seating/CustomerHallMap";

type AppGlobals = { __ITICKET_APP__?: { token?: string | null; theme?: "dark" | "light" } };
type Note = { text: string; tone: "ok" | "warn" } | null;

/**
 * The app's Tables tab shows this page: the same 2D seat map as the website.
 * Tapping a table or seat closes it at once (nobody can buy it online), tapping
 * again reopens it. The organizer's app sign-in is passed in by the app.
 */
export default function OrganizerTablesMapPage({ params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = use(params);
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState<Note>(null);
  const [saving, setSaving] = useState(false);
  const loadedAt = useRef(0);

  const token = () => (typeof window === "undefined" ? null : (window as unknown as AppGlobals).__ITICKET_APP__?.token ?? null);
  const api = `/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/seats?plan=1`;

  const load = useCallback(async () => {
    const auth = token();
    if (!auth) return setError("Open this page from the iTicket app.");
    try {
      const response = await fetch(api, { headers: { Authorization: `Bearer ${auth}`, "x-iticket-native": "1" }, cache: "no-store" });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to load the tables.");
      loadedAt.current = Date.now();
      setData(payload);
      setError("");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load the tables.");
    }
  }, [api]);

  useEffect(() => {
    document.documentElement.dataset.appEmbed = "1";
    const theme = (window as unknown as AppGlobals).__ITICKET_APP__?.theme;
    if (theme === "dark") document.documentElement.classList.add("dark");
    void load();
    const timer = window.setInterval(() => void load(), 15_000);
    return () => window.clearInterval(timer);
  }, [load]);

  const plan = data?.plan;
  const blocked = useMemo(
    () =>
      ((plan?.sections ?? []) as any[]).flatMap((section) =>
        (section.rows ?? []).flatMap((row: any) => (row.seats ?? []).filter((seat: any) => seat.inventory_status === "blocked").map((seat: any) => seat.id as string)),
      ),
    [plan],
  );
  // Blocked seats show as "picked"; only sold seats and seats being paid for are locked.
  const mapPlan = useMemo(() => {
    if (!plan) return null;
    const now = loadedAt.current;
    return {
      ...plan,
      sections: (plan.sections ?? []).map((section: any) => ({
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
  }, [plan]);

  const nameOf = (ids: string[]) => {
    const tables = (plan?.metadata?.tables ?? {}) as Record<string, { number?: number }>;
    for (const section of (plan?.sections ?? []) as any[]) {
      const seats = (section.rows ?? []).flatMap((row: any) => row.seats ?? []);
      if (!seats.some((seat: any) => ids.includes(seat.id))) continue;
      const table = tables[section.name];
      if (table?.number != null) return `Table ${table.number}`;
      if (ids.length === 1) {
        for (const row of section.rows ?? []) {
          const seat = (row.seats ?? []).find((item: any) => item.id === ids[0]);
          if (seat) return `${section.name}, row ${row.label} seat ${seat.label}`;
        }
      }
      return section.name;
    }
    return "That seat";
  };

  async function onChange(next: string[]) {
    const auth = token();
    if (!auth || saving) return;
    const toClose = next.filter((id) => !blocked.includes(id));
    const toOpen = blocked.filter((id) => !next.includes(id));
    const closing = toClose.length > 0;
    const ids = closing ? toClose : toOpen;
    if (!ids.length) return;
    const label = nameOf(ids);
    setSaving(true);
    try {
      const response = await fetch(api, {
        method: "POST",
        headers: { Authorization: `Bearer ${auth}`, "Content-Type": "application/json", "x-iticket-native": "1" },
        body: JSON.stringify({ seatIds: ids, closed: closing }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Couldn't save. Try again.");
      loadedAt.current = Date.now();
      setData(payload);
      // Lets the app refresh its own counts.
      (window as unknown as { ReactNativeWebView?: { postMessage: (m: string) => void } }).ReactNativeWebView?.postMessage("tables-changed");
      const skipped = (payload.skipped ?? []) as Array<{ state: string }>;
      if (skipped.length) {
        setNote({
          tone: "warn",
          text: skipped.some((seat) => seat.state === "held")
            ? `${label}: someone is paying for it online right now, so it can't be closed. Try again in a few minutes.`
            : `${label}: already sold online.`,
        });
      } else {
        setNote({ tone: "ok", text: closing ? `${label} closed. Nobody can buy it online now.` : `${label} is back on sale.` });
      }
    } catch (cause) {
      setNote({ tone: "warn", text: cause instanceof Error ? cause.message : "Couldn't save. Try again." });
    } finally {
      setSaving(false);
    }
  }

  if (error && !data) return <p className="p-6 text-center text-sm font-bold text-rose-600">{error}</p>;
  if (!data) return <p className="p-6 text-center text-sm text-slate-500">Loading the map…</p>;
  if (!mapPlan) return <p className="p-6 text-center text-sm text-slate-500">This event has no seat map.</p>;

  return (
    <main className="min-h-screen bg-white text-slate-900 dark:bg-[#0b0b0b] dark:text-white">
      <div className="pointer-events-none fixed inset-x-3 top-3 z-[1100]">
        <p
          role="status"
          className={`rounded-xl px-3 py-2 text-sm font-bold shadow ${!note || saving ? "bg-white/95 text-slate-700 dark:bg-slate-900/95 dark:text-slate-200" : note.tone === "ok" ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200" : "bg-amber-50 text-amber-900 dark:bg-amber-950 dark:text-amber-100"}`}
        >
          {saving ? "Saving…" : note ? note.text : "Tap a table to close it at once. Tap again to reopen. Highlighted = closed."}
        </p>
      </div>
      <div className="overflow-hidden border-y border-slate-200 dark:border-white/10">
        <CustomerHallMap
          plan={mapPlan}
          blockMode
          startFullScreen
          selectedSeatIds={blocked}
          onChange={(ids) => void onChange(ids)}
          currency="BHD"
          locale="en"
          eventContext={{ title: "Close tables", date: "", time: "", location: "" }}
        />
      </div>
    </main>
  );
}
