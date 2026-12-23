import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

const CHUNK = 120;

/** Runs `.in(column, ids)` in small batches so big maps never make an over-long request. */
async function inChunks<T>(ids: string[], fetchChunk: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += CHUNK) {
    const { data, error } = await fetchChunk(ids.slice(i, i + CHUNK));
    if (error) throw new Error(error.message);
    out.push(...(data ?? []));
  }
  return out;
}

export async function GET(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    // The buyer's own hold token: their held seats stay choosable for them.
    const ownHold = new URL(request.url).searchParams.get("hold");
    const db = createSupabaseAdminClient();
    const { data: plan, error } = await db.from("seating_plans").select("*").eq("event_id", eventId).eq("enabled", true).maybeSingle();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!plan) return NextResponse.json({ plan: null });
    const { data: sections, error: sectionError } = await db.from("seat_sections").select("*").eq("plan_id", plan.id).order("sort_order");
    if (sectionError) throw new Error(sectionError.message);
    const sectionIds = (sections ?? []).map((s: any) => s.id);
    const rows = await inChunks<any>(sectionIds, (chunk) => db.from("seat_rows").select("*").in("section_id", chunk).order("sort_order"));
    const rowIds = rows.map((r) => r.id);
    const seats = await inChunks<any>(rowIds, (chunk) =>
      db.from("reserved_seats").select("*,seat_holds(status,expires_at,hold_token)").in("row_id", chunk).order("label"),
    );
    const now = Date.now();
    const seatsByRow = new Map<string, any[]>();
    for (const seat of seats) {
      const list = seatsByRow.get(seat.row_id) ?? [];
      // One hold per seat comes back as a single object, not a list.
      const holds: any[] = (Array.isArray(seat.seat_holds) ? seat.seat_holds : seat.seat_holds ? [seat.seat_holds] : [])
        .filter((h: any) => !ownHold || h.hold_token !== ownHold)
        .map((h: any) => ({ status: h.status, expires_at: h.expires_at }));
      list.push({
        ...seat,
        // A ticket's id opens its PDF, so buyers only learn that the seat is taken.
        sold_ticket_id: seat.sold_ticket_id ? "sold" : null,
        seat_holds: holds,
        unavailable:
          seat.inventory_status === "blocked" ||
          Boolean(seat.sold_ticket_id) ||
          holds.some((h: any) => h.status === "pending" && new Date(h.expires_at).getTime() > now),
      });
      seatsByRow.set(seat.row_id, list);
    }
    const rowsBySection = new Map<string, any[]>();
    for (const row of rows) {
      const list = rowsBySection.get(row.section_id) ?? [];
      list.push({ ...row, seats: seatsByRow.get(row.id) ?? [] });
      rowsBySection.set(row.section_id, list);
    }
    return NextResponse.json({
      plan: { ...plan, sections: (sections ?? []).map((s: any) => ({ ...s, rows: rowsBySection.get(s.id) ?? [] })) },
    });
  } catch (caught) {
    console.error("seating map load failed", caught);
    return NextResponse.json({ error: caught instanceof Error ? caught.message : "Could not load the seat map." }, { status: 500 });
  }
}
