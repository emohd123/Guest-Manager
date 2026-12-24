import { EVENT_TIME_ZONE } from "@/lib/timezones";
import { readSeatPriceRange } from "@/server/event-card-prices";
import { attendeeConferenceSettings } from "@/lib/conference-speaker";
import { z } from "zod";
import { router, protectedProcedure, publicProcedure } from "../index";
import { nanoid } from "nanoid";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { handleEventPublished } from "@/server/services/discover-push";
import { after } from "next/server";
import { applyEventOwnership, isFullDashboardAccess } from "@/server/auth/event-access";
import { recordAudit } from "@/server/audit";
import { bilingualEventDetailsSchema, readBilingualEventDetails, withBilingualEventDetails } from "@/lib/event-details";

type EventRow = {
  id: string;
  company_id: string;
  created_by: string | null;
  customer_company_id: string | null;
  venue_id: string | null;
  category_id: string | null;
  title: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  cover_image_url: string | null;
  event_type: "single" | "recurring" | "multi_day" | "session" | "conference";
  status: "draft" | "published" | "cancelled" | "completed";
  starts_at: string;
  ends_at: string | null;
  timezone: string | null;
  registration_enabled: boolean | null;
  registration_opens_at: string | null;
  registration_closes_at: string | null;
  max_capacity: number | null;
  settings: unknown;
  custom_fields: unknown;
  metadata: unknown;
  visitor_code: string | null;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
};

function assertEndAfterStart(startsAt?: string, endsAt?: string) {
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) throw new Error("The event must end after it starts.");
}

function mapEvent(row: EventRow, companySlug?: string | null) {
  return {
    id: row.id,
    companyId: row.company_id,
    createdBy: row.created_by,
    customerCompanyId: row.customer_company_id,
    venueId: row.venue_id,
    categoryId: row.category_id,
    title: row.title,
    slug: row.slug,
    description: row.description,
    shortDescription: row.short_description,
    coverImageUrl: row.cover_image_url,
    eventType: row.event_type,
    status: row.status,
    startsAt: row.starts_at,
    endsAt: row.ends_at,
    timezone: EVENT_TIME_ZONE,
    registrationEnabled: row.registration_enabled ?? false,
    registrationOpensAt: row.registration_opens_at,
    registrationClosesAt: row.registration_closes_at,
    maxCapacity: row.max_capacity,
    settings: row.settings,
    customFields: row.custom_fields,
    metadata: row.metadata,
    visitorCode: row.visitor_code,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    deletedAt: row.deleted_at,
    companySlug: companySlug ?? null,
  };
}

/**
 * What anyone may read about a published event. The rest of the row holds
 * attendee chats, push devices and the event's private codes.
 */
function mapPublicEvent(row: EventRow, companySlug?: string | null) {
  const settings = row.settings && typeof row.settings === "object" ? (row.settings as Record<string, any>) : {};
  const { eventApp, ...shown } = settings;
  return {
    ...mapEvent(row, companySlug),
    settings: eventApp && typeof eventApp === "object" ? { ...shown, eventApp: attendeeConferenceSettings(eventApp) } : shown,
    metadata: null,
    visitorCode: null,
    createdBy: null,
    customerCompanyId: null,
  };
}

function buildSlug(title: string) {
  return `${title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")}-${nanoid(6)}`;
}

