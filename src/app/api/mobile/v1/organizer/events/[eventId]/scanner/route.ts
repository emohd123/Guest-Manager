import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { pairOrganizerDeviceSupabase } from "@/server/services/checkin/pairing-service-supabase";
import { EVENT_FINISHED_MESSAGE } from "@/server/services/checkin/scanner-access";
import { organizerOwnsEvent, verifyOrganizer } from "../../../access";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  device: z
    .object({
      name: z.string().max(120).optional(),
      installationId: z.string().max(255).optional(),
      platform: z.string().max(20).optional(),
      model: z.string().max(100).optional(),
      osVersion: z.string().max(50).optional(),
      appVersion: z.string().max(40).optional(),
    })
    .optional(),
});

/**
 * The app's "Open door scanner" button: the signed-in organiser gets a scanner
 * for one of their own events, with no access code or PIN. The scanner token
 * only works for that event and ends with it, like a code-paired scanner.
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ eventId: string }> }) {
  const profile = await verifyOrganizer(request);
  if (profile instanceof NextResponse) return profile;
  const { eventId } = await params;
  if (!(await organizerOwnsEvent(profile, eventId))) return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  try {
    const result = await pairOrganizerDeviceSupabase({ eventId, device: parsed.data.device ?? {} });
    return NextResponse.json({ token: result.token, device: result.device }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof Error && error.message === EVENT_FINISHED_MESSAGE) return NextResponse.json({ error: EVENT_FINISHED_MESSAGE }, { status: 409 });
    return NextResponse.json({ error: "Unable to open the scanner. Please try again." }, { status: 500 });
  }
}
