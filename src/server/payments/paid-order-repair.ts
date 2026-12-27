import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { events, orders, tickets, ticketTypes } from "@/server/db/schema";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";
import { fulfilPaidOrder, type CheckoutSnapshot, type PaymentOutcome } from "@/server/payments/fulfil-order";

/**
 * Finds orders where the bank took the money but the buyer has no tickets,
 * and lets staff issue (or resend) the tickets from the dashboard.
 */

type ProviderKey = "mpgs" | "benefit";
type ProviderSection = { status?: string; result?: string; needsReview?: string; receipt?: string; paymentId?: string; transId?: string };
type RepairMetadata = { checkout?: CheckoutSnapshot } & Partial<Record<ProviderKey, ProviderSection>> & Record<string, unknown>;

function providerOf(metadata: RepairMetadata): ProviderKey | null {
  if (metadata.mpgs && typeof metadata.mpgs === "object") return "mpgs";
  if (metadata.benefit && typeof metadata.benefit === "object") return "benefit";
  return null;
}

/** True when the bank reports the money as taken. */
export function bankCaptured(metadata: unknown): boolean {
  const meta = (metadata ?? {}) as RepairMetadata;
  return meta.mpgs?.status === "CAPTURED" || meta.benefit?.result === "CAPTURED";
}

/** Turns a technical review note into words staff understand. */
function friendlyReason(note: string | undefined): string | undefined {
  if (!note) return undefined;
  if (/held seats|seat hold/i.test(note)) return "The seat hold ran out while the buyer was on the bank page, so no ticket was issued.";
  if (/sold out/i.test(note)) return note;
  if (/amount mismatch/i.test(note)) return `The amount paid does not match the order. Check with the bank first. (${note})`;
  if (/order status is/i.test(note)) return "The bank took the payment, but the order was not completed.";
  if (/could not be issued automatically/i.test(note)) return "The bank took the payment, but the tickets could not be issued automatically.";
  return note;
}

/**
 * Why this order needs staff attention, or null when it is fine: the bank
 * took the money (or a review note was left) but the order never completed.
 */
export function paidNoTicketReason(order: { status: string | null; metadata: unknown }): string | null {
  if (order.status === "completed" || order.status === "refunded") return null;
  const meta = (order.metadata ?? {}) as RepairMetadata;
  const review = friendlyReason(meta.mpgs?.needsReview ?? meta.benefit?.needsReview);
  if (bankCaptured(meta)) return review ?? "The bank took the payment, but no tickets were issued.";
  return review ?? null;
}

/** Bank reference shown to staff next to the warning. */
export function bankReference(metadata: unknown): string | null {
  const meta = (metadata ?? {}) as RepairMetadata;
  return meta.mpgs?.receipt ?? meta.benefit?.transId ?? meta.benefit?.paymentId ?? null;
}

/** SQL filter for orders that may need attention (refined with paidNoTicketReason). */
export const attentionCandidateSql = sql`(
  ${orders.status} not in ('completed', 'refunded')
  and (
    ${orders.metadata}->'mpgs'->>'status' = 'CAPTURED'
    or ${orders.metadata}->'benefit'->>'result' = 'CAPTURED'
    or ${orders.metadata}->'mpgs'->>'needsReview' is not null
    or ${orders.metadata}->'benefit'->>'needsReview' is not null
  )
)`;

export type IssueTicketsResult = PaymentOutcome & { seatDropped: boolean };

/**
 * Issues the tickets of a paid order that got stuck. Only for orders the bank
 * confirmed as paid. When the buyer's seat hold is gone, the tickets are issued
 * without a seat and the order notes it, so staff can seat them by hand.
 */
