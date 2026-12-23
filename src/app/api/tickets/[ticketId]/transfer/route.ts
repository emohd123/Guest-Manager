export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { tooMany, withinLimit } from "@/server/rate-limit";
import { createTransfer, getTransferUser, TransferError } from "@/server/services/ticket-transfers";

/** Send this ticket to someone else by email. Body: { email } */
export async function POST(request: NextRequest, { params }: { params: Promise<{ ticketId: string }> }) {
  try {
    const { ticketId } = await params;
    if (!/^[0-9a-f-]{36}$/i.test(ticketId)) return NextResponse.json({ error: "Ticket not found." }, { status: 404 });
    const user = await getTransferUser(request);
    if (!(await withinLimit("transfer", user.id, 20, 3600))) return tooMany();
    const body = await request.json().catch(() => ({}));
    const transfer = await createTransfer(user, ticketId, String(body?.email ?? ""));
    return NextResponse.json({ transfer: { id: transfer.id, to_email: transfer.toEmail, expires_at: transfer.expiresAt.toISOString() } });
  } catch (error) {
    if (error instanceof TransferError) return NextResponse.json({ error: error.message }, { status: error.status });
    console.error("[ticket-transfer] create failed", error);
    return NextResponse.json({ error: "Could not send the ticket. Please try again." }, { status: 500 });
  }
}
