export const dynamic = "force-dynamic";

import { ticketExpiry } from "@/lib/timezones";
import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { events, orders, tickets, ticketTypes } from "@/server/db/schema";
import { readWalkInKey, walkInKeyMatches } from "@/server/payments/walk-in-key";
import { createTicketQrPayload } from "@/lib/ticket-qr";

/**
 * Walk-in quick buy: after a paid order, the payment result page asks for the
 * order's entry QR codes with the key the buyer's phone kept. Without the
 * matching key nothing is returned.
 */
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null) as { order?: unknown; key?: unknown } | null;
  const orderNumber = typeof body?.order === "string" && /^ORD-[A-Z0-9-]{4,40}$/.test(body.order) ? body.order : null;
  const key = readWalkInKey(body?.key);
  if (!orderNumber || !key) return NextResponse.json({ tickets: [] });

  const db = getDb();
  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumber)).limit(1);
  const metadata = (order?.metadata ?? {}) as { walkInKeyHash?: string; checkout?: { walkInKeyHash?: string } };
  if (!order || order.status !== "completed" || !walkInKeyMatches(key, metadata.checkout?.walkInKeyHash ?? metadata.walkInKeyHash)) {
    return NextResponse.json({ tickets: [] });
  }

  const [event] = order.eventId
    ? await db.select({ title: events.title, startsAt: events.startsAt, endsAt: events.endsAt }).from(events).where(eq(events.id, order.eventId)).limit(1)
    : [];
  const expiresAt = ticketExpiry(event?.startsAt, event?.endsAt);
  const rows = await db
    .select({ barcode: tickets.barcode, metadata: tickets.metadata, typeName: ticketTypes.name })
    .from(tickets)
    .leftJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    // Only valid tickets still with the buyer (a transferred ticket is no longer theirs).
    .where(and(eq(tickets.orderId, order.id), eq(tickets.status, "valid"), eq(tickets.attendeeEmail, order.email ?? "")));

  return NextResponse.json({
    eventTitle: event?.title ?? null,
    tickets: rows.map((row) => ({
      ticketTypeName: (row.metadata as { ticketTypeName?: string } | null)?.ticketTypeName ?? row.typeName ?? "Ticket",
      qrValue: createTicketQrPayload(row.barcode, expiresAt),
    })),
  });
}
