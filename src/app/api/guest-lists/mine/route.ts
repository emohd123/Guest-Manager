export const dynamic = "force-dynamic";

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { GUEST_LIST_FIELD_KEYS, countEntries, NO_GUESTS, getGuestListViewer, GUEST_LIST_COLUMNS, hostGuestList, newShareCode, readGuestListFields, uploadGuestListImage, type GuestListRow } from "@/server/guest-lists";

/** The signed-in host's guest lists, and whether they may create new ones. */
export async function GET(request: NextRequest) {
  const viewer = await getGuestListViewer(request);
  if (!viewer) return NextResponse.json({ error: "Please sign in.", canHost: false, guestLists: [] }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("guest_lists").select(GUEST_LIST_COLUMNS).eq("host_id", viewer.userId).order("created_at", { ascending: false });
  if (error) return NextResponse.json({ error: error.message, canHost: viewer.canHost, guestLists: [] }, { status: 500 });
  const rows = (data ?? []) as GuestListRow[];
  const counts = await countEntries(rows.map((row) => row.id));
  return NextResponse.json({ canHost: viewer.canHost, isAdmin: viewer.isAdmin, guestLists: rows.map((row) => hostGuestList(row, counts.get(row.id) ?? NO_GUESTS)) });
}

/** Create a guest list (multipart form: fields + optional "image" file). */
export async function POST(request: NextRequest) {
  const viewer = await getGuestListViewer(request);
  if (!viewer) return NextResponse.json({ error: "Please sign in." }, { status: 401 });
  if (!viewer.canHost) return NextResponse.json({ error: "Your account can't create guest lists yet. Ask iTicket to give you access." }, { status: 403 });
  try {
    const form = await request.formData();
    const fields = readGuestListFields(Object.fromEntries(GUEST_LIST_FIELD_KEYS.map((key) => [key, form.get(key) ?? undefined])));
    if (Date.parse(fields.closes_at as string) <= Date.now()) throw new Error("The closing time must be in the future.");
    const id = randomUUID();
    const image = form.get("image");
    const imageUrl = image instanceof File && image.size > 0 ? await uploadGuestListImage(id, image) : null;
    const admin = createSupabaseAdminClient();
    const { data, error } = await admin.from("guest_lists").insert({ id, host_id: viewer.userId, share_code: newShareCode(), image_url: imageUrl, ...fields }).select(GUEST_LIST_COLUMNS).single();
    if (error) throw new Error(error.message);
    return NextResponse.json({ guestList: hostGuestList(data as GuestListRow, NO_GUESTS) }, { status: 201 });
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Please try again." }, { status: 400 });
  }
}
