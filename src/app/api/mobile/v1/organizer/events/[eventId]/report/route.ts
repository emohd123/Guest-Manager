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
    return NextResponse.json(
      { event: report.event, summary: report.summary, byTicketType: report.byTicketType, byPaymentMethod: report.byPaymentMethod, salesByDay: report.salesByDay },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Unable to load the report." }, { status: 500 });
  }
}
