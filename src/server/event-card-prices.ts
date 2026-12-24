import { readSeatsIoChartKey, readSeatsIoPricing } from "@/lib/seatsio";
import type { createSupabaseAdminClient } from "@/server/supabase/admin";

type Price = { price: number; available: boolean };
type Ticket = { price: number | null; quantity_total: number | null; quantity_sold: number | null };
type PlanRow = {
  event_id: string;
  metadata: { tables?: Record<string, { whole?: boolean }> } | null;
  seat_sections: Array<{
    name: string;
    price: number | null;
    seat_rows: Array<{ price: number | null; reserved_seats: Array<{ price: number | null; sold_ticket_id: string | null; inventory_status: string | null }> }>;
  }>;
};

/** What a buyer can choose on each event's own seat map: single seats, or whole tables at the table's full price. */
export async function readSeatMapPrices(db: ReturnType<typeof createSupabaseAdminClient>, eventIds: string[]) {
  const prices = new Map<string, Price[]>();
  if (!eventIds.length) return prices;
  const { data, error } = await db
    .from("seating_plans")
    .select("event_id,metadata,seat_sections(name,price,seat_rows(price,reserved_seats(price,sold_ticket_id,inventory_status)))")
    .in("event_id", eventIds)
    .eq("enabled", true);
  if (error) {
    // The cards still work with the ticket prices, so a seat map problem must not empty the home page.
    console.error("seat map prices failed", error);
    return prices;
  }
  for (const plan of (data ?? []) as unknown as PlanRow[]) {
    const options = (plan.seat_sections ?? []).flatMap((section) => {
      const seats = (section.seat_rows ?? []).flatMap((row) => (row.reserved_seats ?? []).map((seat) => ({
        price: seat.price ?? row.price ?? section.price ?? 0,
        available: !seat.sold_ticket_id && seat.inventory_status !== "blocked",
      })));
      if (!plan.metadata?.tables?.[section.name]?.whole || !seats.length) return seats;
      return [{ price: seats.reduce((sum, seat) => sum + seat.price, 0), available: seats.every((seat) => seat.available) }];
    });
    if (options.length) prices.set(plan.event_id, options);
  }
  return prices;
}

/** Lowest and highest seat map price of one event, or nulls when seats aren't chosen on a map. */
export async function readSeatPriceRange(db: ReturnType<typeof createSupabaseAdminClient>, eventId: string, settings: unknown) {
  return cardPriceRange(settings, [], (await readSeatMapPrices(db, [eventId])).get(eventId));
}

/** Lowest and highest price for an event card, in hundredths. Sold-out choices count only when nothing else is left. */
export function cardPriceRange(settings: unknown, tickets: Ticket[], seatMap?: Price[]) {
  const seatsIo = readSeatsIoChartKey(settings) && process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY
    ? readSeatsIoPricing(settings).map(({ price }) => ({ price, available: true }))
    : [];
  const ticketPrices = tickets.map((ticket) => ({
    price: ticket.price ?? 0,
    available: !ticket.quantity_total || (ticket.quantity_sold ?? 0) < ticket.quantity_total,
  }));
  const all = seatsIo.length ? seatsIo : seatMap?.length ? seatMap : ticketPrices;
  if (!all.length) return { minPrice: null, maxPrice: null };
  const open = all.filter((option) => option.available);
  const values = (open.length ? open : all).map((option) => option.price);
  return { minPrice: Math.min(...values), maxPrice: Math.max(...values) };
}
