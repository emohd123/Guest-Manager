export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { acceptTransfer, cancelTransfer, declineTransfer, getTransferUser, TransferError } from "@/server/services/ticket-transfers";

/** Answer a transfer. Body: { action: "accept" | "decline" | "cancel" } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ transferId: string }> }) {
  try {
    const { transferId } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(transferId)) return NextResponse.json({ error: "Transfer not found." }, { status: 404 });
    const user = await getTransferUser(request);
    const body = await request.json().catch(() => ({}));
    const action = String(body?.action ?? "");
    if (action === "accept") return NextResponse.json(await acceptTransfer(user, transferId));
    if (action === "decline") return NextResponse.json(await declineTransfer(user, transferId));
    if (action === "cancel") return NextResponse.json(await cancelTransfer(user, transferId));
    return NextResponse.json({ error: "Unknown action." }, { status: 400 });
  } catch (error) {
    if (error instanceof TransferError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[ticket-transfer] action failed", error);
    return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
  }
}
