export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { GUEST_LIST_FIELD_KEYS, GUEST_LIST_COLUMNS, countEntries, NO_GUESTS, hostGuestList, readGuestListFields, uploadGuestListImage, type GuestListRow } from "@/server/guest-lists";
import { accountLabels, loadOwnedList } from "./access";

type Params = { params: Promise<{ id: string }> };

/** The list and everyone who signed up, for its host. */
export async function GET(request: NextRequest, { params }: Params) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { data, error } = await found.admin.from("guest_list_entries").select("id,name,phone,gender,created_at,added_by").eq("guest_list_id", found.row.id).order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const accounts = await accountLabels((data ?? []).map((entry) => entry.added_by));
  const entries = (data ?? []).map((entry) => ({ id: entry.id, name: entry.name, phone: entry.phone, gender: entry.gender as "male" | "female" | null, createdAt: entry.created_at, addedBy: accounts.get(entry.added_by) ?? "" }));
  const counts = { total: entries.length, female: entries.filter((e) => e.gender === "female").length, male: entries.filter((e) => e.gender === "male").length };
  return NextResponse.json({ guestList: hostGuestList(found.row, counts), entries });
}

/** Edit details (multipart form) or open/close the list (JSON { status }). */
export async function PATCH(request: NextRequest, { params }: Params) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  try {
    let update: Record<string, unknown>;
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const form = await request.formData();
      update = readGuestListFields(Object.fromEntries(GUEST_LIST_FIELD_KEYS.filter((key) => form.has(key)).map((key) => [key, form.get(key)])), true);
      const image = form.get("image");
      if (image instanceof File && image.size > 0) update.image_url = await uploadGuestListImage(found.row.id, image);
      if (form.get("removeImage") === "1") update.image_url = null;
    } else {
      const body = (await request.json().catch(() => ({}))) as { status?: unknown };
      if (body.status !== "open" && body.status !== "closed") throw new Error("Nothing to update.");
      update = { status: body.status };
      if (body.status === "open" && Date.parse(found.row.closes_at) <= Date.now()) throw new Error("The closing time has passed. Change the closing time to open the list again.");
    }
    const { data, error } = await found.admin.from("guest_lists").update({ ...update, updated_at: new Date().toISOString() }).eq("id", found.row.id).select(GUEST_LIST_COLUMNS).single();
    if (error) throw new Error(error.message);
    const counts = await countEntries([found.row.id]);
    return NextResponse.json({ guestList: hostGuestList(data as GuestListRow, counts.get(found.row.id) ?? NO_GUESTS) });
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Please try again." }, { status: 400 });
  }
}

export async function DELETE(request: NextRequest, { params }: Params) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { error } = await found.admin.from("guest_lists").delete().eq("id", found.row.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
