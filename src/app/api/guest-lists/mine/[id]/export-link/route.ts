export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { signExportToken } from "@/server/guest-lists";
import { loadOwnedList } from "../access";

/** Gives the app a 5-minute link to download the guest list in the phone's browser. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const found = await loadOwnedList(request, (await params).id);
  if ("error" in found) return NextResponse.json({ error: found.error }, { status: found.status });
  const url = new URL(`/api/guest-lists/mine/${found.row.id}/export`, request.nextUrl.origin);
  url.searchParams.set("t", signExportToken(found.row.id));
  return NextResponse.json({ url: url.toString() });
}