export const eventsRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        search: z.string().optional(),
        status: z.enum(["draft", "published", "cancelled", "completed"]).optional(),
        limit: z.number().min(1).max(100).default(20),
        offset: z.number().min(0).default(0),
      }).optional()
    )
    .query(async ({ ctx, input }) => {
      let query = ctx.supabase
        .from("events")
        .select("*", { count: "exact" })
        .eq("company_id", ctx.companyId)
        .is("deleted_at", null)
        .order("starts_at", { ascending: false })
        .range(input?.offset ?? 0, (input?.offset ?? 0) + (input?.limit ?? 20) - 1);
      query = applyEventOwnership(query, ctx);

      if (input?.status) {
        query = query.eq("status", input.status);
      }

      if (input?.search) {
        query = query.ilike("title", `%${input.search}%`);
      }

      const { data, error, count } = await query;
      if (error) throw new Error(error.message);

      return {
        events: ((data ?? []) as EventRow[]).map((row) => mapEvent(row)),
        total: count ?? 0,
      };
    }),

  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      let eventQuery = ctx.supabase
        .from("events")
        .select("*")
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      eventQuery = applyEventOwnership(eventQuery, ctx);
      const { data: event, error } = await eventQuery;

      if (error) throw new Error(error.message);
      if (!event) {
        throw new Error("Event not found");
      }

      const { data: company, error: companyError } = await ctx.supabase
        .from("companies")
        .select("slug")
        .eq("id", event.company_id)
        .maybeSingle();

      if (companyError) throw new Error(companyError.message);

      const seatPrices = await readSeatPriceRange(createSupabaseAdminClient(), event.id, event.settings);
      return { ...mapEvent(event as EventRow, company?.slug ?? null), seatPrices };
    }),

  create: protectedProcedure
    .input(
      bilingualEventDetailsSchema.extend({
        eventType: z.enum(["single", "recurring", "multi_day", "session", "conference"]).default("single"),
        startsAt: z.string().datetime(),
        endsAt: z.string().datetime().optional(),
        venueId: z.string().uuid().optional(),
        categoryId: z.string().uuid().optional(),
        maxCapacity: z.number().int().positive().optional(),
        registrationEnabled: z.boolean().default(false),
        customerCompanyId: z.string().uuid().nullable().optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Organizers always create events for their own company.
      const scoped = !isFullDashboardAccess(ctx);
      if (scoped && !ctx.customerCompanyId) throw new Error("Your account is not linked to an organizer company");
      assertEndAfterStart(input.startsAt, input.endsAt);
      if (input.customerCompanyId && !scoped) {
        const { data: customer, error: customerError } = await ctx.supabase.from("customer_companies").select("id").eq("id", input.customerCompanyId).eq("owner_company_id", ctx.companyId).is("deleted_at", null).maybeSingle();
        if (customerError) throw new Error(customerError.message);
        if (!customer) throw new Error("Customer company not found");
      }
      const insertPayload = {
          company_id: ctx.companyId,
          created_by: ctx.userId,
          customer_company_id: scoped ? ctx.customerCompanyId : input.customerCompanyId ?? null,
          title: input.title,
          slug: buildSlug(input.title),
          description: input.description ?? null,
          short_description: input.shortDescription ?? null,
          event_type: input.eventType,
          starts_at: input.startsAt,
          ends_at: input.endsAt ?? null,
          timezone: EVENT_TIME_ZONE,
          venue_id: input.venueId ?? null,
          category_id: input.categoryId ?? null,
          max_capacity: input.maxCapacity ?? null,
          registration_enabled: input.registrationEnabled,
          settings: withBilingualEventDetails(input),
      };
      let { data, error } = await ctx.supabase
        .from("events")
        .insert(insertPayload)
        .select("*")
        .single();

      // Retry against older schemas by removing columns that PostgREST reports as missing.
      // This keeps event creation working while the production schema cache catches up.
      const legacyPayload = { ...insertPayload };
      for (let attempt = 0; error?.message.includes("schema cache") && attempt < 8; attempt += 1) {
        const missingColumn = error.message.match(/Could not find the '([^']+)' column/i)?.[1];
        if (missingColumn === "settings") throw new Error("The database must support bilingual event details before an event can be created.");
        if (!missingColumn || !(missingColumn in legacyPayload)) break;
        delete legacyPayload[missingColumn as keyof typeof legacyPayload];
        ({ data, error } = await ctx.supabase
          .from("events")
          .insert(legacyPayload)
          .select("*")
          .single());
      }

      if (error) throw new Error(error.message);
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "event.created", entityType: "event", entityId: data.id, eventId: data.id, metadata: { title: input.title } });
      return mapEvent(data as EventRow);
    }),

  update: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        title: z.string().min(1).max(255).optional(),
        description: z.string().optional(),
        shortDescription: z.string().optional(),
        eventType: z.enum(["single", "recurring", "multi_day", "session", "conference"]).optional(),
        status: z.enum(["draft", "published", "cancelled", "completed"]).optional(),
        startsAt: z.string().datetime().optional(),
        endsAt: z.string().datetime().optional(),
        venueId: z.string().uuid().optional(),
        categoryId: z.string().uuid().optional(),
        maxCapacity: z.number().int().positive().nullable().optional(),
        registrationEnabled: z.boolean().optional(),
        customerCompanyId: z.string().uuid().nullable().optional(),
        coverImageUrl: z.string().url().optional(),
        visitorCode: z.string().trim().regex(/^[A-Za-z0-9-]{4,10}$/).optional(),
        settings: z.any().optional(),
        bilingualDetails: bilingualEventDetailsSchema.optional(),
      })
    )
    .mutation(async ({ ctx, input }) => {
      // Capture the previous status so publishing (draft -> published) can
      // trigger a one-time "new event" push to Discover app users.
      let previousStatus: string | null = null;
      if (input.status === "published") {
        let beforeQuery = ctx.supabase
          .from("events")
          .select("status")
          .eq("id", input.id)
          .eq("company_id", ctx.companyId)
          .maybeSingle();
        beforeQuery = applyEventOwnership(beforeQuery, ctx);
        const { data: before } = await beforeQuery;
        previousStatus = (before as { status?: string } | null)?.status ?? null;
      }

      assertEndAfterStart(input.startsAt, input.endsAt);
      const payload: Record<string, unknown> = {
        updated_at: new Date().toISOString(),
      };

      if (input.title !== undefined) payload.title = input.title;
      if (input.description !== undefined) payload.description = input.description;
      if (input.shortDescription !== undefined) payload.short_description = input.shortDescription;
      if (input.bilingualDetails) {
        let settingsQuery = ctx.supabase.from("events").select("settings").eq("id", input.id).eq("company_id", ctx.companyId).maybeSingle();
        settingsQuery = applyEventOwnership(settingsQuery, ctx);
        const { data: current, error: settingsError } = await settingsQuery;
        if (settingsError) throw new Error(settingsError.message);
        if (!current) throw new Error("Event not found");
        payload.title = input.bilingualDetails.title;
        payload.description = input.bilingualDetails.description;
        payload.short_description = input.bilingualDetails.shortDescription;
        payload.settings = withBilingualEventDetails(input.bilingualDetails, {
          ...(current.settings && typeof current.settings === "object" ? current.settings : {}),
          ...(input.settings && typeof input.settings === "object" ? input.settings : {}),
        });
      }
      if (input.eventType !== undefined) payload.event_type = input.eventType;
      if (input.status !== undefined) payload.status = input.status;
      if (input.startsAt !== undefined) payload.starts_at = input.startsAt;
      if (input.endsAt !== undefined) payload.ends_at = input.endsAt;
      if (input.startsAt !== undefined) payload.timezone = EVENT_TIME_ZONE;
      if (input.venueId !== undefined) payload.venue_id = input.venueId;
      if (input.categoryId !== undefined) payload.category_id = input.categoryId;
      if (input.maxCapacity !== undefined) payload.max_capacity = input.maxCapacity;
      if (input.registrationEnabled !== undefined) payload.registration_enabled = input.registrationEnabled;
      if (input.customerCompanyId !== undefined && !isFullDashboardAccess(ctx)) {
        if (input.customerCompanyId !== ctx.customerCompanyId) throw new Error("Only administrators can move an event to another organizer");
      } else if (input.customerCompanyId !== undefined) {
        if (input.customerCompanyId) {
          const { data: customer, error: customerError } = await ctx.supabase.from("customer_companies").select("id").eq("id", input.customerCompanyId).eq("owner_company_id", ctx.companyId).is("deleted_at", null).maybeSingle();
          if (customerError) throw new Error(customerError.message);
          if (!customer) throw new Error("Customer company not found");
        }
        payload.customer_company_id = input.customerCompanyId;
      }
      if (input.coverImageUrl !== undefined) payload.cover_image_url = input.coverImageUrl;
      if (input.visitorCode !== undefined) payload.visitor_code = input.visitorCode.toUpperCase();
      if (input.settings !== undefined && !input.bilingualDetails) payload.settings = input.settings;

      let updateQuery = ctx.supabase
        .from("events")
        .update(payload)
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .select("*")
        .single();
      updateQuery = applyEventOwnership(updateQuery, ctx);
      const { data, error } = await updateQuery;

      if (error) throw new Error(error.message);

      const updated = data as EventRow;
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "event.updated", entityType: "event", entityId: updated.id, eventId: updated.id, metadata: { fields: Object.keys(input).filter((key) => key !== "id") } });
      if (input.status === "published" && previousStatus !== "published") {
        // Fire-and-forget: never delay or fail the mutation over a push.
        after(() => handleEventPublished({
          id: updated.id,
          title: updated.title,
          categoryId: updated.category_id,
          description: updated.short_description ?? updated.description,
        }));
      }

      return mapEvent(updated);
    }),

  /** Let guests send their tickets to someone else (on unless turned off). */
  setTicketTransfers: protectedProcedure
    .input(z.object({ id: z.string().uuid(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      let readQuery = ctx.supabase.from("events").select("settings").eq("id", input.id).eq("company_id", ctx.companyId).maybeSingle();
      readQuery = applyEventOwnership(readQuery, ctx);
      const { data: current, error: readError } = await readQuery;
      if (readError) throw new Error(readError.message);
      if (!current) throw new Error("Event not found");
      const settings = current.settings && typeof current.settings === "object" ? (current.settings as Record<string, unknown>) : {};
      let updateQuery = ctx.supabase
        .from("events")
        .update({ settings: { ...settings, ticketTransfers: { enabled: input.enabled } }, updated_at: new Date().toISOString() })
        .eq("id", input.id)
        .eq("company_id", ctx.companyId);
      updateQuery = applyEventOwnership(updateQuery, ctx);
      const { error } = await updateQuery;
      if (error) throw new Error(error.message);
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "event.updated", entityType: "event", entityId: input.id, eventId: input.id, metadata: { fields: ["ticketTransfers"], enabled: input.enabled } });
      return { enabled: input.enabled };
    }),

  delete: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      let deleteQuery = ctx.supabase
        .from("events")
        .update({
          deleted_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.id)
        .eq("company_id", ctx.companyId);
      deleteQuery = applyEventOwnership(deleteQuery, ctx);
      const { error } = await deleteQuery;

      if (error) throw new Error(error.message);
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "event.deleted", entityType: "event", entityId: input.id, eventId: input.id });
      return { success: true };
    }),

  duplicate: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      let originalQuery = ctx.supabase
        .from("events")
        .select("*")
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      originalQuery = applyEventOwnership(originalQuery, ctx);
      const { data: original, error: originalError } = await originalQuery;

      if (originalError) throw new Error(originalError.message);
      if (!original) throw new Error("Event not found");

      const originalDetails = bilingualEventDetailsSchema.safeParse(readBilingualEventDetails({ title: original.title, description: original.description, shortDescription: original.short_description, settings: original.settings }));
      if (!originalDetails.success) throw new Error("Complete the event name, summary and description in English and Arabic in Event Settings before duplicating this event.");
      const duplicateTitle = `${originalDetails.data.title.slice(0, 248)} (Copy)`;
      const { data, error } = await ctx.supabase
        .from("events")
        .insert({
          company_id: ctx.companyId,
          created_by: ctx.userId,
          customer_company_id: original.customer_company_id ?? null,
          venue_id: original.venue_id,
          category_id: original.category_id,
          title: duplicateTitle,
          slug: buildSlug(`${duplicateTitle}-copy`),
          description: original.description,
          short_description: original.short_description,
          cover_image_url: original.cover_image_url,
          event_type: original.event_type,
          status: "draft",
          starts_at: original.starts_at,
          ends_at: original.ends_at,
          timezone: EVENT_TIME_ZONE,
          registration_enabled: original.registration_enabled,
          registration_opens_at: original.registration_opens_at,
          registration_closes_at: original.registration_closes_at,
          max_capacity: original.max_capacity,
          settings: withBilingualEventDetails({ ...originalDetails.data, title: duplicateTitle, titleAr: `${originalDetails.data.titleAr.slice(0, 248)} (نسخة)` }, original.settings),
          custom_fields: original.custom_fields,
          metadata: original.metadata,
        })
        .select("*")
        .single();

      if (error) throw new Error(error.message);
      const { data: originalTypes, error: typesError } = await ctx.supabase.from("ticket_types").select("*").eq("event_id", input.id).eq("company_id", ctx.companyId).order("created_at", { ascending: true });
      const copies = (originalTypes ?? []).map(({ id: _id, created_at: _created, updated_at: _updated, ...type }) => ({ ...type, event_id: data.id, quantity_sold: 0 }));
      const { error: copyError } = typesError || !copies.length ? { error: typesError } : await ctx.supabase.from("ticket_types").insert(copies);
      if (copyError) {
        console.error("[events] ticket types not copied:", copyError);
        throw new Error("The event was copied, but its ticket types were not. Please add them by hand.");
      }
      void recordAudit({ companyId: ctx.companyId, actorId: ctx.userId, action: "event.duplicated", entityType: "event", entityId: data.id, eventId: data.id, metadata: { sourceEventId: input.id } });
      return mapEvent(data as EventRow);
    }),

  archive: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      let archiveQuery = ctx.supabase
        .from("events")
        .update({
          status: "completed",
          updated_at: new Date().toISOString(),
        })
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .select("*")
        .single();
      archiveQuery = applyEventOwnership(archiveQuery, ctx);
      const { data, error } = await archiveQuery;

      if (error) throw new Error(error.message);
      return mapEvent(data as EventRow);
    }),

  getBySlug: publicProcedure
    .input(z.object({ companySlug: z.string(), eventSlug: z.string() }))
    .query(async ({ ctx, input }) => {
      const supabase = createSupabaseAdminClient();
      const { data: company, error: companyError } = await supabase
        .from("companies")
        .select("id,slug")
        .eq("slug", input.companySlug)
        .maybeSingle();

      if (companyError) throw new Error(companyError.message);
      if (!company) return null;

      let query = supabase
        .from("events")
        .select("*")
        .eq("company_id", company.id)
        .eq("slug", input.eventSlug)
        .is("deleted_at", null);

      if (ctx.companyId !== company.id) {
        query = query.eq("status", "published");
      }

      const { data, error } = await query.maybeSingle();
      if (error) throw new Error(error.message);
      if (!data) return null;

      const settings =
        data.settings && typeof data.settings === "object"
          ? (data.settings as Record<string, any>)
          : {};
      const publicPageEnabled = settings.publicPage?.enabled;

      if (
        ctx.companyId !== company.id &&
        (publicPageEnabled === false || data.event_type === "conference")
      ) {
        return null;
      }

      const seatPrices = await readSeatPriceRange(supabase, data.id, data.settings);
      return { ...mapPublicEvent(data as EventRow, company.slug), seatPrices };
    }),

  relatedByCompany: publicProcedure
    .input(z.object({ companySlug: z.string(), excludeEventId: z.string().uuid(), limit: z.number().min(1).max(8).default(3) }))
    .query(async ({ input }) => {
      const supabase = createSupabaseAdminClient();
      const { data: company, error: companyError } = await supabase
        .from("companies")
        .select("id,slug")
        .eq("slug", input.companySlug)
        .maybeSingle();
      if (companyError) throw new Error(companyError.message);
      if (!company) return [];

      const { data, error } = await supabase
        .from("events")
        .select("*")
        .eq("company_id", company.id)
        .eq("status", "published")
        .neq("event_type", "conference")
        .neq("id", input.excludeEventId)
        .is("deleted_at", null)
        .order("starts_at", { ascending: true })
        .limit(input.limit);
      if (error) throw new Error(error.message);
      return (data ?? []).map((row) => mapPublicEvent(row as EventRow, company.slug));
    }),

  relatedByCategory: publicProcedure
    .input(z.object({ categoryId: z.string().uuid(), excludeEventId: z.string().uuid(), limit: z.number().min(1).max(8).default(3) }))
    .query(async ({ input }) => {
      const supabase = createSupabaseAdminClient();
      const { data, error } = await supabase
        .from("events")
        .select("*")
        .eq("category_id", input.categoryId)
        .eq("status", "published")
        .neq("event_type", "conference")
        .neq("id", input.excludeEventId)
        .is("deleted_at", null)
        .order("starts_at", { ascending: true })
        .limit(input.limit);
      if (error) throw new Error(error.message);
      const companyIds = [...new Set((data ?? []).map((row) => row.company_id))];
      const { data: companies, error: companiesError } = companyIds.length
        ? await supabase.from("companies").select("id,slug").in("id", companyIds)
        : { data: [], error: null };
      if (companiesError) throw new Error(companiesError.message);
      const slugs = new Map((companies ?? []).map((company) => [company.id, company.slug]));
      return (data ?? []).map((row) => mapPublicEvent(row as EventRow, slugs.get(row.company_id) ?? null));
    }),

  stats: protectedProcedure.query(async ({ ctx }) => {
    if (!isFullDashboardAccess(ctx)) {
      let ownedEventsQuery = ctx.supabase
        .from("events")
        .select("id")
        .eq("company_id", ctx.companyId)
        .is("deleted_at", null);
      ownedEventsQuery = applyEventOwnership(ownedEventsQuery, ctx);
      const { data: ownedEvents, error: ownedEventsError } = await ownedEventsQuery;
      if (ownedEventsError) throw new Error(ownedEventsError.message);
      const eventIds = (ownedEvents ?? []).map((event) => event.id);
      if (!eventIds.length) return { total: 0, totalGuests: 0, totalCheckIns: 0, ticketsSold: 0, revenue: 0, currency: "BHD" };
      const [{ count: guestsCount, error: guestsError }, { count: checkInsCount, error: checkInsError }] = await Promise.all([
        ctx.supabase.from("guests").select("id", { count: "exact", head: true }).eq("company_id", ctx.companyId).in("event_id", eventIds),
        ctx.supabase.from("guests").select("id", { count: "exact", head: true }).eq("company_id", ctx.companyId).in("event_id", eventIds).eq("status", "checked_in"),
      ]);
      if (guestsError) throw new Error(guestsError.message);
      if (checkInsError) throw new Error(checkInsError.message);
      // Client accounts also see sales across all of their events.
      const { data: paidOrders, error: ordersError } = await ctx.supabase
        .from("orders").select("id,total,currency").eq("company_id", ctx.companyId).in("event_id", eventIds).eq("status", "completed").limit(10000);
      if (ordersError) throw new Error(ordersError.message);
      const orderIds = (paidOrders ?? []).map((order: { id: string }) => order.id);
      let ticketsSold = 0;
      for (let i = 0; i < orderIds.length; i += 200) {
        const { data: items, error: itemsError } = await ctx.supabase.from("order_items").select("quantity").in("order_id", orderIds.slice(i, i + 200)).limit(10000);
        if (itemsError) throw new Error(itemsError.message);
        ticketsSold += (items ?? []).reduce((sum: number, item: { quantity: number | null }) => sum + (item.quantity ?? 0), 0);
      }
      const revenue = (paidOrders ?? []).reduce((sum: number, order: { total: number | null }) => sum + (order.total ?? 0), 0);
      const currency = (paidOrders ?? []).find((order: { currency: string | null }) => order.currency)?.currency ?? "BHD";
      return { total: eventIds.length, totalGuests: guestsCount ?? 0, totalCheckIns: checkInsCount ?? 0, ticketsSold, revenue, currency };
    }
    const [{ count: eventsCount, error: eventsError }, { count: guestsCount, error: guestsError }, { count: checkInsCount, error: checkInsError }] = await Promise.all([
      ctx.supabase.from("events").select("id", { count: "exact", head: true }).eq("company_id", ctx.companyId).is("deleted_at", null),
      ctx.supabase.from("guests").select("id", { count: "exact", head: true }).eq("company_id", ctx.companyId),
      ctx.supabase.from("guests").select("id", { count: "exact", head: true }).eq("company_id", ctx.companyId).eq("status", "checked_in"),
    ]);

    if (eventsError) throw new Error(eventsError.message);
    if (guestsError) throw new Error(guestsError.message);
    if (checkInsError) throw new Error(checkInsError.message);

    return {
      total: eventsCount ?? 0,
      totalGuests: guestsCount ?? 0,
      totalCheckIns: checkInsCount ?? 0,
    };
  }),

  // Real number of events in each status, for the Reports page.
  statusCounts: protectedProcedure.query(async ({ ctx }) => {
    let query = ctx.supabase
      .from("events")
      .select("status,ends_at")
      .eq("company_id", ctx.companyId)
      .is("deleted_at", null);
    query = applyEventOwnership(query, ctx);
    const { data, error } = await query;
    if (error) throw new Error(error.message);
    const counts = { published: 0, draft: 0, completed: 0, cancelled: 0 };
    const now = Date.now();
    for (const row of data ?? []) {
      const status = row.status as string | null;
      const ended = row.ends_at ? new Date(row.ends_at as string).getTime() < now : false;
      if (status === "cancelled") counts.cancelled += 1;
      else if (status === "completed" || (status === "published" && ended)) counts.completed += 1;
      else if (status === "published") counts.published += 1;
      else counts.draft += 1;
    }
    return counts;
  }),
});
