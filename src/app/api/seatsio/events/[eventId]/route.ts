import { NextResponse } from "next/server";
import { z } from "zod";
import { DEFAULT_SEATSIO_CHART_KEY, readSeatsIoChartKey, readSeatsIoEventKey, seatsIoEventKeyFor } from "@/lib/seatsio";
import { createClient } from "@/lib/supabase/server";
import { loadStaffAccess, staffCanUseEvent } from "@/server/auth/staff-access";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export const dynamic = "force-dynamic";

export async function POST(request: Request, { params }: { params: Promise<{ eventId: string }> }) {
  const secret = process.env.SEATSIO_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Seats.io is not configured" }, { status: 503 });
  const { eventId } = await params;
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!z.string().uuid().safeParse(eventId).success) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const staff = user ? await loadStaffAccess(user.id) : null;
  const canEdit = Boolean(staff && (await staffCanUseEvent(staff, eventId)));
  const { data: event } = await createSupabaseAdminClient().from("events").select("id,status,company_id,settings").eq("id", eventId).maybeSingle();
  if (!event || (canEdit ? event.company_id !== staff?.companyId : event.status !== "published")) {
    return NextResponse.json({ error: "Event not found" }, { status: 404 });
  }
  // Buyers only open the chart saved for this event; choosing another one is for its organizers.
  const savedChart = readSeatsIoChartKey(event.settings);
  if (!canEdit && !savedChart) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const body = canEdit
    ? await request.json().catch(() => ({})) as { chartKey?: unknown; eventKey?: unknown }
    : { chartKey: savedChart, eventKey: readSeatsIoEventKey(event.settings) };
  const chartKey = typeof body.chartKey === "string" && /^[A-Za-z0-9_-]{3,128}$/.test(body.chartKey)
    ? body.chartKey
    : DEFAULT_SEATSIO_CHART_KEY;
  const eventKey = typeof body.eventKey === "string" && /^[A-Za-z0-9_-]{3,128}$/.test(body.eventKey)
    ? body.eventKey
    : seatsIoEventKeyFor(eventId, chartKey);
  const response = await fetch("https://api-eu.seatsio.net/events", {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}` },
    body: JSON.stringify({ chartKey, eventKey }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    // Seats.io may return 400 (or 409) when this event key already exists.
    // That is safe and idempotent: the existing event can be reused.
    if (!detail.includes("EVENT_KEY_ALREADY_EXISTS") && !detail.includes("event key already exists")) {
      return NextResponse.json({ error: detail || "Unable to create Seats.io event" }, { status: 502 });
    }
  }
  return NextResponse.json({ ok: true, eventKey, chartKey });
}
