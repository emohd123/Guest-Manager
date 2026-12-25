import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { router, protectedProcedure, dashboardAdminProcedure } from "../index";
import { matchEmail } from "@/server/email-match";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { isOrganizerAccess, isOrganizerTeamMember, ORGANIZER_PERMISSION, TEAM_MEMBER_PERMISSION } from "@/lib/dashboard-access";
import { addTeamMemberByEmail, listTeam, ownCompanyId, removeTeamMember, TeamError } from "@/server/auth/organizer-team";
import { TOO_MANY, withinLimit } from "@/server/rate-limit";
import { recordAudit } from "@/server/audit";

/** Only the main organizer manages a team, never someone who was added to it. */
function teamOf(ctx: { dashboardAccess: string; dashboardPermissions: string[]; companyId: string; customerCompanyId: string | null }) {
  if (!ctx.customerCompanyId || !isOrganizerAccess(ctx.dashboardAccess, ctx.dashboardPermissions) || isOrganizerTeamMember(ctx.dashboardAccess, ctx.dashboardPermissions)) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only the organizer can manage the team" });
  }
  return { companyId: ctx.companyId, customerCompanyId: ctx.customerCompanyId };
}

const asTeamError = (error: unknown) => (error instanceof TeamError ? new TRPCError({ code: "BAD_REQUEST", message: error.message }) : error);

