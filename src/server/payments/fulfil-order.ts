import { eventLocalTime } from "@/lib/timezones";
import { saveBuyerContact } from "@/server/services/buyer-contact";
import crypto from "crypto";
import { pgUuidArray } from "@/server/db/pg-uuid-array";
import { and, eq, inArray, sql } from "drizzle-orm";
import { format } from "date-fns";
import { getDb } from "@/server/db";
import { events, guests, orderItems, orders, promotions, tickets, ticketTypes } from "@/server/db/schema";
import { sendRegistrationConfirmation } from "@/lib/resend";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";

/**
 * Shared pieces of the "pending order, pay at a bank hosted page, then issue
 * tickets" flow used by BENEFIT and Mastercard Gateway (Visa / Mastercard).
 */

export type CartItem = {
  ticketTypeId: string;
  name: string;
  price: number;
  currency: string;
  quantity: number;
};

export type CheckoutSnapshot = {
  attendeeName: string;
  attendeeEmail: string;
  cartItems: CartItem[];
  seatHoldToken: string | null;
  companySlug: string;
  eventSlug: string;
  eventTitle: string;
  promoCode: string;
  discountPercentage: number;
  /** Walk-in quick buy: hash of the buyer's browser key, so the payment result page can show the ticket QR codes. */
  walkInKeyHash?: string;
};

export type CreateHostedCheckoutInput = {
  origin: string;
  companyId: string;
  eventId: string;
  companySlug: string;
  eventSlug: string;
  eventTitle: string;
  attendeeName: string;
  attendeeEmail: string;
  cartItems: CartItem[];
  seatHoldToken: string | null;
  /** All amounts are in hundredths, like the rest of the app. */
  subtotal: number;
  serviceFee: number;
  discount: number;
  currency: string;
  promoCode: string;
  discountPercentage: number;
  walkInKeyHash?: string;
};

export function checkoutSnapshot(input: CreateHostedCheckoutInput): CheckoutSnapshot {
  return {
    attendeeName: input.attendeeName,
    attendeeEmail: input.attendeeEmail,
    cartItems: input.cartItems,
    seatHoldToken: input.seatHoldToken,
    companySlug: input.companySlug,
    eventSlug: input.eventSlug,
    eventTitle: input.eventTitle,
    promoCode: input.promoCode,
    discountPercentage: input.discountPercentage,
    ...(input.walkInKeyHash ? { walkInKeyHash: input.walkInKeyHash } : {}),
  };
}

