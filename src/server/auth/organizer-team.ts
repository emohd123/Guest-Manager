import type { User } from "@supabase/supabase-js";
import { matchEmail } from "@/server/email-match";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { isOrganizerAccess, isOrganizerTeamMember, ORGANIZER_PERMISSION, TEAM_MEMBER_PERMISSION } from "@/lib/dashboard-access";

type Admin = ReturnType<typeof createSupabaseAdminClient>;

/** Written to the activity log when an account pairs a door scanner, so its scanners can be closed with its access. */
export const DEVICE_PAIRED_ACTION = "device.paired_by_account";

export const TEAM_LIMIT = 25;

export class TeamError extends Error {}

export type TeamPerson = { id: string; name: string | null; email: string; main: boolean };

/** Everyone who runs this organizer's events: the main organizer first, then the people added. */
export async function listTeam(admin: Admin, companyId: string, customerCompanyId: string): Promise<TeamPerson[]> {
  const { data, error } = await admin
    .from("users")
    .select("id,name,email,dashboard_access,dashboard_permissions")
    .eq("company_id", companyId)
    .eq("customer_company_id", customerCompanyId)
    .eq("dashboard_access", "limited");
  if (error) throw new Error(error.message);
  return (data ?? [])
    .filter((row) => isOrganizerAccess(row.dashboard_access, row.dashboard_permissions))
    .map((row) => ({ id: row.id as string, name: row.name as string | null, email: row.email as string, main: !isOrganizerTeamMember(row.dashboard_access, row.dashboard_permissions) }))
    .sort((a, b) => Number(b.main) - Number(a.main) || a.email.localeCompare(b.email));
}

/** The signed-up account with exactly this email, or null. */
async function findAccount(admin: Admin, email: string): Promise<User | null> {
  const sameEmail = (user: User | null | undefined) => (user?.email?.toLowerCase() === email ? user : null);
  const { data: rows } = await matchEmail(admin.from("users").select("id"), "email", email).limit(2);
  for (const row of rows ?? []) {
    const { data } = await admin.auth.admin.getUserById(row.id as string);
    const found = sameEmail(data?.user);
    if (found) return found;
  }
  // Some sign-ups never got a profile row, so look through the sign-in accounts too.
  for (let page = 1; page <= 20; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(error.message);
    const found = data.users.find((user) => sameEmail(user));
    if (found) return found;
    if (data.users.length < 1000) break;
  }
  return null;
}

/**
 * An organizer adds someone to their own team by email. Only plain customer
 * accounts can be added: anyone who already has, or had, dashboard access or
 * their own organizer company is refused, so nobody can be taken over.
 */
export async function addTeamMemberByEmail(admin: Admin, input: { companyId: string; customerCompanyId: string; email: string }) {
  const email = input.email.trim().toLowerCase();
  const team = await listTeam(admin, input.companyId, input.customerCompanyId);
  if (team.some((person) => person.email.toLowerCase() === email)) throw new TeamError("This person is already in your team.");
  if (team.filter((person) => !person.main).length >= TEAM_LIMIT) throw new TeamError(`A team can have up to ${TEAM_LIMIT} people.`);

  const account = await findAccount(admin, email);
  if (!account) throw new TeamError("No iTicket account uses this email yet. Ask them to create an account in the app or on the website first, then add them here.");
  if (!account.email_confirmed_at) throw new TeamError("This person has not confirmed their email yet. Ask them to open the email from iTicket and confirm it, then add them here.");

  const unavailable = new TeamError("This account can't be added because it already has its own iTicket access. Please contact iTicket support.");
  const { data: ownCompany, error: ownError } = await matchEmail(admin.from("customer_companies").select("id"), "email", email).is("deleted_at", null).limit(1);
  if (ownError) throw new Error(ownError.message);
  if (ownCompany?.length) throw unavailable;

  const { data: profile, error: profileError } = await admin
    .from("users")
    .select("id,company_id,customer_company_id,role,dashboard_access")
    .eq("id", account.id)
    .maybeSingle();
  if (profileError) throw new Error(profileError.message);

  const access = {
    company_id: input.companyId,
    customer_company_id: input.customerCompanyId,
    role: "manager",
    dashboard_access: "limited",
    dashboard_permissions: [ORGANIZER_PERMISSION, TEAM_MEMBER_PERMISSION],
    updated_at: new Date().toISOString(),
  };
  if (!profile) {
    // insert, not upsert: a row created meanwhile must not be overwritten.
    const { error } = await admin.from("users").insert({
      id: account.id,
      email: account.email,
      name: account.user_metadata?.full_name ?? account.user_metadata?.name ?? account.email,
      ...access,
    });
    if (error) throw unavailable;
    return account.id;
  }
  if (profile.company_id || profile.customer_company_id || profile.role === "owner" || profile.role === "admin" || (profile.dashboard_access ?? "none") !== "none") throw unavailable;
  // The same conditions again inside the update, in case the account changed since it was read.
  const { data: updated, error } = await admin
    .from("users")
    .update(access)
    .eq("id", account.id)
    .is("company_id", null)
    .is("customer_company_id", null)
    .eq("dashboard_access", "none")
    .select("id");
  if (error) throw new Error(error.message);
  if (!updated?.length) throw unavailable;
  return account.id;
}

/** Closes the door scanners this account paired itself. A paired scanner has its own key, so it would otherwise keep working. */
async function closePairedScanners(admin: Admin, companyId: string, userId: string) {
  const { data, error } = await admin
    .from("audit_logs")
    .select("entity_id")
    .eq("actor_id", userId)
    .eq("action", DEVICE_PAIRED_ACTION)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const ids = Array.from(new Set((data ?? []).map((row) => row.entity_id).filter(Boolean))) as string[];
  if (!ids.length) return;
  const { error: archiveError } = await admin
    .from("devices")
    .update({ archived_at: new Date().toISOString() })
    .eq("company_id", companyId)
    .in("id", ids)
    .is("archived_at", null);
  if (archiveError) throw new Error(archiveError.message);
}

/**
 * Removes someone from an organizer's team. Never removes the main organizer.
 * Every page and app request reads this row again, so access ends at once.
 */
export async function removeTeamMember(admin: Admin, input: { companyId: string; customerCompanyId: string; userId: string }) {
  const { data: profile, error } = await admin
    .from("users")
    .select("id,email,dashboard_access,dashboard_permissions")
    .eq("id", input.userId)
    .eq("company_id", input.companyId)
    .eq("customer_company_id", input.customerCompanyId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!profile || !isOrganizerTeamMember(profile.dashboard_access, profile.dashboard_permissions)) throw new TeamError("This person is not in your team.");
  const { error: updateError } = await admin
    .from("users")
    .update({
      company_id: null,
      customer_company_id: await ownCompanyId(admin, profile.email as string),
      role: "staff",
      dashboard_access: "none",
      dashboard_permissions: [],
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.userId)
    .eq("customer_company_id", input.customerCompanyId);
  if (updateError) throw new Error(updateError.message);
  await closePairedScanners(admin, input.companyId, input.userId);
}

/**
 * The customer company that carries this email, if any. A removed account keeps
 * that link: with no link at all, the sign-in step would match the email and
 * switch access back on.
 */
export async function ownCompanyId(admin: Admin, email: string): Promise<string | null> {
  const { data, error } = await matchEmail(admin.from("customer_companies").select("id"), "email", email).is("deleted_at", null).limit(1);
  if (error) throw new Error(error.message);
  return (data?.[0]?.id as string | undefined) ?? null;
}
