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
  describeMpgsFailure,
  generateMpgsOrderId,
  initiateMpgsCheckout,
  isValidMpgsOrderId,
  retrieveMpgsOrder,
  toMpgsAmount,
} from "@/lib/mpgs";

type MpgsOrderMetadata = {
  mpgs: {
    orderId: string;
    amount: string;
    currency: string;
    sessionId?: string;
    successIndicator?: string;
    resultIndicatorMatched?: boolean;
    status?: string;
    result?: string;
    gatewayCode?: string;
    acquirerCode?: string;
    transactionId?: string;
    receipt?: string;
    authorizationCode?: string;
    failureReason?: string;
    needsReview?: string;
  };
  checkout: CheckoutSnapshot;
};

const CANCELLED_REASON = "The payment was cancelled. No money was taken.";

/**
 * Saves a pending order and opens a Mastercard Gateway hosted checkout
 * session. Returns the URL of our own page that redirects to the gateway.
 */
export async function createMpgsCheckout(input: CreateHostedCheckoutInput) {
  const currency = input.currency.toUpperCase();
  if (currency !== "BHD") {
    throw new Error("Card payments are only available in Bahraini Dinar (BHD).");
  }

  const db = getDb();
  const mpgsOrderId = generateMpgsOrderId();
  const total = input.subtotal + input.serviceFee;
  const amount = toMpgsAmount(total);
  const metadata: MpgsOrderMetadata = {
    mpgs: { orderId: mpgsOrderId, amount, currency },
    checkout: checkoutSnapshot(input),
  };

  const orderNumber = generateOrderNumber();
  const order = await createPendingOrder(
    {
      companyId: input.companyId,
      eventId: input.eventId,
      orderNumber,
      email: input.attendeeEmail,
      name: input.attendeeName,
      subtotal: Math.round(input.subtotal),
      serviceFee: Math.round(input.serviceFee),
      discount: Math.round(input.discount),
      total: Math.round(total),
      currency,
      paymentMethod: "mpgs",
      metadata,
    },
    input,
  );

  const query = `order=${encodeURIComponent(mpgsOrderId)}`;
  const init = await initiateMpgsCheckout({
    orderId: mpgsOrderId,
    amountInHundredths: total,
    currency,
    description: `${input.eventTitle} – ${orderNumber}`,
    returnUrl: `${input.origin}/api/payments/mpgs/return?${query}`,
    cancelUrl: `${input.origin}/api/payments/mpgs/cancel?${query}`,
  });

  if (!init.ok) {
    metadata.mpgs.failureReason = `${init.error}: ${init.errorText}`;
    await db
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(eq(orders.id, order.id));
    throw new Error("Card payment could not be started. Please try again or pay with BENEFIT.");
  }

  metadata.mpgs.sessionId = init.sessionId;
  metadata.mpgs.successIndicator = init.successIndicator;
  await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));

  return {
    checkoutUrl: `/checkout/card-pay?session=${encodeURIComponent(init.sessionId)}`,
    mpgsOrderId,
  };
}

async function findMpgsOrder(mpgsOrderId: string) {
  if (!isValidMpgsOrderId(mpgsOrderId)) return null;
  const db = getDb();
  const [order] = await db
    .select()
    .from(orders)
    .where(and(eq(orders.paymentMethod, "mpgs"), sql`${orders.metadata}->'mpgs'->>'orderId' = ${mpgsOrderId}`))
    .limit(1);
  return order ?? null;
}

/** Marks a pending card order as failed or cancelled. */
export async function failMpgsOrder(mpgsOrderId: string, reason = CANCELLED_REASON, detail?: string): Promise<PaymentOutcome> {
  const order = await findMpgsOrder(mpgsOrderId);
  if (!order) return { status: "not_found", message: reason };
  if (order.status === "completed") return outcomeFor(order, "paid", "Payment received.");
  if (order.status === "pending") {
    const metadata = order.metadata as MpgsOrderMetadata;
    metadata.mpgs.failureReason = detail ? `${reason} [${detail}]` : reason;
    await getDb()
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
  }
  return outcomeFor(order, "failed", reason);
}

/**
 * Called when the gateway sends the customer back to our returnUrl. The
 * gateway's own order record (RETRIEVE ORDER) is the source of truth; the
 * resultIndicator is checked too. Safe to call more than once.
 */
