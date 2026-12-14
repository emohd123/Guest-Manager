import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { loadEventReport } from "@/server/reports/event-report";
import { organizerOwnsEvent, verifyOrganizer } from "../../../access";

export const dynamic = "force-dynamic";

/** Event report for the app's organiser screen: headline numbers and breakdowns. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const profile = await verifyOrganizer(request);
  if (profile instanceof NextResponse) return profile;
  const { eventId } = await params;
  if (!(await organizerOwnsEvent(profile, eventId))) return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
  try {
    const report = await loadEventReport(createSupabaseAdminClient(), profile.companyId, eventId);
    const attendees = report.tickets.filter((ticket) => ticket.status !== "voided");
    return NextResponse.json(
      {
        event: report.event,
        summary: report.summary,
        byTicketType: report.byTicketType,
        byPaymentMethod: report.byPaymentMethod,
        salesByDay: report.salesByDay,
        // Attendee list and latest orders for the app's event details screen.
        attendeeCount: attendees.length,
        attendees: attendees.slice(0, 3000).map((ticket) => ({
          name: ticket.attendee,
          email: ticket.email,
          ticketType: ticket.ticketType,
          orderNumber: ticket.orderNumber,
          checkedIn: ticket.checkedIn,
          checkedInAt: ticket.checkedInAt,
          code: ticket.barcode.slice(-6),
        })),
        recentOrders: report.orders.slice(-100).reverse().map((order) => ({
          orderNumber: order.orderNumber,
          buyer: order.buyer,
          email: order.email,
          status: order.status,
          quantity: order.quantity,
          tickets: order.tickets,
          total: order.total,
          currency: order.currency,
          paymentMethod: order.paymentMethod,
          at: order.completedAt ?? order.createdAt,
        })),
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Unable to load the report." }, { status: 500 });
  }
}