export async function issueTicketsForPaidOrder(orderId: string, companyId: string, appBaseUrl: string): Promise<IssueTicketsResult> {
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.companyId, companyId)))
    .limit(1);
  if (!order) throw new Error("Order not found.");
  if (order.status === "completed") throw new Error("This order already has its tickets. Use Resend tickets instead.");
  if (order.status === "refunded") throw new Error("This order was refunded.");

  const metadata = (order.metadata ?? {}) as RepairMetadata;
  if (!bankCaptured(metadata)) throw new Error("The bank has not confirmed this payment, so no tickets can be issued.");
  if (!metadata.checkout?.cartItems?.length) throw new Error("This order has no ticket details to issue.");
  const provider = providerOf(metadata) ?? "mpgs";

  // Clear the old note: a new failure writes a fresh one.
  const section = { ...(metadata[provider] ?? {}) } as ProviderSection & Record<string, unknown>;
  if (section.needsReview) section.previousReview = section.needsReview;
  delete section.needsReview;
  metadata[provider] = section;

  let seatDropped = false;
  const holdToken = metadata.checkout.seatHoldToken;
  if (holdToken) {
    const held = await db.execute(sql`select count(*)::int as n from seat_holds
      where hold_token = ${holdToken}::uuid and status = 'pending'`);
    const rows = (held as unknown as { rows?: Array<{ n: number }> }).rows ?? (held as unknown as Array<{ n: number }>);
    const count = Number(rows?.[0]?.n ?? 0);
    if (count === 0) {
      seatDropped = true;
      metadata.checkout = { ...metadata.checkout, seatHoldToken: null };
      section.seatNote = "The seat hold had run out, so the tickets were issued without a seat. Seat this guest by hand.";
    }
  }

  const outcome = await fulfilPaidOrder({
    order,
    metadata: metadata as { checkout: CheckoutSnapshot } & Record<string, unknown>,
    appBaseUrl,
    logTag: `${provider}-staff`,
    markNeedsReview: (reason) => {
      section.needsReview = reason;
    },
  });
  return { ...outcome, seatDropped };
}

/** Emails every valid ticket of a completed order again. Returns how many were sent. */
export async function resendOrderTickets(orderId: string, companyId: string, appBaseUrl: string) {
  const db = getDb();
  const [order] = await db
    .select({ id: orders.id, status: orders.status, orderNumber: orders.orderNumber, eventId: orders.eventId })
    .from(orders)
    .where(and(eq(orders.id, orderId), eq(orders.companyId, companyId)))
    .limit(1);
  if (!order) throw new Error("Order not found.");
  if (order.status !== "completed") throw new Error("Only completed orders have tickets to resend.");

  const rows = await db
    .select({
      id: tickets.id,
      barcode: tickets.barcode,
      attendeeName: tickets.attendeeName,
      attendeeEmail: tickets.attendeeEmail,
      ticketTypeName: ticketTypes.name,
    })
    .from(tickets)
    .leftJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    .where(and(eq(tickets.orderId, order.id), eq(tickets.companyId, companyId), inArray(tickets.status, ["valid"])));
  const sendable = rows.filter((row) => row.attendeeEmail && row.barcode);
  if (!sendable.length) throw new Error("This order has no valid tickets with an email address.");

  const [eventRow] = await db
    .select({ title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, settings: events.settings })
    .from(events)
    .where(eq(events.id, order.eventId))
    .limit(1);

  const results = await Promise.allSettled(
    sendable.map((row) =>
      generateAndSendTicket({
        ticketId: row.id,
        toEmail: row.attendeeEmail!,
        attendeeName: row.attendeeName || "Guest",
        ticketTypeName: row.ticketTypeName ?? "Ticket",
        orderNumber: order.orderNumber,
        barcode: row.barcode!,
        eventName: eventRow?.title ?? "Event",
        eventStartsAt: eventRow?.startsAt ?? new Date(),
        eventEndsAt: eventRow?.endsAt ?? undefined,
        appBaseUrl,
        eventSettings: eventRow?.settings,
      }),
    ),
  );
  const sent = results.filter((result) => result.status === "fulfilled" && result.value).length;
  return { sent, total: sendable.length, emails: [...new Set(sendable.map((row) => row.attendeeEmail!))] };
}

export function staffAppBaseUrl() {
  const configured = process.env.NEXT_PUBLIC_APP_URL?.trim();
  if (!configured || /events-hub-vert\.vercel\.app/.test(configured)) return "https://www.iticket.info";
  return configured.replace(/\/$/, "");
}
