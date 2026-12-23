export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { events } from "@/server/db/schema";
import { authenticateMobileRequest, getMobileBootstrap } from "@/server/services/checkin";
import { EVENT_FINISHED_MESSAGE, scannerAccessEnded, scannerAccessEndsAt } from "@/server/services/checkin/scanner-access";
import { ensureMobileV2Enabled, jsonError } from "../../../utils";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> }
) {
  try {
    ensureMobileV2Enabled();
    const { eventId } = await params;
    const db = getDb();
    const auth = await authenticateMobileRequest(db, request, eventId);

    if (auth.kind === "device" && auth.claims.eventId !== eventId) {
      return jsonError("Device token cannot access another event", 403, "forbidden");
    }

    const companyId =
      auth.kind === "device" ? auth.claims.companyId : auth.companyId;

    const [event] = await db
      .select({ id: events.id, startsAt: events.startsAt, endsAt: events.endsAt })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.companyId, companyId)))
      .limit(1);
    if (!event) return jsonError("Event not found", 404, "not_found");
    // Door scanners paired with the event code stop working once the event is over.
    if (auth.kind === "device" && scannerAccessEnded(event.startsAt, event.endsAt)) {
      return jsonError(EVENT_FINISHED_MESSAGE, 401, "event_finished");
    }

    const payload = await getMobileBootstrap(db, { eventId, companyId });
    return NextResponse.json({
      ...payload,
      scannerAccessEndsAt: scannerAccessEndsAt(event.startsAt, event.endsAt)?.toISOString() ?? null,
    });
  } catch (error) {
    if (error instanceof Error && error.message === "CHECKIN_APP_V2_DISABLED") {
      return jsonError("Mobile v2 is disabled", 404, "feature_disabled");
    }
    // A missing or expired scanner token is a sign-in problem: 401 tells the
    // app to log the scanner out.
    if (error instanceof Error && /bearer token|authentication token/i.test(error.message)) {
      return jsonError("This scanner is signed out. Enter the event access code and PIN again.", 401, "unauthorized");
    }
    return jsonError(error instanceof Error ? error.message : "Unable to fetch bootstrap data", 400, "bootstrap_failed");
  }
}
