import { createSupabaseAdminClient } from "@/server/supabase/admin";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

export type BlockSeatState = "free" | "blocked" | "sold" | "held";

export type BlockSeat = {
  id: string;
  key: string;
  row: string;
  label: string;
  state: BlockSeatState;
};

export type BlockGroup = {
  id: string;
  name: string;
  /** "table" for a table (booked whole or by the seat), "seats" for rows of seats. */
  kind: "table" | "seats";
  number: number | null;
  whole: boolean;
  seats: BlockSeat[];
};

/** A seat's holds; a single hold comes back as one record, not a list. */
function holdList(value: unknown): any[] {
  return Array.isArray(value) ? value : value ? [value] : [];
}

export function seatKey(section: string, row: string, seat: string) {
  return `${section.trim().toLowerCase()}|${row.trim().toLowerCase()}|${seat.trim().toLowerCase()}`;
}

/**
 * Every table and block of seats on an event's map, with each seat's state.
 * "held" means someone is paying for it right now.
 */
export async function loadBlockingMap(admin: Admin, eventId: string) {
  const { data: plan } = await admin.from("seating_plans").select("id,metadata").eq("event_id", eventId).maybeSingle();
  if (!plan) return null;
  const { data: sections } = await admin
    .from("seat_sections")
    .select("id,name,sort_order,seat_rows(label,sort_order,reserved_seats(id,label,inventory_status,sold_ticket_id,seat_holds(status,expires_at)))")
    .eq("plan_id", plan.id)
    .order("sort_order");
  const tables = (((plan.metadata as any) ?? {}).tables ?? {}) as Record<string, { number?: number; whole?: boolean }>;
  const now = Date.now();
  const groups: BlockGroup[] = ((sections ?? []) as any[]).map((section) => {
    const table = tables[section.name];
    const rows = [...(section.seat_rows ?? [])].sort((a: any, b: any) => (a.sort_order ?? 0) - (b.sort_order ?? 0));
    const seats: BlockSeat[] = rows.flatMap((row: any) =>
      [...(row.reserved_seats ?? [])]
        .sort((a: any, b: any) => String(a.label).localeCompare(String(b.label), undefined, { numeric: true }))
        .map((seat: any) => {
          const held = holdList(seat.seat_holds).some(
            (hold: any) => hold.status === "purchased" || (hold.status === "pending" && new Date(hold.expires_at).getTime() > now),
          );
          const state: BlockSeatState = seat.sold_ticket_id ? "sold" : held ? "held" : seat.inventory_status === "blocked" ? "blocked" : "free";
          return { id: seat.id, key: seatKey(section.name, row.label, seat.label), row: row.label, label: seat.label, state };
        }),
    );
    return {
      id: section.id,
      name: section.name,
      kind: table ? "table" : "seats",
      number: table?.number ?? null,
      whole: Boolean(table?.whole),
      seats,
    };
  });
  return { planId: plan.id as string, metadata: (plan.metadata as any) ?? {}, groups };
}

/**
 * Makes exactly `wanted` the blocked seats. Sold seats and seats someone is
 * paying for right now are never changed; they come back in `skipped`.
 * The blocked list is also kept in the plan so a later map save keeps it.
 */
export async function applyBlockedSeats(admin: Admin, eventId: string, wanted: Set<string>) {
  const map = await loadBlockingMap(admin, eventId);
  if (!map) throw new Error("This event has no seat map yet");
  const seats = map.groups.flatMap((group) => group.seats);
  const toBlock = seats.filter((seat) => wanted.has(seat.id) && seat.state === "free").map((seat) => seat.id);
  const toFree = seats.filter((seat) => !wanted.has(seat.id) && seat.state === "blocked").map((seat) => seat.id);
  const skipped = seats.filter((seat) => wanted.has(seat.id) && (seat.state === "sold" || seat.state === "held"));
  for (let i = 0; i < toBlock.length; i += 200) {
    const { error } = await admin
      .from("reserved_seats")
      .update({ inventory_status: "blocked" })
      .in("id", toBlock.slice(i, i + 200))
      .is("sold_ticket_id", null);
    if (error) throw new Error(error.message);
  }
  for (let i = 0; i < toFree.length; i += 200) {
    const { error } = await admin.from("reserved_seats").update({ inventory_status: "available" }).in("id", toFree.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
  const blockedNow = new Set([...toBlock, ...seats.filter((seat) => seat.state === "blocked" && wanted.has(seat.id)).map((seat) => seat.id)]);
  const { error } = await admin
    .from("seating_plans")
    .update({
      metadata: { ...map.metadata, blockedKeys: seats.filter((seat) => blockedNow.has(seat.id)).map((seat) => seat.key) },
      updated_at: new Date().toISOString(),
    })
    .eq("id", map.planId);
  if (error) throw new Error(error.message);
  return { skipped };
}

/** Blocks or frees only the given seats, leaving every other seat as it is. */
export async function changeBlockedSeats(admin: Admin, eventId: string, seatIds: string[], blocked: boolean) {
  const map = await loadBlockingMap(admin, eventId);
  if (!map) throw new Error("This event has no seat map yet");
  const wanted = new Set(map.groups.flatMap((group) => group.seats).filter((seat) => seat.state === "blocked").map((seat) => seat.id));
  for (const id of seatIds) {
    if (blocked) wanted.add(id);
    else wanted.delete(id);
  }
  return applyBlockedSeats(admin, eventId, wanted);
}
