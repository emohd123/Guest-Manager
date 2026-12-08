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
  const [company, events] = await Promise.all([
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
  ]);
  if (company.error || events.error)
    return NextResponse.json(
      { error: "Unable to load organiser dashboard." },
      { status: 500 },
    );
  return NextResponse.json(
    {
      company: company.data.name,
      eventCount: events.count ?? 0,
      events: (events.data ?? []).map((event) => {
        const settings = event.settings && typeof event.settings === "object" ? event.settings as Record<string, any> : {};
        const page = settings.publicPage ?? {};
        const localized = settings.localized ?? {};
        return { ...event, settings: { publicPage: { venueName: page.venueName, locationText: page.locationText }, localized: { title: { ar: localized.title?.ar }, description: { ar: localized.description?.ar } } } };
      }),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