export const settingsRouter = router({
  getCompany: protectedProcedure.query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase
      .from("companies")
      .select("*")
      .eq("id", ctx.companyId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error("Company not found");
    return data;
  }),

  updateCompany: dashboardAdminProcedure
    .input(
      z.object({
        name: z.string().min(1).max(255).optional(),
        slug: z.string().min(1).max(255).optional(),
        timezone: z.string().max(50).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (input.name !== undefined) payload.name = input.name;
      if (input.slug !== undefined) payload.slug = input.slug;
      if (input.timezone !== undefined) payload.timezone = input.timezone;

      const { data, error } = await ctx.supabase
        .from("companies")
        .update(payload)
        .eq("id", ctx.companyId)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    }),

  getUser: protectedProcedure.query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase
      .from("users")
      .select("*")
      .eq("id", ctx.userId)
      .maybeSingle();

    if (error) throw new Error(error.message);
    if (!data) throw new Error("User not found");
    // Older accounts can have an empty profile name even though Supabase Auth
    // has the user's name. Use the Auth metadata as a read-time fallback so
    // the settings field is populated immediately, without requiring a save.
    if (typeof data.name === "string" && data.name.trim()) return data;
    const { data: authData } = await ctx.supabase.auth.getUser();
    const metadata = authData.user?.user_metadata ?? {};
    const fallbackName = [metadata.full_name, metadata.name]
      .find((value): value is string => typeof value === "string" && Boolean(value.trim()))
      ?? authData.user?.email?.split("@")[0]
      ?? "";
    return { ...data, name: fallbackName };
  }),

  updateUser: protectedProcedure
    .input(
      z.object({
        name: z.string().min(1).max(255).optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (input.name !== undefined) payload.name = input.name;

      const { data, error } = await ctx.supabase
        .from("users")
        .update(payload)
        .eq("id", ctx.userId)
        .select()
        .single();

      if (error) throw new Error(error.message);
      return data;
    }),

  getTeamMembers: dashboardAdminProcedure.query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase
      .from("users")
      .select("*")
      .eq("company_id", ctx.companyId);

    if (error) throw new Error(error.message);
    return data ?? [];
  }),

  getAccess: protectedProcedure.query(({ ctx }) => ({
    dashboardAccess: ctx.dashboardAccess,
    dashboardPermissions: ctx.dashboardPermissions,
    // Clients are read-only; organizers can run their own events.
    readOnly: ctx.dashboardAccess === "limited" && !isOrganizerAccess(ctx.dashboardAccess, ctx.dashboardPermissions),
    scoped: ctx.dashboardAccess === "limited",
    organizer: isOrganizerAccess(ctx.dashboardAccess, ctx.dashboardPermissions),
    canManageTeam: isOrganizerAccess(ctx.dashboardAccess, ctx.dashboardPermissions) && !isOrganizerTeamMember(ctx.dashboardAccess, ctx.dashboardPermissions),
  })),

  /** The organizer's own team: people who see and do the same as they do. */
  getMyTeam: protectedProcedure.query(async ({ ctx }) => {
    const team = teamOf(ctx);
    return listTeam(createSupabaseAdminClient(), team.companyId, team.customerCompanyId);
  }),

  addTeamMember: protectedProcedure
    .input(z.object({ email: z.string().trim().email().max(255) }))
    .mutation(async ({ ctx, input }) => {
      const team = teamOf(ctx);
      if (!(await withinLimit("team-add", ctx.userId, 30, 3600))) throw new TRPCError({ code: "TOO_MANY_REQUESTS", message: TOO_MANY });
      const userId = await addTeamMemberByEmail(createSupabaseAdminClient(), { ...team, email: input.email }).catch((error) => { throw asTeamError(error); });
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "team.member_added", entityType: "user", entityId: userId, metadata: { customerCompanyId: team.customerCompanyId } });
      return { ok: true };
    }),

  removeTeamMember: protectedProcedure
    .input(z.object({ userId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const team = teamOf(ctx);
      await removeTeamMember(createSupabaseAdminClient(), { ...team, userId: input.userId }).catch((error) => { throw asTeamError(error); });
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "team.member_removed", entityType: "user", entityId: input.userId, metadata: { customerCompanyId: team.customerCompanyId } });
      return { ok: true };
    }),

  listAccounts: dashboardAdminProcedure.query(async ({ ctx }) => {
    const admin = createSupabaseAdminClient();
    const [{ data: authData, error: authError }, { data: profiles, error: profileError }, { data: hosts }] = await Promise.all([
      admin.auth.admin.listUsers({ page: 1, perPage: 1000 }),
      // Include both workspace members and unassigned customer accounts. New
      // buyer accounts intentionally have no company_id until an admin grants
      // access, so filtering only by the workspace hid them from this list.
      admin.from("users").select("id, company_id, email, name, role, dashboard_access, dashboard_permissions, customer_company_id, created_at").or(`company_id.eq.${ctx.companyId},company_id.is.null`),
      admin.from("guest_list_hosts").select("user_id"),
    ]);
    if (authError) throw new Error(authError.message);
    if (profileError) throw new Error(profileError.message);
    const profileById = new Map((profiles ?? []).map((profile) => [profile.id, profile]));
    const hostIds = new Set((hosts ?? []).map((host) => host.user_id as string));
    // Sign-ups that never got a profile row are buyers too: list them so an
    // admin can still find them and grant access (that creates the row).
    const otherWorkspace = new Set(
      ((await admin.from("users").select("id").not("company_id", "is", null).neq("company_id", ctx.companyId)).data ?? []).map((row) => row.id as string),
    );
    return (authData.users ?? []).filter((account) => profileById.has(account.id) || !otherWorkspace.has(account.id)).map((account) => {
      const profile = profileById.get(account.id);
      const storedAccess = profile?.dashboard_access ?? "none";
      const access = isOrganizerTeamMember(storedAccess, profile?.dashboard_permissions)
        ? "team"
        : isOrganizerAccess(storedAccess, profile?.dashboard_permissions) ? "organizer" : storedAccess;
      return {
        id: account.id,
        email: account.email ?? profile?.email ?? "",
        name: profile?.name ?? (account.user_metadata?.name as string | undefined) ?? null,
        role: profile?.role ?? "buyer",
        companyId: profile?.company_id ?? null,
        dashboardAccess: access,
        dashboardPermissions: Array.isArray(profile?.dashboard_permissions) ? profile.dashboard_permissions : [],
        customerCompanyId: (profile?.customer_company_id as string | null | undefined) ?? null,
        guestListHost: hostIds.has(account.id),
        createdAt: account.created_at,
      };
    });
  }),

  updateAccountAccess: dashboardAdminProcedure
    .input(z.object({
      userId: z.string().uuid(),
      dashboardAccess: z.enum(["none", "limited", "organizer", "team", "full"]),
      // For "team": the organizer whose events this person helps run.
      organizerCompanyId: z.string().uuid().optional(),
      dashboardPermissions: z.array(z.string().max(40)).max(30).default([]),
    }))
    .mutation(async ({ ctx, input: request }) => {
      // "organizer" is stored as a limited account with the organizer permission.
      const organizer = request.dashboardAccess === "organizer";
      const teamMember = request.dashboardAccess === "team";
      const input = {
        ...request,
        dashboardAccess: organizer || teamMember ? ("limited" as const) : request.dashboardAccess,
        dashboardPermissions: organizer
          ? [ORGANIZER_PERMISSION]
          : teamMember
            ? [ORGANIZER_PERMISSION, TEAM_MEMBER_PERMISSION]
            : request.dashboardPermissions.filter((permission) => permission !== ORGANIZER_PERMISSION && permission !== TEAM_MEMBER_PERMISSION),
      };
      if (teamMember && input.userId === ctx.userId) throw new Error("You cannot change your own account to an organizer's team");
      if (input.userId === ctx.userId && input.dashboardAccess === "none") {
        throw new Error("You cannot remove your own dashboard access");
      }
      const admin = createSupabaseAdminClient();
      const { data: authUser, error: authError } = await admin.auth.admin.getUserById(input.userId);
      if (authError || !authUser.user) throw new Error(authError?.message ?? "Account not found");
      const payload = {
        id: input.userId,
        company_id: input.dashboardAccess === "none" ? null : ctx.companyId,
        email: authUser.user.email ?? "",
        name: (authUser.user.user_metadata?.name as string | undefined) ?? authUser.user.email ?? "Customer",
        role: input.dashboardAccess === "full" ? "admin" : input.dashboardAccess === "limited" ? "manager" : "staff",
        dashboard_access: input.dashboardAccess,
        dashboard_permissions: input.dashboardAccess === "full" ? ["*"] : input.dashboardPermissions,
        updated_at: new Date().toISOString(),
      };
      // An organizer runs events under their own organizer company: reuse the
      // one already linked or matching their email, or create it.
      let customerCompanyId: string | null | undefined;
      const { data: existing, error: existingError } = await admin.from("users").select("company_id,customer_company_id,dashboard_access,dashboard_permissions").eq("id", input.userId).maybeSingle();
      if (existingError) throw new Error(existingError.message);
      const wasTeamMember = isOrganizerTeamMember(existing?.dashboard_access, existing?.dashboard_permissions);
      const leavesTeam = wasTeamMember && !(teamMember && existing?.customer_company_id === input.organizerCompanyId);
      if (teamMember) {
        if (!input.organizerCompanyId) throw new Error("Choose which organizer this person works for");
        const { data: target } = await admin.from("customer_companies").select("id").eq("id", input.organizerCompanyId).eq("owner_company_id", ctx.companyId).is("deleted_at", null).maybeSingle();
        if (!target) throw new Error("Organizer not found");
        const ownId = wasTeamMember ? null : existing?.customer_company_id;
        if (ownId) {
          const { count, error: countError } = await admin.from("events").select("id", { count: "exact", head: true }).eq("customer_company_id", ownId).is("deleted_at", null);
          if (countError) throw new Error(countError.message);
          if (count) throw new Error("This account already runs its own events, so it can't join another organizer's team");
        }
        customerCompanyId = target.id;
      }
      // Leaving a team ends the link to that organizer before anything else is set.
      if (leavesTeam && existing?.company_id && existing.customer_company_id) {
        await removeTeamMember(admin, { companyId: existing.company_id, customerCompanyId: existing.customer_company_id, userId: input.userId });
      }
      if (organizer) {
        customerCompanyId = wasTeamMember ? await ownCompanyId(admin, payload.email) : existing?.customer_company_id ?? null;
        if (!customerCompanyId && payload.email) {
          const { data: match } = await matchEmail(admin.from("customer_companies").select("id").eq("owner_company_id", ctx.companyId), "email", payload.email).is("deleted_at", null).limit(1).maybeSingle();
          customerCompanyId = match?.id ?? null;
        }
        if (!customerCompanyId) {
          const { data: created, error: createError } = await admin.from("customer_companies").insert({
            owner_company_id: ctx.companyId,
            legal_name: payload.name || payload.email,
            display_name: payload.name || null,
            email: payload.email,
          }).select("id").single();
          if (createError) throw new Error(createError.message);
          customerCompanyId = created.id;
        }
      }
      const { error } = await admin.from("users").upsert(
        customerCompanyId ? { ...payload, customer_company_id: customerCompanyId } : payload,
        { onConflict: "id" },
      );
      if (error) throw new Error(error.message);
      // Switching an organizer off also switches off the people they added,
      // unless another main organizer still runs the same events.
      const wasMainOrganizer = !wasTeamMember && isOrganizerAccess(existing?.dashboard_access, existing?.dashboard_permissions);
      if (input.dashboardAccess === "none" && wasMainOrganizer && existing?.customer_company_id) {
        const team = await listTeam(admin, ctx.companyId, existing.customer_company_id);
        if (!team.some((person) => person.main)) {
          for (const person of team) await removeTeamMember(admin, { companyId: ctx.companyId, customerCompanyId: existing.customer_company_id, userId: person.id });
        }
      }
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "account.access_updated", entityType: "user", entityId: input.userId, metadata: { dashboardAccess: request.dashboardAccess, permissions: input.dashboardPermissions, ...(teamMember ? { customerCompanyId } : {}) } });
      return { ok: true };
    }),

  setGuestListHost: dashboardAdminProcedure
    .input(z.object({ userId: z.string().uuid(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const admin = createSupabaseAdminClient();
      const { error } = input.enabled
        ? await admin.from("guest_list_hosts").upsert({ user_id: input.userId, granted_by: ctx.userId }, { onConflict: "user_id" })
        : await admin.from("guest_list_hosts").delete().eq("user_id", input.userId);
      if (error) throw new Error(error.message);
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: input.enabled ? "guest_lists.host_granted" : "guest_lists.host_removed", entityType: "user", entityId: input.userId, metadata: {} });
      return { ok: true };
    }),

  listAuditLogs: dashboardAdminProcedure
    .input(z.object({ actorId: z.string().uuid().optional(), eventId: z.string().uuid().optional(), action: z.string().max(100).optional(), limit: z.number().min(1).max(100).default(50), offset: z.number().min(0).default(0) }).optional())
    .query(async ({ ctx, input }) => {
      const admin = createSupabaseAdminClient();
      let query = admin.from("audit_logs").select("id, company_id, actor_id, event_id, action, entity_type, entity_id, metadata, created_at", { count: "exact" }).eq("company_id", ctx.companyId).order("created_at", { ascending: false }).range(input?.offset ?? 0, (input?.offset ?? 0) + (input?.limit ?? 50) - 1);
      if (input?.actorId) query = query.eq("actor_id", input.actorId);
      if (input?.eventId) query = query.eq("event_id", input.eventId);
      if (input?.action) query = query.ilike("action", `%${input.action}%`);
      const { data, error, count } = await query;
      if (error) throw new Error(error.message);
      const logs = data ?? [];
      const actorIds = [...new Set(logs.map((log) => log.actor_id).filter(Boolean))];
      const eventIds = [...new Set(logs.map((log) => log.event_id).filter(Boolean))];
      const [{ data: actors }, { data: events }] = await Promise.all([
        actorIds.length ? admin.from("users").select("id,name,email").in("id", actorIds) : Promise.resolve({ data: [] }),
        eventIds.length ? admin.from("events").select("id,title").in("id", eventIds) : Promise.resolve({ data: [] }),
      ]);
      const actorById = new Map((actors ?? []).map((actor) => [actor.id, actor]));
      const eventById = new Map((events ?? []).map((event) => [event.id, event]));
      return {
        logs: logs.map((log) => ({
          ...log,
          actor_name: log.actor_id ? actorById.get(log.actor_id)?.name ?? actorById.get(log.actor_id)?.email ?? null : null,
          event_title: log.event_id ? eventById.get(log.event_id)?.title ?? null : null,
        })),
        total: count ?? 0,
      };
    }),
});

