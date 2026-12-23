export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { clientIp, tooMany, withinLimit } from "@/server/rate-limit";
import { accessCodeMatches, countEntries, getGuestListViewer, NO_GUESTS, GUEST_LIST_COLUMNS, visitorGuestList, type GuestListRow } from "@/server/guest-lists";

/**
 * One guest list's public details, plus the names the signed-in visitor already added.
 * Lists that need an access code only show their full details with ?accessCode=CODE
 * (or to the host, or to someone who already added names).
 */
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
  const isHost = Boolean(viewer && (viewer.userId === row.host_id || viewer.isAdmin));
  const given = request.nextUrl.searchParams.get("accessCode") ?? request.headers.get("x-guest-list-code") ?? "";
  if (row.access_mode === "code" && given && !(await withinLimit("guest-list-code", `${clientIp(request)}|${row.id}`, 30, 600))) return tooMany();
  const codeOk = row.access_mode === "code" && given ? accessCodeMatches(row, given) : false;
  const unlocked = row.access_mode !== "code" || isHost || myEntries.length > 0 || codeOk;
  return NextResponse.json({
    guestList: visitorGuestList(row, counts.get(row.id) ?? NO_GUESTS, unlocked),
    wrongCode: Boolean(given) && !unlocked,
    signedIn: Boolean(viewer),
    isHost,
    hostListId: isHost ? row.id : null,
    myEntries,
  });
}
