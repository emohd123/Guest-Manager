import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { changeBlockedSeats, loadBlockingMap } from "@/server/seating/blocking";
import { nestedPlan } from "@/server/trpc/routers/seating";
import { organizerOwnsEvent, verifyOrganizer } from "../../../access";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "private, no-store" };

async function mapFor(eventId: string, withPlan = false) {
  const admin = createSupabaseAdminClient();
  const map = await loadBlockingMap(admin, eventId);
  if (!map) return { hasMap: false, groups: [] };
  return {
    // The 2D map (same drawing as the website) for the app's map view.
    ...(withPlan ? { plan: await nestedPlan(admin, eventId) } : {}),
    hasMap: map.groups.some((group) => group.seats.length > 0),
    groups: map.groups.map(({ id, name, kind, number, whole, seats }) => ({
      id,
      name,
      kind,
      number,
      whole,
      seats: seats.map(({ id: seatId, row, label, state }) => ({ id: seatId, row, label, state })),
    })),
  };
}

/** The event's tables and seats for the app's "Tables" tab: free, closed, sold or being paid for. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const profile = await verifyOrganizer(request);
  if (profile instanceof NextResponse) return profile;
  const { eventId } = await params;
  if (!(await organizerOwnsEvent(profile, eventId))) return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
  try {
    return NextResponse.json(await mapFor(eventId, request.nextUrl.searchParams.get("plan") === "1"), { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Unable to load the tables." }, { status: 500 });
  }
}

const body = z.object({
  seatIds: z.array(z.string().uuid()).min(1).max(500),
  closed: z.boolean(),
});

/**
 * Closes (blocks) or opens seats at once, e.g. a table sold to a walk-in at the
 * door. Sold seats and seats someone is paying for right now are not changed;
 * they are listed in `skipped` so the app can say why.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const profile = await verifyOrganizer(request);
  if (profile instanceof NextResponse) return profile;
  const { eventId } = await params;
  if (!(await organizerOwnsEvent(profile, eventId))) return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Choose a table or seat first." }, { status: 400 });
  try {
    const admin = createSupabaseAdminClient();
    const current = await loadBlockingMap(admin, eventId);
    if (!current) return NextResponse.json({ error: "This event has no seat map." }, { status: 404 });
    const known = new Set(current.groups.flatMap((group) => group.seats.map((seat) => seat.id)));
    const seatIds = parsed.data.seatIds.filter((id) => known.has(id));
    if (!seatIds.length) return NextResponse.json({ error: "That table is no longer on the map. Pull down to refresh." }, { status: 404 });
    const { skipped } = await changeBlockedSeats(admin, eventId, seatIds, parsed.data.closed);
    return NextResponse.json(
      {
        ...(await mapFor(eventId, request.nextUrl.searchParams.get("plan") === "1")),
        skipped: skipped.map((seat) => ({ id: seat.id, state: seat.state })),
      },
      { headers: NO_STORE },
    );
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Unable to save." }, { status: 500 });
  }
}