export async function completeMpgsPayment(
  mpgsOrderId: string,
  resultIndicator: string,
  appBaseUrl: string,
): Promise<PaymentOutcome> {
  const order = await findMpgsOrder(mpgsOrderId);
  if (!order) {
    console.error("[mpgs] Return for unknown order id:", mpgsOrderId);
    return { status: "not_found", message: "We could not find this order." };
  }
  if (order.status === "completed") return outcomeFor(order, "paid", "Payment received.");

  const db = getDb();
  const metadata = order.metadata as MpgsOrderMetadata;
  const indicatorMatched = Boolean(resultIndicator) && resultIndicator === metadata.mpgs.successIndicator;
  metadata.mpgs.resultIndicatorMatched = indicatorMatched;

  let gateway: Awaited<ReturnType<typeof retrieveMpgsOrder>>;
  try {
    gateway = await retrieveMpgsOrder(mpgsOrderId);
  } catch (error) {
    console.error("[mpgs] Retrieve order failed:", mpgsOrderId, error);
    // Leave the order pending: staff (or a retry of this URL) can confirm it later.
    return outcomeFor(order, "review", "We could not confirm your card payment yet. If money was taken, our team will contact you.");
  }

  metadata.mpgs = {
    ...metadata.mpgs,
    status: gateway.status,
    result: gateway.result,
    gatewayCode: gateway.gatewayCode,
    acquirerCode: gateway.acquirerCode,
    transactionId: gateway.transactionId,
    receipt: gateway.receipt,
    authorizationCode: gateway.authorizationCode,
  };

  const expectedAmount = metadata.mpgs.amount;
  const capturedAmount = Number(gateway.totalCapturedAmount || 0).toFixed(3);
  const captured = gateway.ok && (gateway.status === "CAPTURED" || (gateway.result === "SUCCESS" && capturedAmount === expectedAmount));

  if (!captured) {
    if (!gateway.ok && gateway.httpStatus >= 500) {
      console.error("[mpgs] Retrieve order error:", { mpgsOrderId, httpStatus: gateway.httpStatus, cause: gateway.errorCause });
      return outcomeFor(order, "review", "We could not confirm your card payment yet. If money was taken, our team will contact you.");
    }
    // No transaction and no success indicator usually means the customer left the payment page.
    const reason = describeMpgsFailure(gateway.gatewayCode || (indicatorMatched ? "" : "CANCELLED"));
    console.warn("[mpgs] Payment not captured:", {
      mpgsOrderId,
      httpStatus: gateway.httpStatus,
      status: gateway.status,
      result: gateway.result,
      gatewayCode: gateway.gatewayCode,
      acquirerCode: gateway.acquirerCode,
      indicatorMatched,
      cause: gateway.errorCause,
      explanation: gateway.errorExplanation,
    });
    metadata.mpgs.failureReason = reason;
    await db
      .update(orders)
      .set({ status: "cancelled", metadata, updatedAt: new Date() })
      .where(and(eq(orders.id, order.id), eq(orders.status, "pending")));
    return outcomeFor(order, "failed", reason);
  }

  if (!indicatorMatched) {
    console.warn("[mpgs] resultIndicator did not match, but the gateway reports the order as captured:", mpgsOrderId);
  }

  const amountMatches = Number(gateway.amount).toFixed(3) === expectedAmount && gateway.currency === metadata.mpgs.currency;
  if (!amountMatches) {
    console.error("[mpgs] Amount mismatch:", {
      orderNumber: order.orderNumber,
      expected: `${expectedAmount} ${metadata.mpgs.currency}`,
      received: `${gateway.amount} ${gateway.currency}`,
    });
    metadata.mpgs.needsReview = `Amount mismatch: expected ${expectedAmount} ${metadata.mpgs.currency}, received ${gateway.amount} ${gateway.currency}`;
    await db.update(orders).set({ metadata, updatedAt: new Date() }).where(eq(orders.id, order.id));
    return outcomeFor(order, "review", "Your payment was received but needs a manual check. Our team will contact you.");
  }

  return fulfilPaidOrder({
    order,
    metadata,
    appBaseUrl,
    logTag: "mpgs",
    markNeedsReview: (reason) => {
      metadata.mpgs.needsReview = reason;
    },
  });
}
