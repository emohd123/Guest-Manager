import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { orders } from "@/server/db/schema";

type Db = ReturnType<typeof getDb>;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Item = { ticketTypeId: string; name: string; quantity: number };

/** How long tickets are kept for a buyer who is on the bank's page. Same as for seats. */
const HOLD_MINUTES = 10;

export class TicketsUnavailableError extends Error {}

/**
 * Refuses the cart when its tickets are sold or kept for another buyer who is paying.
 * Checkouts of one event wait for each other here, until the transaction ends.
 */
export async function assertTicketsAvailable(tx: Tx, { eventId, email, items }: { eventId: string; email: string; items: Item[] }) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`tickets:${eventId}`}, 0))`);
  for (const item of items) {
    // The buyer's own unfinished payments don't count, so they can go back and try again.
    const [row] = (await tx.execute(sql`
      select tt.quantity_total - coalesce(tt.quantity_sold, 0) as unsold, (
        select coalesce(sum((cart->>'quantity')::int), 0)
        from orders o, jsonb_array_elements(case jsonb_typeof(o.metadata->'checkout'->'cartItems')
          when 'array' then o.metadata->'checkout'->'cartItems' else '[]'::jsonb end) cart
        where o.event_id = tt.event_id and o.status = 'pending'
          and o.created_at > now() - make_interval(mins => ${HOLD_MINUTES})
          and lower(o.email) <> lower(${email})
          and o.metadata->'checkout'->>'seatHoldToken' is null
          and cart->>'ticketTypeId' = tt.id::text
      ) as held
      from ticket_types tt where tt.id = ${item.ticketTypeId}::uuid`)) as unknown as Array<{ unsold: number | null; held: string }>;
    if (!row || row.unsold == null) continue;
    const unsold = Number(row.unsold);
    if (item.quantity > unsold) throw new TicketsUnavailableError(`${item.name} is sold out or has limited availability.`);
    if (item.quantity > unsold - Number(row.held)) {
      throw new TicketsUnavailableError(`Someone else is paying for the last ${item.name} tickets. Please try again in ${HOLD_MINUTES} minutes.`);
    }
  }
}

/** Saves the order that waits for the bank. From then on its tickets are kept for the buyer. */
export async function createPendingOrder(
  values: typeof orders.$inferInsert & { eventId: string; email: string },
  cart: { cartItems: Item[]; seatHoldToken: string | null },
) {
  return getDb().transaction(async (tx) => {
    // Chosen seats have their own hold.
    if (!cart.seatHoldToken) await assertTicketsAvailable(tx, { eventId: values.eventId, email: values.email, items: cart.cartItems });
    const [order] = await tx.insert(orders).values({ ...values, status: "pending" }).returning({ id: orders.id });
    return order;
  });
}
