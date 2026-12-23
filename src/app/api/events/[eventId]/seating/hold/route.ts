import { NextRequest, NextResponse } from "next/server";
import { clientIp, tooMany, withinLimit } from "@/server/rate-limit";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

const MAX_SEATS_PER_HOLD = 60;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

type TableInfo = { whole?: boolean };

/**
 * Tables marked "sold as a whole table" must be held with every seat at once,
 * so a table can never be split between strangers.
 */
async function wholeTableError(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  eventId: string,
  seatIds: string[],
) {
  const { data: plan } = await admin
    .from("seating_plans")
    .select("id,metadata")
    .eq("event_id", eventId)
    .maybeSingle();
  const tables = (plan?.metadata as { tables?: Record<string, TableInfo> } | null)?.tables;
  if (!plan || !tables || !Object.values(tables).some((table) => table?.whole)) return null;
  const { data: sections } = await admin
    .from("seat_sections")
    .select("id,name,seat_rows(id,reserved_seats(id))")
    .eq("plan_id", plan.id);
  const requested = new Set(seatIds);
  for (const section of (sections ?? []) as Array<{
    name: string;
    seat_rows: Array<{ reserved_seats: Array<{ id: string }> }>;
  }>) {
    if (!tables[section.name]?.whole) continue;
    const ids = section.seat_rows.flatMap((row) => row.reserved_seats.map((seat) => seat.id));
    const picked = ids.filter((id) => requested.has(id)).length;
    if (picked > 0 && picked < ids.length) {
      return `${section.name} is sold as a whole table. Please select the full table.`;
    }
  }
  return null;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    const body = (await request.json()) as { seatIds?: unknown; holdToken?: unknown };
    const seatIds = Array.from(new Set(Array.isArray(body.seatIds) ? (body.seatIds as unknown[]) : []));
    if (!UUID.test(eventId) || !seatIds.every((id): id is string => typeof id === "string" && UUID.test(id)))
      return NextResponse.json({ error: "Seats could not be held." }, { status: 400 });
    if (body.holdToken != null && (typeof body.holdToken !== "string" || !UUID.test(body.holdToken)))
      return NextResponse.json({ error: "Seats could not be held." }, { status: 400 });
    if (!seatIds.length || seatIds.length > MAX_SEATS_PER_HOLD)
      return NextResponse.json({ error: `Select between one and ${MAX_SEATS_PER_HOLD} seats.` }, { status: 400 });
    // Stops one visitor from holding a whole room again and again.
    if (!(await withinLimit("seat-hold", `${clientIp(request)}|${eventId}`, 150, 600))) return tooMany();
    const token = typeof body.holdToken === "string" ? body.holdToken : crypto.randomUUID();
    const admin = createSupabaseAdminClient();
    const tableError = await wholeTableError(admin, eventId, seatIds);
    if (tableError) return NextResponse.json({ error: tableError }, { status: 400 });
    const { data, error } = await admin.rpc("hold_event_seats", {
      p_event_id: eventId,
      p_seat_ids: seatIds,
      p_hold_token: token,
      p_minutes: 5,
    });
    if (error)
      return NextResponse.json(
        {
          error:
            error.message.includes("held") || error.message.includes("unavailable")
              ? error.message
              : "Seats could not be held.",
        },
        { status: 409 },
      );
    // Seats this buyer held before but no longer wants go back on sale.
    await admin
      .from("seat_holds")
      .delete()
      .eq("hold_token", token)
      .eq("status", "pending")
      .not("seat_id", "in", `(${seatIds.join(",")})`);
    return NextResponse.json({ holdToken: token, expiresAt: data });
  } catch {
    return NextResponse.json({ error: "Seats could not be held." }, { status: 500 });
  }
}

/** The buyer cleared their picks: put their held seats back on sale. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  try {
    const { eventId } = await params;
    const body = (await request.json().catch(() => ({}))) as { holdToken?: string };
    const token = body.holdToken ?? "";
    if (!/^[0-9a-f-]{36}$/i.test(token)) return NextResponse.json({ released: false }, { status: 400 });
    await createSupabaseAdminClient()
      .from("seat_holds")
      .delete()
      .eq("event_id", eventId)
      .eq("hold_token", token)
      .eq("status", "pending");
    return NextResponse.json({ released: true });
  } catch {
    return NextResponse.json({ released: false }, { status: 500 });
  }
}
