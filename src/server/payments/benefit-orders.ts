import crypto from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { format } from "date-fns";
import { getDb } from "@/server/db";
import { events, guests, orderItems, orders, tickets, ticketTypes } from "@/server/db/schema";
import { sendRegistrationConfirmation } from "@/lib/resend";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";
import {
  describeBenefitFailure,
  generateBenefitTrackId,
  startBenefitPayment,
  toBenefitAmount,
  type BenefitPaymentResult,
} from "@/lib/benefit";

type CartItem = {
  ticketTypeId: string;
  name: string;
  price: number;
  currency: string;
  quantity: number;
};

type BenefitOrderMetadata = {
  benefit: {
    trackId: string;
    amount: string;
    paymentId?: string;
    transId?: string;
    ref?: string;
    authCode?: string;
    result?: string;
    authRespCode?: string;
    failureReason?: string;
    needsReview?: string;
  };
  checkout: {
    attendeeName: string;
    attendeeEmail: string;
    cartItems: CartItem[];
    seatHoldToken: string | null;
    companySlug: string;
    eventSlug: string;
    eventTitle: string;
    promoCode: string;
    discountPercentage: number;
  };
};

class BenefitFulfillmentError extends Error {}

function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD-${timestamp}-${random}`;
}

export type CreateBenefitCheckoutInput = {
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
};

/**
 * Saves a pending order (BENEFIT cannot carry the cart like Stripe metadata
 * does) and asks BENEFIT for a hosted payment page.
 */
export async function createBenefitCheckout(input: CreateBenefitCheckoutInput) {
  if (input.currency.toUpperCase() !== "BHD") {
    throw new Error("BENEFIT only accepts payments in Bahraini Dinar (BHD).");
  }

  const db = getDb();
  const trackId = generateBenefitTrackId();
  const total = input.subtotal + input.serviceFee;
  const amount = toBenefitAmount(total);
  const metadata: BenefitOrderMetadata = {
    benefit: { trackId, amount },
    checkout: {
      attendeeName: input.attendeeName,
      attendeeEmail: input.attendeeEmail,
      cartItems: input.cartItems,
      seatHoldToken: input.seatHoldToken,
      companySlug: input.companySlug,
      eventSlug: input.eventSlug,
      eventTitle: input.eventTitle,
      promoCode: input.promoCode,
      discountPercentage: input.discountPercentage,
    },
  };

  const [order] = await db
    .insert(orders)
    .values({
      companyId: input.companyId,
      eventId: input.eventId,
      orderNumber: generateOrderNumber(),
      status: "pending",
      email: input.attendeeEmail,
      name: input.attendeeName,
      subtotal: Math.round(input.subtotal),
      serviceFee: Math.round(input.serviceFee),
      discount: Math.round(input.discount),
      total: Math.round(total),
      currency: "BHD",
      paymentMethod: "benefit",
      metadata,
    })
    .returning({ id: orders.id });

  const init = await startBenefitPayment({
    trackId,
    amountInHundredths: total,
    responseUrl: `${input.origin}/api/payments/benefit/response`,
    errorUrl: `${input.origin}/api/payments/benefit/error`,
  });

  if (!init.ok) {
    metadata.benefit.failureReason = `${init.error}: ${init.errorText}`;
    await db
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    throw new Error("BENEFIT payment could not be started. Please try again or pay by card.");
  }

  metadata.benefit.paymentId = init.paymentId;
  await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));

  return { checkoutUrl: init.paymentUrl, trackId };
}

async function findBenefitOrder(trackId: string) {
  if (!/^\d+$/.test(trackId)) return null;
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.paymentMethod, "benefit"), sql`${orders.metadata}->'benefit'->>'trackId' = ${trackId}`))
    .limit(1);
  return order ?? null;
}

export type BenefitOutcome = {
  status: "paid" | "failed" | "review" | "not_found";
  message: string;
  orderNumber?: string;
  companySlug?: string;
  eventSlug?: string;
};

function outcomeFor(order: typeof orders.$inferSelect, status: BenefitOutcome["status"], message: string): BenefitOutcome {
  const metadata = order.metadata as BenefitOrderMetadata;
  return {
    status,
    message,
    orderNumber: order.orderNumber,
    companySlug: metadata?.checkout?.companySlug,
    eventSlug: metadata?.checkout?.eventSlug,
  };
}

/** Marks a pending BENEFIT order as failed (called from the error URL). */
export async function failBenefitOrder(trackId: string, reason: string, detail?: string): Promise<BenefitOutcome> {
  const order = await findBenefitOrder(trackId);
  if (!order) return { status: "not_found", message: reason };
  if (order.status === "pending") {
    const metadata = order.metadata as BenefitOrderMetadata;
    metadata.benefit.failureReason = detail ? `${reason} [${detail}]` : reason;
    await getDb()
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
  }
  if (order.status === "completed") return outcomeFor(order, "paid", "Payment received.");
  return outcomeFor(order, "failed", reason);
}

/**
 * Handles the decrypted gateway result. Safe to call more than once for the
 * same payment (merchant notification and the browser redirect both arrive).
 */
export async function completeBenefitPayment(
  payment: BenefitPaymentResult,
  appBaseUrl: string,
): Promise<BenefitOutcome> {
  const order = await findBenefitOrder(payment.trackId);
  if (!order) {
    console.error("[benefit] Result for unknown track id:", payment.trackId);
    return { status: "not_found", message: "We could not find this order." };
  }

  const db = getDb();
  const metadata = order.metadata as BenefitOrderMetadata;
  metadata.benefit = {
    ...metadata.benefit,
    paymentId: payment.paymentId || metadata.benefit.paymentId,
    transId: payment.transId,
    ref: payment.ref,
    authCode: payment.authCode,
    result: payment.result,
    authRespCode: payment.authRespCode,
  };

  if (order.status === "completed") return outcomeFor(order, "paid", "Payment received.");

  if (payment.result !== "CAPTURED") {
    const reason = describeBenefitFailure(payment.result, payment.authRespCode);
    metadata.benefit.failureReason = reason;
    await db
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
    return outcomeFor(order, "failed", reason);
  }

  if (Number(payment.amt).toFixed(3) !== metadata.benefit.amount) {
    console.error("[benefit] Amount mismatch:", {
      orderNumber: order.orderNumber,
      expected: metadata.benefit.amount,
      received: payment.amt,
    });
    metadata.benefit.needsReview = `Amount mismatch: expected ${metadata.benefit.amount}, received ${payment.amt}`;
    await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return outcomeFor(order, "review", "Your payment was received but needs a manual check. Our team will contact you.");
  }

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
      // Only one caller can move the order out of "pending".
      const claimed = await tx
        .update(orders)
        .set({ status: "completed", completedAt: new Date(), metadata, updatedAt: new Date() })
        .where(and(eq(orders.id, order.id), eq(orders.status, "pending")))
        .returning({ id: orders.id });
      if (!claimed[0]) return;
      fulfilled = true;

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
          if (!updated[0]) throw new BenefitFulfillmentError(`${item.name} sold out before payment finished.`);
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
        await tx.execute(sql`select finalize_seat_hold(
          ${seatHoldToken}::uuid,
          ${order.id}::uuid,
          ${ticketTasks.map((task) => task.ticketId)}::uuid[]
        )`);
      }
    });
  } catch (error) {
    // The customer has paid, so never cancel here: flag the order for staff.
    console.error("[benefit] Paid order could not be fulfilled:", order.orderNumber, error);
    metadata.benefit.needsReview =
      error instanceof BenefitFulfillmentError ? error.message : "Tickets could not be issued automatically.";
    await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return outcomeFor(order, "review", "Your payment was received, but we could not issue the tickets automatically. Our team will contact you.");
  }

  if (!fulfilled) return outcomeFor(order, "paid", "Payment received.");

  const [eventRow] = await db
    .select({ title: events.title, startsAt: events.startsAt, settings: events.settings })
    .from(events)
    .where(eq(events.id, eventId))
    .limit(1);

  for (const task of ticketTasks) {
    generateAndSendTicket({
      ticketId: task.ticketId,
      toEmail: attendeeEmail,
      attendeeName: attendeeName || "Guest",
      ticketTypeName: task.ticketTypeName,
      orderNumber: order.orderNumber,
      barcode: task.barcode,
      eventName: eventRow?.title ?? metadata.checkout.eventTitle ?? "Event",
      eventStartsAt: eventRow?.startsAt ?? new Date(),
      appBaseUrl,
      eventSettings: eventRow?.settings,
    }).catch((emailErr) => console.error("[benefit] Failed to send ticket email:", emailErr));
  }

  try {
    await sendRegistrationConfirmation({
      to: attendeeEmail,
      attendeeName: attendeeName || "Guest",
      eventTitle: eventRow?.title ?? metadata.checkout.eventTitle ?? "Your Event",
      eventDate: eventRow?.startsAt ? format(new Date(eventRow.startsAt), "PPP p") : "",
      orderNumber: order.orderNumber,
      tickets: cartItems.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        price: item.price,
        currency: item.currency,
      })),
      total: order.total ?? 0,
      currency: "BHD",
      isFree: false,
    });
  } catch (emailError) {
    console.error("[benefit] Failed to send confirmation email:", emailError);
  }

  return outcomeFor(order, "paid", "Payment received.");
}
