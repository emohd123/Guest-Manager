import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { orders } from "@/server/db/schema";
import {
  checkoutSnapshot,
  fulfilPaidOrder,
  generateOrderNumber,
  outcomeFor,
  type CheckoutSnapshot,
  type CreateHostedCheckoutInput,
  type PaymentOutcome,
} from "@/server/payments/fulfil-order";
import { createPendingOrder } from "@/server/payments/ticket-availability";
import {
  describeBenefitFailure,
  generateBenefitTrackId,
  startBenefitPayment,
  toBenefitAmount,
  type BenefitPaymentResult,
} from "@/lib/benefit";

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
  checkout: CheckoutSnapshot;
};

export type CreateBenefitCheckoutInput = CreateHostedCheckoutInput;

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
    checkout: checkoutSnapshot(input),
  };

  const order = await createPendingOrder(
    {
      companyId: input.companyId,
      eventId: input.eventId,
      orderNumber: generateOrderNumber(),
      email: input.attendeeEmail,
      name: input.attendeeName,
      subtotal: Math.round(input.subtotal),
      serviceFee: Math.round(input.serviceFee),
      discount: Math.round(input.discount),
      total: Math.round(total),
      currency: "BHD",
      paymentMethod: "benefit",
      metadata,
    },
    input,
  );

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

async function findBenefitOrderByPaymentId(paymentId: string) {
  if (!/^\d+$/.test(paymentId)) return null;
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.paymentMethod, "benefit"), sql`${orders.metadata}->'benefit'->>'paymentId' = ${paymentId}`))
    .limit(1);
  return order ?? null;
}

export type BenefitOutcome = PaymentOutcome;

/**
 * Marks a pending BENEFIT order as failed (called from the error URL).
 * BENEFIT does not always send the track id back on a declined or cancelled
 * payment, so the payment id is used to find the order when it is missing.
 */
export async function failBenefitOrder(
  trackId: string,
  reason: string,
  detail?: string,
  paymentId?: string,
): Promise<BenefitOutcome> {
  const order = (trackId ? await findBenefitOrder(trackId) : null) ?? (paymentId ? await findBenefitOrderByPaymentId(paymentId) : null);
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
  const order = (await findBenefitOrder(payment.trackId)) ?? (payment.paymentId ? await findBenefitOrderByPaymentId(payment.paymentId) : null);
  if (!order) {
    console.error("[benefit] Result for unknown track id:", payment.trackId, payment.paymentId);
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

  return fulfilPaidOrder({
    order,
    metadata,
    appBaseUrl,
    logTag: "benefit",
    markNeedsReview: (reason) => {
      metadata.benefit.needsReview = reason;
    },
  });
}
