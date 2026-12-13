import { NextRequest, NextResponse } from "next/server";
import { signReportToken } from "@/server/reports/event-report";
import { organizerOwnsEvent, verifyOrganizer } from "../../../../access";

export const dynamic = "force-dynamic";

/** Gives the app a 5-minute link that downloads the full Excel report in the phone's browser. */
export async function POST(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const profile = await verifyOrganizer(request);
  if (profile instanceof NextResponse) return profile;
  const { eventId } = await params;
  if (!(await organizerOwnsEvent(profile, eventId))) return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
  const url = new URL(`/api/mobile/v1/organizer/events/${eventId}/report/export`, request.nextUrl.origin);
  url.searchParams.set("t", signReportToken(eventId, profile.companyId));
  return NextResponse.json({ url: url.toString() }, { headers: { "Cache-Control": "no-store" } });
}
