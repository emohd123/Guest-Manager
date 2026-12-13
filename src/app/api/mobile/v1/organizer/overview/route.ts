import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token)
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const auth = await createClient();
  const {
    data: { user },
    error: authError,
  } = await auth.auth.getUser(token);
  if (authError || !user)
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: profile, error } = await admin
    .from("users")
    .select("company_id,customer_company_id,dashboard_access,role")
    .eq("id", user.id)
    .maybeSingle();
  if (error)
    return NextResponse.json(
      { error: "Unable to verify organiser access." },
      { status: 500 },
    );
  if (
    !profile?.company_id ||
    !profile.customer_company_id ||
    profile.dashboard_access !== "limited"
  )
    return NextResponse.json(
      { error: "Organiser access required." },
      { status: 403 },
    );
  // Never accept a company ID from the caller. Resolve it from the verified user.
  const [company, events, client] = await Promise.all([
    admin
      .from("companies")
      .select("name")
      .eq("id", profile.company_id)
      .single(),
    admin
      .from("events")
      .select("id,title,description,short_description,status,starts_at,ends_at,timezone,cover_image_url,settings", {
        count: "exact",
      })
      .eq("company_id", profile.company_id)
      .eq("customer_company_id", profile.customer_company_id)
      .is("deleted_at", null)
      .order("starts_at", { ascending: false })
      .limit(50),
    admin.from("customer_companies").select("legal_name,display_name").eq("id", profile.customer_company_id).maybeSingle(),
  ]);
  if (company.error || events.error)
    return NextResponse.json(
      { error: "Unable to load organiser dashboard." },
      { status: 500 },
    );
  // Sales and check-in numbers for each event, so the app's list can show them.
  const eventIds = (events.data ?? []).map((event) => event.id as string);
  const stats = new Map<string, { revenue: number; ticketsSold: number; orders: number; checkedIn: number; guests: number; currency: string }>();
  for (const id of eventIds) stats.set(id, { revenue: 0, ticketsSold: 0, orders: 0, checkedIn: 0, guests: 0, currency: "BHD" });
  if (eventIds.length) {
    const [paid, guestRows] = await Promise.all([
      admin.from("orders").select("id,event_id,total,currency").eq("company_id", profile.company_id).in("event_id", eventIds).eq("status", "completed").limit(20000),
      admin.from("guests").select("event_id,status").eq("company_id", profile.company_id).in("event_id", eventIds).limit(50000),
    ]);
    const orderEvent = new Map<string, string>();
    for (const order of paid.data ?? []) {
      const entry = stats.get(order.event_id)!;
      entry.revenue += order.total ?? 0;
      entry.orders += 1;
      if (order.currency) entry.currency = order.currency;
      orderEvent.set(order.id, order.event_id);
    }
    const orderIds = [...orderEvent.keys()];
    for (let i = 0; i < orderIds.length; i += 200) {
      const { data: items } = await admin.from("order_items").select("order_id,quantity").in("order_id", orderIds.slice(i, i + 200)).limit(20000);
      for (const item of items ?? []) stats.get(orderEvent.get(item.order_id)!)!.ticketsSold += item.quantity ?? 0;
    }
    for (const guest of guestRows.data ?? []) {
      const entry = stats.get(guest.event_id)!;
      entry.guests += 1;
      if (guest.status === "checked_in") entry.checkedIn += 1;
    }
  }
  const all = [...stats.values()];
  const totals = {
    revenue: all.reduce((sum, row) => sum + row.revenue, 0),
    ticketsSold: all.reduce((sum, row) => sum + row.ticketsSold, 0),
    orders: all.reduce((sum, row) => sum + row.orders, 0),
    checkedIn: all.reduce((sum, row) => sum + row.checkedIn, 0),
    guests: all.reduce((sum, row) => sum + row.guests, 0),
    currency: all.find((row) => row.revenue > 0)?.currency ?? "BHD",
  };
  return NextResponse.json(
    {
      company: client.data?.display_name || client.data?.legal_name || company.data.name,
      totals,
      eventCount: events.count ?? 0,
      events: (events.data ?? []).map((event) => {
        const settings = event.settings && typeof event.settings === "object" ? event.settings as Record<string, any> : {};
        const page = settings.publicPage ?? {};
        const localized = settings.localized ?? {};
        return { ...event, stats: stats.get(event.id as string), settings: { publicPage: { venueName: page.venueName, locationText: page.locationText }, localized: { title: { ar: localized.title?.ar }, description: { ar: localized.description?.ar } } } };
      }),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
