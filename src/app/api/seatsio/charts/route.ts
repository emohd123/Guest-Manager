import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadStaffAccess, staffCanUseEvent } from "@/server/auth/staff-access";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const secret = process.env.SEATSIO_SECRET_KEY;
  if (!secret) return NextResponse.json({ error: "Seats.io is not configured" }, { status: 503 });
  const eventId = request.nextUrl.searchParams.get("eventId");
  if (!eventId) return NextResponse.json({ error: "eventId is required" }, { status: 400 });
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const staff = await loadStaffAccess(user.id);
  if (!staff) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (!(await staffCanUseEvent(staff, eventId))) return NextResponse.json({ error: "Event not found" }, { status: 404 });
  const response = await fetch("https://api-eu.seatsio.net/charts?limit=20", {
    headers: { Authorization: `Basic ${Buffer.from(`${secret}:`).toString("base64")}` },
    cache: "no-store",
  });
  if (!response.ok) return NextResponse.json({ error: "Unable to load Seats.io charts" }, { status: 502 });
  const payload = await response.json() as { items?: unknown[] } | unknown[];
  const charts = Array.isArray(payload) ? payload : Array.isArray(payload.items) ? payload.items : [];
  return NextResponse.json({ charts: charts.map((chart: any) => ({ key: chart.key, name: chart.name ?? chart.key })).filter((chart) => typeof chart.key === "string") });
}
