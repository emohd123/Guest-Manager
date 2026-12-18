export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { countEntries, GUEST_LIST_COLUMNS, hostGuestList, isGuestListVideoPath, newGuestListVideoPath, NO_GUESTS, type GuestListRow } from "@/server/guest-lists";
import { loadOwnedList } from "../access";

type Params = { params: Promise<{ id: string }> };

/** Storage path of a video we saved, from its public URL. */
function storedPath(url: string | null) {
  const match = url?.match(/\/storage\/v1\/object\/public\/events\/(guest-lists\/.+)$/);
  return match ? decodeURIComponent(match[1]) : null;
}

/**
 * Videos are too big to send through the website's server, so:
 * 1. { action: "start", type, size } -> a one-time upload link straight to storage.
 * 2. The browser or app uploads the file to that link.
 * 3. { action: "finish", path } -> the video is put on the guest list.
 */
export async function POST(request: NextRequest, { params }: Params) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const body = (await request.json().catch(() => ({}))) as { action?: unknown; type?: unknown; size?: unknown; path?: unknown };
  const bucket = found.admin.storage.from("events");
  try {
    if (body.action === "start") {
      const path = newGuestListVideoPath(found.row.id, String(body.type ?? ""), Number(body.size));
      const { data, error } = await bucket.createSignedUploadUrl(path);
      if (error || !data) throw new Error(error?.message ?? "Could not start the upload.");
      return NextResponse.json({ path, uploadUrl: data.signedUrl });
    }
    if (body.action === "finish") {
      const path = String(body.path ?? "");
      if (!isGuestListVideoPath(found.row.id, path)) throw new Error("That video upload was not found.");
      const folder = path.slice(0, path.lastIndexOf("/"));
      const { data: files } = await bucket.list(folder, { search: path.slice(folder.length + 1) });
      if (!files?.some((file) => `${folder}/${file.name}` === path)) throw new Error("The video didn't finish uploading. Please try again.");
      const videoUrl = bucket.getPublicUrl(path).data.publicUrl;
      const { data, error } = await found.admin.from("guest_lists").update({ video_url: videoUrl, updated_at: new Date().toISOString() }).eq("id", found.row.id).select(GUEST_LIST_COLUMNS).single();
      if (error) throw new Error(error.message);
      const old = storedPath(found.row.video_url);
      if (old && old !== path) await bucket.remove([old]).catch(() => null);
      const counts = await countEntries([found.row.id]);
      return NextResponse.json({ guestList: hostGuestList(data as GuestListRow, counts.get(found.row.id) ?? NO_GUESTS) });
    }
    throw new Error("Nothing to do.");
  } catch (cause) {
    return NextResponse.json({ error: cause instanceof Error ? cause.message : "Please try again." }, { status: 400 });
  }
}

/** Removes the video from the guest list. */
export async function DELETE(request: NextRequest, { params }: Params) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { data, error } = await found.admin.from("guest_lists").update({ video_url: null, updated_at: new Date().toISOString() }).eq("id", found.row.id).select(GUEST_LIST_COLUMNS).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const old = storedPath(found.row.video_url);
  if (old) await found.admin.storage.from("events").remove([old]).catch(() => null);
  const counts = await countEntries([found.row.id]);
  return NextResponse.json({ guestList: hostGuestList(data as GuestListRow, counts.get(found.row.id) ?? NO_GUESTS) });
}
