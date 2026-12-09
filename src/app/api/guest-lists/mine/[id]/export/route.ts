export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { buildXlsx } from "@/server/xlsx";
import { GUEST_LIST_COLUMNS, verifyExportToken, type GuestListRow } from "@/server/guest-lists";
import { accountLabels, loadOwnedList } from "../access";

/** The host's own session, or a short-lived link made for the app by export-link. */
async function loadForExport(request: NextRequest, id: string) {
  const token = request.nextUrl.searchParams.get("t");
  if (token && /^[0-9a-f-]{36}$/i.test(id) && verifyExportToken(id, token)) {
    const admin = createSupabaseAdminClient();
    const { data } = await admin.from("guest_lists").select(GUEST_LIST_COLUMNS).eq("id", id).maybeSingle();
    return data ? { row: data as GuestListRow, admin } : { error: "Guest list not found.", status: 404 };
  }
  return loadOwnedList(request, id);
}

/** Downloads the guest list as an Excel file with separate Female and Male sheets. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const found = await loadForExport(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { data, error } = await found.admin.from("guest_list_entries").select("name,phone,gender,created_at,added_by").eq("guest_list_id", found.row.id).order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", dateStyle: "short", timeStyle: "short" });
  const accounts = await accountLabels((data ?? []).map((entry) => entry.added_by));
  const header = ["#", "Name", "Phone", "Added by account", "Signed up (Bahrain time)"];
  const sheetFor = (name: string, rows: typeof data) => ({
    name,
    widths: [6, 28, 18, 40, 22],
    rows: [header, ...(rows ?? []).map((entry, index) => [String(index + 1), entry.name, entry.phone, accounts.get(entry.added_by) ?? "", when.format(new Date(entry.created_at))])],
  });
  const entries = data ?? [];
  const sheets = [sheetFor(`Female (${entries.filter((e) => e.gender === "female").length})`, entries.filter((e) => e.gender === "female"))];
  if (found.row.audience !== "female" || entries.some((e) => e.gender === "male")) sheets.push(sheetFor(`Male (${entries.filter((e) => e.gender === "male").length})`, entries.filter((e) => e.gender === "male")));
  const unknown = entries.filter((e) => e.gender !== "male" && e.gender !== "female");
  if (unknown.length) sheets.push(sheetFor(`Not set (${unknown.length})`, unknown));
  const fileName = `${found.row.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "guest-list"}-guests.xlsx`;
  return new NextResponse(new Uint8Array(buildXlsx(sheets)), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="guest-list.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}
