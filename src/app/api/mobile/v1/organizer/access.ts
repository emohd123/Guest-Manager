import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type OrganizerProfile = { userId: string; companyId: string; customerCompanyId: string };

/**
 * Verifies the app's Bearer token and returns the client (organiser) account.
 * The company is always read from the verified user, never from the request.
 */
export async function verifyOrganizer(request: NextRequest): Promise<OrganizerProfile | NextResponse> {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const admin = createSupabaseAdminClient();
  const { data: profile, error } = await admin.from("users").select("company_id,customer_company_id,dashboard_access").eq("id", user.id).maybeSingle();
  if (error) return NextResponse.json({ error: "Unable to verify organiser access." }, { status: 500 });
  if (!profile?.company_id || !profile.customer_company_id || profile.dashboard_access !== "limited") {
    return NextResponse.json({ error: "Organiser access required." }, { status: 403 });
  }
  return { userId: user.id, companyId: profile.company_id, customerCompanyId: profile.customer_company_id };
}

/** True when the event belongs to this client account. */
export async function organizerOwnsEvent(profile: OrganizerProfile, eventId: string) {
  if (!/^[0-9a-f-]{36}$/i.test(eventId)) return false;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("events").select("id").eq("id", eventId).eq("company_id", profile.companyId).eq("customer_company_id", profile.customerCompanyId).is("deleted_at", null).maybeSingle();
  return Boolean(data);
}
