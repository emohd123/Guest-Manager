export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { authenticateMobileScanRequest, processScanWorkflowSupabase } from "@/server/services/checkin";
import { EVENT_FINISHED_MESSAGE, scannerAccessEnded } from "@/server/services/checkin/scanner-access";
import { ensureMobileV2Enabled, jsonError } from "../../../utils";

const bodySchema = z.object({
  barcode: z.string().min(1).max(255),
  action: z.enum(["check_in", "checkout"]).optional(),
  method: z.enum(["scan", "search", "manual", "walkup"]).optional(),
  clientMutationId: z.string().max(120).optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> }
) {
  const requestId = crypto.randomUUID();
  try {
    ensureMobileV2Enabled();
    const { eventId } = await params;
    const body = bodySchema.parse(await request.json());
    const auth = await authenticateMobileScanRequest(request, eventId);
    const supabase = createSupabaseAdminClient();

    if (auth.kind === "device" && auth.claims.eventId !== eventId) {
      return jsonError("Device token cannot access another event", 403, "forbidden");
    }

    const companyId = auth.kind === "device" ? auth.claims.companyId : auth.companyId;
    const { data: event } = await supabase
      .from("events")
      .select("id, starts_at, ends_at")
      .eq("id", eventId)
      .eq("company_id", companyId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!event) return jsonError("Event not found", 404, "not_found");
    // Door scanners paired with the event code stop working once the event is over.
    if (auth.kind === "device" && scannerAccessEnded(event.starts_at, event.ends_at)) {
      return jsonError(EVENT_FINISHED_MESSAGE, 401, "event_finished");
    }

    let deviceName: string | null = null;
    let deviceId: string | null = null;
    if (auth.kind === "device") {
      deviceId = auth.claims.sub;
      const { data: device } = await supabase
        .from("devices")
        .select("name")
        .eq("id", auth.claims.sub)
        .maybeSingle();
      deviceName = device?.name ?? null;
    }

    const result = await processScanWorkflowSupabase({
      eventId,
      barcode: body.barcode,
      action: body.action,
      method: body.method,
      clientMutationId: body.clientMutationId,
      actor: {
        companyId,
        userId: auth.kind === "staff" ? auth.userId : null,
        deviceId,
        deviceName,
      },
    });

    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError("Invalid request body", 400, "validation_failed");
    }
    if (error instanceof Error && error.message === "CHECKIN_APP_V2_DISABLED") {
      return jsonError("Mobile v2 is disabled", 404, "feature_disabled");
    }
    // A missing/expired/revoked scanner token is an auth problem, not a server
    // failure: return 401 so the native scanner clears its session and asks
    // staff to pair again instead of reporting "check the connection".
    if (
      error instanceof Error &&
      (error.message === "Missing bearer token" || error.message === "Invalid authentication token")
    ) {
      return jsonError("Scanner session expired. Pair the scanner again.", 401, "unauthorized");
    }
    const message = error instanceof Error ? error.message : "Unable to process scan";
    console.error("Ticket scan API failed", { requestId, message, stack: error instanceof Error ? error.stack : undefined });
    return jsonError(`Unable to process scan. Reference: ${requestId}`, 500, "scan_failed");
  }
}

