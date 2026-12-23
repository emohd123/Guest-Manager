import { assertEventAccess } from "@/server/auth/event-access";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type StaffAccess = {
  userId: string;
  companyId: string;
  role: string | null;
  dashboardAccess: "limited" | "full";
  customerCompanyId: string | null;
};

/** The dashboard access of a signed-in account, or null when it has none. */
export async function loadStaffAccess(userId: string): Promise<StaffAccess | null> {
  const { data, error } = await createSupabaseAdminClient()
    .from("users")
    .select("id,company_id,role,dashboard_access,customer_company_id")
    .eq("id", userId)
    .maybeSingle();
  if (error || !data?.company_id) return null;
  // Same rule as the dashboard: older owner and admin rows have no access level saved.
  const access = data.dashboard_access ?? (data.role === "owner" || data.role === "admin" ? "full" : "none");
  if (access !== "limited" && access !== "full") return null;
  return {
    userId: data.id,
    companyId: data.company_id,
    role: data.role,
    dashboardAccess: access,
    customerCompanyId: data.customer_company_id,
  };
}

/** Full accounts: every event of the company. Client and organizer accounts: only their own events. */
export async function staffCanUseEvent(staff: StaffAccess, eventId: string) {
  try {
    await assertEventAccess({ ...staff, supabase: createSupabaseAdminClient() }, eventId);
    return true;
  } catch {
    return false;
  }
}
