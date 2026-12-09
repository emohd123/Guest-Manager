export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { csvCell, GUEST_LIST_COLUMNS, verifyExportToken, type GuestListRow } from "@/server/guest-lists";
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

/** Downloads the guest list as a CSV file that opens in Excel (UTF-8 with BOM so Arabic names show correctly). */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const found = await loadForExport(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { data, error } = await found.admin.from("guest_list_entries").select("name,phone,created_at,added_by").eq("guest_list_id", found.row.id).order("created_at", { ascending: true });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", dateStyle: "short", timeStyle: "short" });
  const accounts = await accountLabels((data ?? []).map((entry) => entry.added_by));
  const lines = [["#", "Name", "Phone", "Added by account", "Signed up (Bahrain time)"].map(csvCell).join(",")];
  (data ?? []).forEach((entry, index) => lines.push([String(index + 1), entry.name, entry.phone, accounts.get(entry.added_by) ?? "", when.format(new Date(entry.created_at))].map(csvCell).join(",")));
  const fileName = `${found.row.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "guest-list"}-guests.csv`;
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="guest-list.csv"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}