export function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD-${timestamp}-${random}`;
}

export type PaymentOutcome = {
  status: "paid" | "failed" | "review" | "not_found";
  message: string;
  orderNumber?: string;
  companySlug?: string;
  eventSlug?: string;
};

export type OrderRow = typeof orders.$inferSelect;

export function outcomeFor(order: OrderRow, status: PaymentOutcome["status"], message: string): PaymentOutcome {
  const metadata = order.metadata as { checkout?: CheckoutSnapshot } | null;
  return {
    status,
    message,
    orderNumber: order.orderNumber,
    companySlug: metadata?.checkout?.companySlug,
    eventSlug: metadata?.checkout?.eventSlug,
  };
}

class FulfillmentError extends Error {}

export type FulfilPaidOrderInput = {
  order: OrderRow;
  /** Full order metadata; written when the order is claimed. */
  metadata: { checkout: CheckoutSnapshot } & Record<string, unknown>;
  appBaseUrl: string;
  /** Prefix for log lines, e.g. "benefit". */
  logTag: string;
  /** Records a staff review note in the provider's metadata section. */
  markNeedsReview: (reason: string) => void;
};

/**
 * Moves a paid pending order to "completed", issues tickets and sends the
 * emails. Safe to call more than once: only one caller can claim the order.
 */
export async function fulfilPaidOrder({
  order,
  metadata,
  appBaseUrl,
  logTag,
  markNeedsReview,
}: FulfilPaidOrderInput): Promise<PaymentOutcome> {
  const db = getDb();
  const { attendeeName, attendeeEmail, cartItems, seatHoldToken } = metadata.checkout;
  const companyId = order.companyId;
  const eventId = order.eventId;
  const ticketTasks: Array<{ ticketId: string; barcode: string; ticketTypeName: string }> = [];
  let fulfilled = false;

  try {
    const ticketTypeIds = [...new Set(cartItems.map((item) => item.ticketTypeId))];
    const ticketTypeRows = ticketTypeIds.length
      ? await db
          .select({ id: ticketTypes.id, name: ticketTypes.name })
          .from(ticketTypes)
          .where(and(inArray(ticketTypes.id, ticketTypeIds), eq(ticketTypes.companyId, companyId), eq(ticketTypes.eventId, eventId)))
      : [];
    const ticketTypeNameById = new Map(ticketTypeRows.map((row) => [row.id, row.name ?? "Ticket"]));

    await db.transaction(async (tx) => {
      // Only one caller can complete the order. The bank has confirmed the
      // money, so a "cancelled" order (an earlier cancel/failed try on the
      // same payment page) is completed too: a paid order always gets tickets.
      const claimed = await tx
        .update(orders)
        .set({ status: "completed", completedAt: new Date(), metadata, updatedAt: new Date() })
        .where(and(eq(orders.id, order.id), inArray(orders.status, ["pending", "cancelled"])))
        .returning({ id: orders.id });
      if (!claimed[0]) return;
      fulfilled = true;

      if (metadata.checkout.promoCode) {
        // Already paid, so count the tickets but never refuse them.
        await tx
          .update(promotions)
          .set({ currentUses: sql`coalesce(${promotions.currentUses}, 0) + ${cartItems.reduce((sum, item) => sum + item.quantity, 0)}` })
          .where(and(eq(promotions.eventId, eventId), eq(promotions.code, metadata.checkout.promoCode)));
      }

      const discountFactor = 1 - (metadata.checkout.discountPercentage || 0) / 100;
      await tx.insert(orderItems).values(
        cartItems.map((item) => ({
          orderId: order.id,
          ticketTypeId: item.ticketTypeId,
          quantity: item.quantity,
          unitPrice: Math.round(item.price * discountFactor),
          total: Math.round(item.price * discountFactor * item.quantity),
        })),
      );

      for (const item of cartItems) {
        if (!seatHoldToken) {
          const updated = await tx
            .update(ticketTypes)
            .set({
              quantitySold: sql`coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity}`,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(ticketTypes.id, item.ticketTypeId),
                sql`(${ticketTypes.quantityTotal} IS NULL OR coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity} <= ${ticketTypes.quantityTotal})`,
              ),
            )
            .returning({ id: ticketTypes.id });
          if (!updated[0]) throw new FulfillmentError(`${item.name} sold out before payment finished.`);
        }

        const ticketTypeName = ticketTypeNameById.get(item.ticketTypeId) ?? item.name;
        for (let i = 0; i < item.quantity; i++) {
          const [firstName, ...lastNameParts] = (attendeeName || "Guest").trim().split(/\s+/).filter(Boolean);
          const [guest] = await tx
            .insert(guests)
            .values({
              companyId,
              eventId,
              firstName: firstName || "Guest",
              lastName: lastNameParts.join(" "),
              email: attendeeEmail,
              status: "confirmed",
              guestType: ticketTypeName,
            })
            .returning();

          const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
          const [ticket] = await tx
            .insert(tickets)
            .values({
              companyId,
              eventId,
              ticketTypeId: item.ticketTypeId,
              orderId: order.id,
              guestId: guest.id,
              barcode,
              attendeeName: attendeeName || "Guest",
              attendeeEmail,
              status: "valid",
            })
            .returning({ id: tickets.id });

          ticketTasks.push({ ticketId: ticket.id, barcode, ticketTypeName });
        }
      }

      if (seatHoldToken) {
        // Seat holds last 5 minutes, but the bank page can take longer. The
        // buyer has paid, so renew their own unbought hold before turning it
        // into sold seats. A seat someone else already bought still fails.
        await tx.execute(sql`update seat_holds
          set expires_at = greatest(expires_at, now() + interval '5 minutes')
          where hold_token = ${seatHoldToken}::uuid and status = 'pending'`);
        await tx.execute(sql`select finalize_seat_hold(
          ${seatHoldToken}::uuid,
          ${order.id}::uuid,
          ${pgUuidArray(ticketTasks.map((task) => task.ticketId))}::uuid[]
        )`);
      }
    });
  } catch (error) {
    // The customer has paid, so never cancel here: flag the order for staff.
    console.error(`[${logTag}] Paid order could not be fulfilled:`, order.orderNumber, error);
    markNeedsReview(error instanceof FulfillmentError
      ? error.message
      : `Tickets could not be issued automatically: ${error instanceof Error ? error.message.slice(0, 300) : "unknown error"}`);
    await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return outcomeFor(order, "review", "Your payment was received, but we could not issue the tickets automatically. Our team will contact you.");
  }

  if (!fulfilled) {
    // Someone else completed it (the other bank callback); only say "paid" if it really is.
    const [current] = await db.select({ status: orders.status }).from(orders).where(eq(orders.id, order.id)).limit(1);
    if (current?.status === "completed") return outcomeFor(order, "paid", "Payment received.");
    console.error(`[${logTag}] Paid order was not completed:`, order.orderNumber, current?.status);
    markNeedsReview(`Payment captured but order status is ${current?.status ?? "unknown"}.`);
    await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return outcomeFor(order, "review", "Your payment was received, but we could not issue the tickets automatically. Our team will contact you.");
  }

  await saveBuyerContact({ companyId, name: attendeeName, email: attendeeEmail });

  const [eventRow] = await db
    .select({ title: events.title, startsAt: events.startsAt, endsAt: events.endsAt, settings: events.settings })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  // Wait for the ticket emails: on Vercel, work left running after the
  // response can be stopped before the email is sent.
  await Promise.allSettled(ticketTasks.map((task) =>
    generateAndSendTicket({
      ticketId: task.ticketId,
      toEmail: attendeeEmail,
      attendeeName: attendeeName || "Guest",
      ticketTypeName: task.ticketTypeName,
      orderNumber: order.orderNumber,
      barcode: task.barcode,
      eventName: eventRow?.title ?? metadata.checkout.eventTitle ?? "Event",
      eventStartsAt: eventRow?.startsAt ?? new Date(),
      eventEndsAt: eventRow?.endsAt ?? undefined,
      appBaseUrl,
      eventSettings: eventRow?.settings,
    }).catch((emailErr) => console.error(`[${logTag}] Failed to send ticket email:`, emailErr)),
  ));

  try {
    await sendRegistrationConfirmation({
      to: attendeeEmail,
      attendeeName: attendeeName || "Guest",
      eventTitle: eventRow?.title ?? metadata.checkout.eventTitle ?? "Your Event",
      eventDate: eventRow?.startsAt ? format(eventLocalTime(eventRow.startsAt), "PPP p") : "",
      orderNumber: order.orderNumber,
      tickets: cartItems.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        // Chosen seats can cost more than the ticket type's own price: show what was really charged.
        price: cartItems.length === 1 && order.subtotal ? order.subtotal / item.quantity : item.price,
        currency: item.currency,
      })),
      total: order.total ?? 0,
      currency: order.currency ?? "BHD",
      isFree: false,
    });
  } catch (emailError) {
    console.error(`[${logTag}] Failed to send confirmation email:`, emailError);
  }

  return outcomeFor(order, "paid", "Payment received.");
}
