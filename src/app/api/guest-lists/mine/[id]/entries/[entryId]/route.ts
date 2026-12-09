export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { loadOwnedList } from "../../access";

/** Host removes one guest from their list. */
export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string; entryId: string }> }) {
  const { id, entryId } = await params;
  const found = await loadOwnedList(request, id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const { error } = await found.admin.from("guest_list_entries").delete().eq("id", entryId).eq("guest_list_id", found.row.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
