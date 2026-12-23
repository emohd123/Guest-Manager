import { createClient } from "@/lib/supabase/server";

type ServerSupabase = Awaited<ReturnType<typeof createClient>>;

export { sanitizeRedirect } from "@/lib/safe-redirect";

/** Buyers who ask for a dashboard page go to their account instead. */
export async function resolvePostSignInTarget(supabase: ServerSupabase, redirectTo: string) {
  if (!redirectTo.startsWith("/dashboard")) return redirectTo;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const hasDashboardAccess = user ? await userHasDashboardAccess(supabase, user.id) : false;
  return hasDashboardAccess ? redirectTo : "/account";
}

async function userHasDashboardAccess(supabase: ServerSupabase, userId: string) {
  const result = await supabase
    .from("users")
    .select("id, company_id, role, dashboard_access")
    .eq("id", userId)
    .maybeSingle();
  let data = result.data;
  const { error } = result;
  if (error && /dashboard_access/i.test(error.message)) {
    const fallback = await supabase.from("users").select("id, company_id, role").eq("id", userId).maybeSingle();
    data = fallback.data as typeof data;
  }
  const access = data?.dashboard_access ?? (data?.company_id && ["owner", "admin"].includes(data?.role) ? "full" : "none");
  return Boolean(data?.company_id && access !== "none");
}
