import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { readSeatsIoChartKey } from "@/lib/seatsio";

export const dynamic = "force-dynamic";

type TableInfo = { whole?: boolean; zone?: string };
type SectionRow = { name: string; price: number | null; color: string | null; sort_order: number; seat_rows: Array<{ price: number | null; sort_order: number; reserved_seats: Array<{ price: number | null; color: string | null }> }> };

/** Price chips for the app event page, matching the website seat card. Prices are in hundredths. */
function seatChips(sections: SectionRow[], tables: Record<string, TableInfo>) {
  const chips = new Map<string, { label: string; price: number; color: string }>();
  for (const section of [...sections].sort((a, b) => a.sort_order - b.sort_order)) {
    const rows = [...(section.seat_rows ?? [])].sort((a, b) => a.sort_order - b.sort_order);
    const priceOf = (seat: { price: number | null }, row: { price: number | null }) => seat.price ?? row.price ?? section.price ?? 0;
    const first = rows[0]?.reserved_seats?.[0];
    if (!first) continue;
    const color = first.color ?? section.color ?? "#22d3ee";
    const info = tables[section.name];
    if (info) {
      const price = info.whole ? rows.reduce((sum, row) => sum + row.reserved_seats.reduce((total, seat) => total + priceOf(seat, row), 0), 0) : priceOf(first, rows[0]);
      const label = `${info.zone || section.name} · ${info.whole ? "table" : "seat"}`;
      chips.set(`${label}-${price}`, { label, price, color });
    } else {
      const price = Math.min(...rows.flatMap((row) => row.reserved_seats.map((seat) => priceOf(seat, row))));
      chips.set(`${section.name}-${price}`, { label: section.name, price, color });
    }
  }
  return [...chips.values()].slice(0, 8);
}
const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });

// Only a booking capability is public: never expose settings, hold owners,
// scanner credentials, or ticket identifiers to the native client.
export async function GET(_request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  if (!z.string().uuid().safeParse(eventId).success) return reply({ error: "Invalid event" }, 400);
  try {
    const db = createSupabaseAdminClient();
    const { data: event, error } = await db.from("events").select("id,settings").eq("id", eventId).eq("status", "published").neq("event_type", "conference").is("deleted_at", null).maybeSingle();
    if (error) throw error;
    if (!event || event.settings?.publicPage?.enabled === false || event.settings?.publicPage?.showInApp === false) return reply({ error: "Event unavailable" }, 404);
    if (readSeatsIoChartKey(event.settings) && process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY) return reply({ eventId, hasReservedSeating: true });
    const { data: plan, error: planError } = await db.from("seating_plans").select("id,metadata").eq("event_id", eventId).eq("enabled", true).maybeSingle();
    if (planError) throw planError;
    if (!plan) return reply({ eventId, hasReservedSeating: false });
    const { data: sections, error: sectionError } = await db.from("seat_sections").select("id,name,price,color,sort_order,seat_rows(price,sort_order,reserved_seats(price,color,label))").eq("plan_id", plan.id);
    if (sectionError) throw sectionError;
    if (!sections?.length) return reply({ eventId, hasReservedSeating: false });
    const { data: rows, error: rowError } = await db.from("seat_rows").select("id").in("section_id", sections.map((section) => section.id));
    if (rowError) throw rowError;
    if (!rows?.length) return reply({ eventId, hasReservedSeating: false });
    const { data: seats, error: seatError } = await db.from("reserved_seats").select("id,seat_holds(status,expires_at)").in("row_id", rows.map((row) => row.id)).is("sold_ticket_id", null).eq("inventory_status", "available");
    if (seatError) throw seatError;
    const now = Date.now();
    const hasReservedSeating = (seats ?? []).some((seat) => !((Array.isArray(seat.seat_holds) ? seat.seat_holds : seat.seat_holds ? [seat.seat_holds] : []) as Array<{ status: string; expires_at: string }>).some((hold: { status: string; expires_at: string }) => hold.status === "pending" && Date.parse(hold.expires_at) > now));
    const tableNames = (plan.metadata as { tables?: Record<string, TableInfo> } | null)?.tables ?? {};
    const withTables = (sections as SectionRow[]).filter((section) => tableNames[section.name]).length;
    // What to call it in the app: "table", "seats" or "mixed".
    const seatKind = !withTables ? "seats" : withTables === sections.length ? "tables" : "mixed";
    return reply({ eventId, hasReservedSeating, seatKind, seatChips: seatChips(sections as SectionRow[], (plan.metadata as { tables?: Record<string, TableInfo> } | null)?.tables ?? {}) });
  } catch {
    return reply({ error: "Booking options are temporarily unavailable" }, 503);
  }
}
