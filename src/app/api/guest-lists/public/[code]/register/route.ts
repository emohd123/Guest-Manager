export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { tooMany, withinLimit } from "@/server/rate-limit";
import { accessCodeMatches, getGuestListViewer, isValidPhone, listState, phoneKey } from "@/server/guest-lists";

async function findList(code: string) {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("guest_lists").select("id,host_id,status,closes_at,access_mode,access_code").eq("share_code", code.toLowerCase().slice(0, 16)).maybeSingle();
  return { admin, list: data };
}

/** Signed-in visitor adds one or more people: { people: [{ name, phone }] }. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const viewer = await getGuestListViewer(request);
  if (!viewer) return NextResponse.json({ error: "Please sign in to join the guest list.", reason: "sign_in" }, { status: 401 });
  if (!(await withinLimit("guest-list-join", viewer.userId, 30, 600))) return tooMany("You've tried many times. Please wait a few minutes and try again.");
  const body = (await request.json().catch(() => ({}))) as { people?: unknown; accessCode?: unknown };
  const raw = Array.isArray(body.people) ? body.people.slice(0, 50) : [];
  const people: Array<{ name: string; phone: string; phone_key: string; gender: string }> = [];
  for (const item of raw as Array<{ name?: unknown; phone?: unknown; gender?: unknown }>) {
    const name = typeof item?.name === "string" ? item.name.trim().replace(/\s+/g, " ").slice(0, 120) : "";
    const phone = typeof item?.phone === "string" ? item.phone.trim().slice(0, 40) : "";
    if (!name && !phone) continue;
    if (name.length < 2) return NextResponse.json({ error: "Please enter a name for every person." }, { status: 400 });
    if (!isValidPhone(phone)) return NextResponse.json({ error: `Please enter a valid phone number for ${name}.` }, { status: 400 });
    const gender = item?.gender === "male" || item?.gender === "female" ? item.gender : "";
    if (!gender) return NextResponse.json({ error: `Please choose male or female for ${name}.` }, { status: 400 });
    people.push({ name, phone, phone_key: phoneKey(phone), gender });
  }
  if (people.length === 0) return NextResponse.json({ error: "Please add at least one name and phone number." }, { status: 400 });

  const { code } = await params;
  const { admin, list } = await findList(code);
  if (!list) return NextResponse.json({ error: "This guest list was not found." }, { status: 404 });
  if (list.access_mode === "code" && list.host_id !== viewer.userId && !viewer.isAdmin && !accessCodeMatches(list, body.accessCode)) {
    // Someone who already added names had the code before, so they can add more.
    const { count } = await admin.from("guest_list_entries").select("id", { count: "exact", head: true }).eq("guest_list_id", list.id).eq("added_by", viewer.userId);
    if (!count) return NextResponse.json({ error: "This guest list needs an access code. Please enter the code from the host (update the iTicket app if you can't see the code box).", reason: "code" }, { status: 403 });
  }
  const { data, error } = await admin.rpc("guest_list_register", { p_list: list.id, p_user: viewer.userId, p_people: people });
  if (error) return NextResponse.json({ error: "Please try again." }, { status: 500 });
  const result = data as { ok?: boolean; added?: number; error?: string; left?: number; phone?: string };
  if (result.error) {
    const left = result.left ?? 0;
    const message = {
      not_found: "This guest list was not found.",
      closed: "Sorry, this guest list is closed.",
      empty: "Please add at least one name and phone number.",
      duplicate: `${result.phone ?? "This phone number"} is already on the guest list.`,
      duplicate_in_request: "The same phone number was entered twice.",
      gender: "Please choose male or female for every person.",
      ladies_only: "This guest list is for ladies only.",
      per_person: left > 0 ? `You can add ${left} more ${left === 1 ? "name" : "names"} to this list.` : "You have already added the most names allowed for one person.",
      full_female: left > 0 ? `Only ${left} ${left === 1 ? "spot is" : "spots are"} left for ladies.` : "Sorry, there are no more spots for ladies.",
      full_male: left > 0 ? `Only ${left} ${left === 1 ? "spot is" : "spots are"} left for men.` : "Sorry, there are no more spots for men.",
      full: left > 0 ? `Only ${left} ${left === 1 ? "spot is" : "spots are"} left.` : "Sorry, this guest list is full.",
    }[result.error] ?? "Please try again.";
    return NextResponse.json({ error: message, reason: result.error, left }, { status: result.error === "not_found" ? 404 : 409 });
  }
  return NextResponse.json({ ok: true, added: result.added ?? people.length });
}

/** Visitor removes a name they added, while the list is still open: { entryId }. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const viewer = await getGuestListViewer(request);
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { entryId?: unknown };
  if (typeof body.entryId !== "string") return NextResponse.json({ error: "Nothing to remove." }, { status: 400 });
  const { code } = await params;
  const { admin, list } = await findList(code);
  if (!list) return NextResponse.json({ error: "This guest list was not found." }, { status: 404 });
  if (listState({ status: list.status, closes_at: list.closes_at }, null) === "closed") {
    return NextResponse.json({ error: "The guest list is closed, so names can't be changed." }, { status: 409 });
  }
  const { error } = await admin.from("guest_list_entries").delete().eq("id", body.entryId).eq("guest_list_id", list.id).eq("added_by", viewer.userId);
  if (error) return NextResponse.json({ error: "Please try again." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
