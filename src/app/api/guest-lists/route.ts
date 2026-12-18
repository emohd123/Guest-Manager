export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { countEntries, GUEST_LIST_COLUMNS, NO_GUESTS, visitorGuestList, type GuestListRow } from "@/server/guest-lists";

/** Open guest lists shown in the Private events section. */
export async function GET() {
  try {
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin
      .from("guest_lists")
      .select(GUEST_LIST_COLUMNS)
      .eq("status", "open")
      .gt("closes_at", new Date().toISOString())
      .order("closes_at", { ascending: true })
      .limit(60);
    if (error) throw new Error(error.message);
    const rows = (data ?? []) as GuestListRow[];
    const counts = await countEntries(rows.map((row) => row.id));
    return NextResponse.json({ guestLists: rows.map((row) => visitorGuestList(row, counts.get(row.id) ?? NO_GUESTS, false)) });
  } catch {
    return NextResponse.json({ guestLists: [] });
  }
}
