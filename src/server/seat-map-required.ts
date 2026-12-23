import { and, eq } from "drizzle-orm";
import { readSeatsIoChartKey } from "@/lib/seatsio";
import type { getDb } from "@/server/db";
import { reservedSeats, seatingPlans, seatRows, seatSections } from "@/server/db/schema";

/** Which seat map buyers must use for this event, by the same rule as the event page. */
export async function eventRequiresSeats(db: ReturnType<typeof getDb>, eventId: string, settings: unknown): Promise<"own" | "seats.io" | null> {
  if (readSeatsIoChartKey(settings) && process.env.NEXT_PUBLIC_SEATSIO_WORKSPACE_KEY) return "seats.io";
  const [seat] = await db
    .select({ id: reservedSeats.id })
    .from(reservedSeats)
    .innerJoin(seatRows, eq(seatRows.id, reservedSeats.rowId))
    .innerJoin(seatSections, eq(seatSections.id, seatRows.sectionId))
    .innerJoin(seatingPlans, eq(seatingPlans.id, seatSections.planId))
    .where(and(eq(seatingPlans.eventId, eventId), eq(seatingPlans.enabled, true)))
    .limit(1);
  return seat ? "own" : null;
}
