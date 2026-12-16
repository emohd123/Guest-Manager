export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { countEntries, getGuestListViewer, NO_GUESTS, GUEST_LIST_COLUMNS, publicGuestList, type GuestListRow } from "@/server/guest-lists";

/** One guest list's public details, plus the names the signed-in visitor already added. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("guest_lists").select(GUEST_LIST_COLUMNS).eq("share_code", code.toLowerCase().slice(0, 16)).maybeSingle();
  if (!data) return NextResponse.json({ error: "This guest list was not found." }, { status: 404 });
  const row = data as GuestListRow;
  const [counts, viewer] = await Promise.all([countEntries([row.id]), getGuestListViewer(request).catch(() => null)]);
  let myEntries: Array<{ id: string; name: string; phone: string; gender: string | null; createdAt: string }> = [];
  if (viewer) {
    const { data: mine } = await admin.from("guest_list_entries").select("id,name,phone,gender,created_at").eq("guest_list_id", row.id).eq("added_by", viewer.userId).order("created_at", { ascending: true });
    myEntries = (mine ?? []).map((entry) => ({ id: entry.id, name: entry.name, phone: entry.phone, gender: entry.gender, createdAt: entry.created_at }));
  }
  return NextResponse.json({
    guestList: publicGuestList(row, counts.get(row.id) ?? NO_GUESTS),
    signedIn: Boolean(viewer),
    isHost: Boolean(viewer && (viewer.userId === row.host_id || viewer.isAdmin)),
    hostListId: viewer && (viewer.userId === row.host_id || viewer.isAdmin) ? row.id : null,
    myEntries,
  });
}
