import crypto from "crypto";
import { and, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { events, guests, orders, ticketTypes, tickets } from "@/server/db/schema";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";
import type { BenefitGatewayResult } from "@/lib/benefit-gateway";

type CartItem = { ticketTypeId: string; name: string; price: number; currency: string; quantity: number };
type BenefitMetadata = {
  provider: "benefit";
  trackId: string;
  cartItems: CartItem[];
  eventPath: string;
  gatewayPaymentId?: string;
  gatewayResult?: string;
};

function asBenefitMetadata(value: unknown): BenefitMetadata | null {
  if (!value || typeof value !== "object") return null;
  const metadata = value as Record<string, unknown>;
  const benefit = metadata.benefit;
  if (!benefit || typeof benefit !== "object") return null;
  const data = benefit as Record<string, unknown>;
  if (data.provider !== "benefit" || typeof data.trackId !== "string" || typeof data.eventPath !== "string" || !Array.isArray(data.cartItems)) return null;
  return data as unknown as BenefitMetadata;
}

export function benefitTrackId() {
  // Gateway documentation calls for a numeric merchant reference. 13 digits
  // of epoch milliseconds plus two random digits avoids exposing an order ID.
  return `${Date.now()}${crypto.randomInt(10, 100)}`;
}

export async function completeBenefitOrder(input: { orderId: string; gatewayResult: BenefitGatewayResult; appBaseUrl: string }) {
  const db = getDb();
  const existing = await db.select().from(orders).where(eq(orders.id, input.orderId)).limit(1);
  const order = existing[0];
  if (!order) throw new Error("Order not found.");
  const benefit = asBenefitMetadata(order.metadata);
  if (!benefit) throw new Error("Order is not a BENEFIT checkout.");
  if (String(input.gatewayResult.udf1 ?? "") !== order.id || String(input.gatewayResult.trackId ?? "") !== benefit.trackId) {
    throw new Error("Payment result does not match this order.");
  }
  if (String(input.gatewayResult.udf2 ?? "") !== order.companyId || String(input.gatewayResult.udf3 ?? "") !== order.eventId) {
    throw new Error("Payment result does not match this event.");
  }
  if (String(input.gatewayResult.currencycode ?? "") !== "048" || order.currency?.toUpperCase() !== "BHD") {
    throw new Error("Payment currency does not match this order.");
  }
  if (order.status === "completed") return { eventPath: benefit.eventPath, alreadyCompleted: true };
  if (order.status !== "pending") throw new Error("Order is not awaiting payment.");

  const amount = Number(input.gatewayResult.amt);
  if (!Number.isFinite(amount) || Math.round(amount * 100) !== order.total) {
    throw new Error("Payment amount does not match this order.");
  }
  const cartItems = benefit.cartItems;
  if (!cartItems.length || cartItems.some((item) => !item.ticketTypeId || !Number.isInteger(item.quantity) || item.quantity <= 0)) {
    throw new Error("Invalid order items.");
  }
  const eventRows = await db.select({ title: events.title, startsAt: events.startsAt, settings: events.settings }).from(events).where(eq(events.id, order.eventId)).limit(1);
  const event = eventRows[0];
  if (!event) throw new Error("Event not found.");
  const ticketTypeRows = await db.select().from(ticketTypes).where(and(eq(ticketTypes.eventId, order.eventId), inArray(ticketTypes.id, cartItems.map((item) => item.ticketTypeId))));
  const ticketTypeById = new Map(ticketTypeRows.map((row) => [row.id, row]));
  const ticketTasks: Array<{ ticketId: string; barcode: string; ticketTypeName: string }> = [];

  await db.transaction(async (tx) => {
    // Lock completion to the first valid callback. Gateway retries must not
    // create duplicate tickets or send duplicate emails.
    const claimed = await tx.update(orders).set({
      status: "completed", paymentMethod: "benefit", completedAt: new Date(), updatedAt: new Date(),
      metadata: { ...(order.metadata as Record<string, unknown>), benefit: { ...benefit, gatewayPaymentId: String(input.gatewayResult.paymentId ?? ""), gatewayResult: String(input.gatewayResult.result ?? "") } },
    }).where(and(eq(orders.id, order.id), eq(orders.status, "pending"))).returning({ id: orders.id });
    if (!claimed[0]) throw new Error("Order was already processed.");

    const [firstName, ...lastNameParts] = (order.name || "Guest").trim().split(/\s+/).filter(Boolean);
    for (const item of cartItems) {
      const ticketType = ticketTypeById.get(item.ticketTypeId);
      if (!ticketType || ticketType.status !== "active") throw new Error("A ticket type is no longer available.");
      const updated = await tx.update(ticketTypes).set({ quantitySold: sql`coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity}`, updatedAt: new Date() }).where(and(eq(ticketTypes.id, ticketType.id), sql`(${ticketTypes.quantityTotal} IS NULL OR coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity} <= ${ticketTypes.quantityTotal})`)).returning({ id: ticketTypes.id });
      if (!updated[0]) throw new Error(`${ticketType.name} is sold out.`);
      for (let index = 0; index < item.quantity; index += 1) {
        const [guest] = await tx.insert(guests).values({ companyId: order.companyId, eventId: order.eventId, firstName: firstName || "Guest", lastName: lastNameParts.join(" "), email: order.email ?? "", status: "confirmed", guestType: ticketType.name ?? item.name, source: "registration" }).returning();
        const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
        const [ticket] = await tx.insert(tickets).values({ companyId: order.companyId, eventId: order.eventId, ticketTypeId: ticketType.id, orderId: order.id, guestId: guest.id, barcode, attendeeName: order.name ?? "Guest", attendeeEmail: order.email ?? "", metadata: { ticketTypeName: ticketType.name ?? item.name, price: item.price, currency: item.currency, paymentProvider: "benefit" }, status: "valid" }).returning();
        ticketTasks.push({ ticketId: ticket.id, barcode, ticketTypeName: ticketType.name ?? item.name });
      }
    }
  });

  for (const ticket of ticketTasks) {
    generateAndSendTicket({ ticketId: ticket.ticketId, toEmail: order.email ?? "", attendeeName: order.name ?? "Guest", ticketTypeName: ticket.ticketTypeName, orderNumber: order.orderNumber, barcode: ticket.barcode, eventName: event.title, eventStartsAt: event.startsAt, appBaseUrl: input.appBaseUrl, eventSettings: event.settings }).catch((error) => console.error("[benefit] ticket send failed:", error));
  }
  return { eventPath: benefit.eventPath, alreadyCompleted: false };
}

export async function cancelBenefitOrder(orderId: string, reason: string) {
  const db = getDb();
  const existing = await db.select().from(orders).where(eq(orders.id, orderId)).limit(1);
  const order = existing[0];
  if (!order || order.status !== "pending") return;
  const benefit = asBenefitMetadata(order.metadata);
  await db.update(orders).set({ status: "cancelled", updatedAt: new Date(), metadata: { ...(order.metadata as Record<string, unknown>), benefit: benefit ? { ...benefit, gatewayResult: reason } : undefined } }).where(and(eq(orders.id, orderId), eq(orders.status, "pending")));
}
