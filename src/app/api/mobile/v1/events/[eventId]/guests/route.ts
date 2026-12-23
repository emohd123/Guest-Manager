export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/server/db";
import { events } from "@/server/db/schema";
import { authenticateMobileRequest, getIncrementalGuests } from "@/server/services/checkin";
import { ensureMobileV2Enabled, jsonError } from "../../../utils";

const querySchema = z.object({
  updatedSince: z.string().datetime().optional(),
  limit: z.coerce.number().int().min(1).max(2000).optional(),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ eventId: string }> }
) {
  try {
    ensureMobileV2Enabled();
    const { eventId } = await params;
    const query = querySchema.parse(
      Object.fromEntries(request.nextUrl.searchParams.entries())
    );

    const db = getDb();
    const auth = await authenticateMobileRequest(db, request, eventId);
    if (auth.kind === "device" && auth.claims.eventId !== eventId) {
      return jsonError("Device token cannot access another event", 403, "forbidden");
    }

    const companyId = auth.kind === "device" ? auth.claims.companyId : auth.companyId;

    const [event] = await db
      .select({ id: events.id })
      .from(events)
      .where(and(eq(events.id, eventId), eq(events.companyId, companyId)))
      .limit(1);
    if (!event) return jsonError("Event not found", 404, "not_found");

    const guests = await getIncrementalGuests(db, {
      eventId,
      companyId,
      updatedSince: query.updatedSince ? new Date(query.updatedSince) : undefined,
      limit: query.limit,
    });

    return NextResponse.json({
      guests,
      nextSyncAt: new Date().toISOString(),
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return jsonError("Invalid query params", 400, "validation_failed");
    }
    if (error instanceof Error && error.message === "CHECKIN_APP_V2_DISABLED") {
      return jsonError("Mobile v2 is disabled", 404, "feature_disabled");
    }
    return jsonError(error instanceof Error ? error.message : "Unable to fetch guests", 400, "guest_sync_failed");
  }
}

