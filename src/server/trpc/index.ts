import { initTRPC, TRPCError } from "@trpc/server";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { getDb } from "@/server/db";
import { ensureAppUserForAuthUser } from "@/server/auth/app-user";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recordAudit } from "@/server/audit";
import { assertEventAccess } from "@/server/auth/event-access";

type Db = ReturnType<typeof getDb>;

function createUnavailableDb(errorMessage: string): Db {
  return new Proxy(
    {},
    {
      get() {
        return () => {
          throw new Error(errorMessage);
        };
      },
    }
  ) as Db;
}

export type Context = {
  db: Db;
  supabase: SupabaseClient;
  userId: string | null;
  companyId: string | null;
  dashboardAccess: "none" | "limited" | "full";
  dashboardPermissions: string[];
  role: string | null;
  customerCompanyId: string | null;
};

export const createTRPCContext = async (): Promise<Context> => {
  let db: Db;
  try {
    db = getDb();
  } catch {
    db = createUnavailableDb("Direct database connection unavailable. This route still needs Supabase REST migration.");
  }
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    return { db, supabase, userId: null, companyId: null, dashboardAccess: "none", dashboardPermissions: [], role: null, customerCompanyId: null };
  }

  const dbUser = await ensureAppUserForAuthUser(supabase, user);

  return {
    db,
    supabase,
    userId: user.id,
    companyId: dbUser?.companyId ?? null,
    dashboardAccess: dbUser?.dashboardAccess ?? "none",
    dashboardPermissions: dbUser?.dashboardPermissions ?? [],
    role: dbUser?.role ?? null,
    customerCompanyId: dbUser?.customerCompanyId ?? null,
  };
};

/**
 * Reads a client account may call. "event" means the call must name one of
 * the client's events (checked below); "own" means the procedure scopes
 * itself to the signed-in account.
 */
const LIMITED_ACCOUNT_PROCEDURES: Record<string, "event" | "own"> = {
  "settings.getAccess": "own",
  "settings.getCompany": "own",
  "settings.getUser": "own",
  "events.list": "own",
  "events.stats": "own",
  "events.get": "event",
  "eventExperience.get": "event",
  "guests.list": "event",
  "guests.stats": "event",
  "ticketTypes.list": "event",
  "ticketTypes.stats": "event",
  "orders.list": "event",
  "orders.stats": "event",
  "scans.arrivals": "event",
  "reports.attendeeRoster": "event",
  "reports.checkInSummary": "event",
  "reports.eventSummary": "event",
  "reports.exportCheckinsCsv": "event",
  "reports.exportNoShowsCsv": "event",
  "reports.exportArrivalsCsv": "event",
  "reports.exportAttendeeRosterCsv": "event",
  "reports.exportOrdersCsv": "event",
  "reports.exportTicketsCsv": "event",
  "reports.exportFullReport": "event",
};

const t = initTRPC.context<Context>().create();

export const router = t.router;
export const publicProcedure = t.procedure;

export const protectedProcedure = t.procedure.use(async ({ ctx, next, path, input, type }) => {
  if (!ctx.userId || !ctx.companyId) {
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "You must be logged in to perform this action",
    });
  }

  // All dashboard mutations and reads run server-side after the caller has
  // been verified above. This keeps the service key off the client while
  // allowing the database to deny every direct browser-table request via RLS.
  const privilegedSupabase = createSupabaseAdminClient();

  // Client (customer company) accounts are read-only and may only call the
  // reads that power their own event pages. Anything not listed here, such as
  // company-wide contact or order lists, is refused even if called directly.
  if (ctx.dashboardAccess === "limited") {
    const rule = LIMITED_ACCOUNT_PROCEDURES[path];
    const candidate = input && typeof input === "object" ? (input as Record<string, unknown>) : {};
    const hasEventId = typeof candidate.eventId === "string" || (path === "events.get" && typeof candidate.id === "string");
    if (!rule || (rule === "event" && !hasEventId)) {
      void recordAudit({
        companyId: ctx.companyId,
        actorId: ctx.userId,
        action: "dashboard.access_denied",
        entityType: "trpc",
        entityId: "protected",
        metadata: { procedure: path, reason: rule ? "missing_event" : "not_allowed_for_client" },
      });
      throw new TRPCError({ code: "FORBIDDEN", message: "This client account can only view its own events" });
    }
  }

  if (ctx.dashboardAccess === "limited" && input && typeof input === "object") {
    const candidate = input as Record<string, unknown>;
    const eventId = typeof candidate.eventId === "string"
      ? candidate.eventId
      : typeof candidate.event_id === "string"
        ? candidate.event_id
        : path.startsWith("events.") && typeof candidate.id === "string"
          ? candidate.id
          : null;
    if (eventId) {
      try {
        await assertEventAccess({ ...ctx, supabase: privilegedSupabase, userId: ctx.userId, companyId: ctx.companyId }, eventId);
      } catch (error) {
        await recordAudit({
          companyId: ctx.companyId,
          actorId: ctx.userId,
          eventId,
          action: "dashboard.access_denied",
          entityType: "event",
          entityId: eventId,
          metadata: { procedure: path, reason: "event_ownership" },
        });
        throw error;
      }
    }
  }

  // Check the operation type rather than its name: bulk imports and custom
  // mutation names must obey the same read-only rule. Event scanning uses its
  // separately authorised check-in API.
  if (ctx.dashboardAccess === "limited" && type === "mutation") {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "This customer account has read-only access",
    });
  }

  const result = await next({
    ctx: {
      ...ctx,
      supabase: privilegedSupabase,
      userId: ctx.userId,
      companyId: ctx.companyId,
    },
  });
  if (ctx.dashboardAccess === "limited") {
    void recordAudit({
      companyId: ctx.companyId,
      actorId: ctx.userId,
      action: result.ok ? "dashboard.procedure" : "dashboard.procedure_failed",
      entityType: "trpc",
      entityId: "protected",
      metadata: { procedure: path, result: result.ok ? "ok" : "error" },
    });
  }

  return result;
});

export const dashboardProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!ctx.companyId || ctx.dashboardAccess === "none") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Dashboard access is not enabled for this account" });
  }
  return next({ ctx });
});

export const dashboardAdminProcedure = dashboardProcedure.use(async ({ ctx, next }) => {
  if (ctx.dashboardAccess !== "full" && ctx.role !== "owner" && ctx.role !== "admin") {
    throw new TRPCError({ code: "FORBIDDEN", message: "Only full-access administrators can manage accounts" });
  }
  return next({ ctx });
});
