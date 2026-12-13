import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { buildXlsx } from "@/server/xlsx";
import { eventReportSheets, loadEventReport, verifyReportToken } from "@/server/reports/event-report";

export const dynamic = "force-dynamic";

/** Downloads the full event report (Excel). Opened from a short-lived link made by export-link. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const { eventId } = await params;
  const companyId = verifyReportToken(eventId, request.nextUrl.searchParams.get("t") ?? "");
  if (!companyId) return NextResponse.json({ error: "This download link has expired. Tap Download again in the app." }, { status: 403 });
  try {
    const report = await loadEventReport(createSupabaseAdminClient(), companyId, eventId);
    const fileName = `${report.event.title.replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "").slice(0, 60) || "event"}-full-report.xlsx`;
    return new NextResponse(new Uint8Array(buildXlsx(eventReportSheets(report))), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="event-report.xlsx"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "Unable to build the report." }, { status: 500 });
  }
}
