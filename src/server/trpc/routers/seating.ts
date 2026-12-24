import { z } from "zod";
import { protectedProcedure, publicProcedure, router } from "../index";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { TRPCError } from "@trpc/server";
import { layoutFromPicture, SeatingAiUnavailable } from "@/server/ai/seating-ai";

const sectionInput = z.object({
  name: z.string().min(1).max(120),
  price: z.number().int().min(0).nullable(),
  x: z.number().int().min(0).max(100),
  y: z.number().int().min(0).max(100),
  width: z.number().int().min(2).max(100),
  height: z.number().int().min(2).max(100),
  rotation: z.number().int().min(-180).max(180),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  seatSpacing: z.number().int().min(40).max(200),
  rowSpacing: z.number().int().min(40).max(200),
  rows: z
    .array(
      z.object({
        label: z.string().min(1).max(30),
        price: z.number().int().min(0).nullable(),
        color: z
          .string()
          .regex(/^#[0-9a-f]{6}$/i)
          .nullable(),
        seatCount: z.number().int().min(1).max(200),
        seatPrices: z.record(z.string(), z.number().int().min(0)).optional(),
        seatColors: z
          .record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/i))
          .optional(),
        seatDetails: z
          .array(
            z.object({
              label: z.string().min(1).max(30),
              x: z.number().int().min(0).max(100),
              y: z.number().int().min(0).max(100),
              price: z.number().int().min(0).nullable(),
              color: z
                .string()
                .regex(/^#[0-9a-f]{6}$/i)
                .nullable(),
              category: z.string().max(80).nullable(),
              status: z.enum(["available", "blocked"]),
              accessible: z.boolean().optional(),
            }),
          )
          .max(200)
          .optional(),
      }),
    )
    .max(100),
});

const mapLabelInput = z.object({
  id: z.string().max(80),
  text: z.string().min(1).max(80),
  x: z.number().min(0).max(100),
  y: z.number().min(0).max(100),
  width: z.number().min(1).max(100),
  height: z.number().min(1).max(100).optional(),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  kind: z.enum(["stage", "bar", "dj", "entrance", "wall", "area", "text"]).optional(),
  rotation: z.number().min(-360).max(360).optional(),
  floor: z.string().max(40).optional(),
});

async function nestedPlan(
  supabase: ReturnType<typeof createSupabaseAdminClient>,
  eventId: string,
) {
  const { data: plan, error } = await supabase
    .from("seating_plans")
    .select("*")
    .eq("event_id", eventId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!plan) return null;
  const { data: sections, error: sectionError } = await supabase
    .from("seat_sections")
    .select("*")
    .eq("plan_id", plan.id)
    .order("sort_order");
  if (sectionError) throw new Error(sectionError.message);
  const sectionIds = (sections ?? []).map((s) => s.id);
  const { data: rows } = sectionIds.length
    ? await supabase
        .from("seat_rows")
        .select("*")
        .in("section_id", sectionIds)
        .order("sort_order")
    : { data: [] };
  const rowIds = (rows ?? []).map((r) => r.id);
  const { data: seats } = rowIds.length
    ? await supabase
        .from("reserved_seats")
        .select("*,seat_holds(status,expires_at)")
        .in("row_id", rowIds)
        .order("label")
    : { data: [] };
  const now = Date.now();
  return {
    ...plan,
    sections: (sections ?? []).map((section) => ({
      ...section,
      rows: (rows ?? [])
        .filter((row) => row.section_id === section.id)
        .map((row) => ({
          ...row,
          seats: (seats ?? [])
            .filter((seat: any) => seat.row_id === row.id)
            .map((seat: any) => ({
              ...seat,
              sold_ticket_id: seat.sold_ticket_id ? "sold" : null,
              unavailable:
                seat.inventory_status === "blocked" ||
                Boolean(seat.sold_ticket_id) ||
                holdList(seat.seat_holds).some(
                  (hold: any) =>
                    hold.status === "pending" &&
                    new Date(hold.expires_at).getTime() > now,
                ),
            })),
        })),
    })),
  };
}

function seatKey(section: string, row: string, seat: string) {
  return `${section.trim().toLowerCase()}|${row.trim().toLowerCase()}|${seat.trim().toLowerCase()}`;
}

type LockedSeat = { id: string; key: string; name: string; sold: boolean; ticketId: string | null; holdId: string | null };

/** Sold seats and seats in an open checkout. Old, finished holds are cleared. */
async function lockedSeatsFor(admin: ReturnType<typeof createSupabaseAdminClient>, eventId: string): Promise<LockedSeat[]> {
  await admin.from("seat_holds").delete().eq("event_id", eventId).eq("status", "pending").lte("expires_at", new Date().toISOString());
  await admin.from("seat_holds").delete().eq("event_id", eventId).eq("status", "released");
  const { data: plan } = await admin.from("seating_plans").select("id").eq("event_id", eventId).maybeSingle();
  if (!plan) return [];
  const { data: sections } = await admin
    .from("seat_sections")
    .select("name,seat_rows(label,reserved_seats(id,label,sold_ticket_id,seat_holds(id,status,expires_at)))")
    .eq("plan_id", plan.id);
  const result: LockedSeat[] = [];
  for (const section of (sections ?? []) as any[])
    for (const row of section.seat_rows ?? [])
      for (const seat of row.reserved_seats ?? []) {
        const hold = holdList(seat.seat_holds).find(
          (item: any) => item.status === "purchased" || (item.status === "pending" && new Date(item.expires_at).getTime() > Date.now()),
        );
        if (!seat.sold_ticket_id && !hold) continue;
        result.push({
          id: seat.id,
          key: seatKey(section.name, row.label, seat.label),
          name: `${section.name} · row ${row.label} · seat ${seat.label}`,
          sold: Boolean(seat.sold_ticket_id),
          ticketId: seat.sold_ticket_id ?? null,
          holdId: hold?.id ?? null,
        });
      }
  return result;
}

/** Every seat of a plan with its section|row|seat key and whether it is sold, held or blocked. */
async function seatsWithKeys(admin: ReturnType<typeof createSupabaseAdminClient>, planId: string) {
  const { data: sections } = await admin
    .from("seat_sections")
    .select("name,seat_rows(label,reserved_seats(id,label,inventory_status,sold_ticket_id,seat_holds(status,expires_at)))")
    .eq("plan_id", planId);
  const result: Array<{ id: string; key: string; sold: boolean; held: boolean; blocked: boolean }> = [];
  for (const section of (sections ?? []) as any[])
    for (const row of section.seat_rows ?? [])
      for (const seat of row.reserved_seats ?? [])
        result.push({
          id: seat.id,
          key: seatKey(section.name, row.label, seat.label),
          sold: Boolean(seat.sold_ticket_id),
          held: holdList(seat.seat_holds).some(
            (hold: any) => hold.status === "purchased" || (hold.status === "pending" && new Date(hold.expires_at).getTime() > Date.now()),
          ),
          blocked: seat.inventory_status === "blocked",
        });
  return result;
}

/** A seat's holds; a single hold comes back as one record, not a list. */
function holdList(value: unknown): any[] {
  return Array.isArray(value) ? value : value ? [value] : [];
}

/** A floor plan saved under a venue name, to reuse for other events. */
type SavedVenue = {
  id: string;
  name: string;
  builder: Record<string, unknown>;
  seats: number;
  savedAt: string;
  /** Organizer accounts only see their own venues; null = iTicket staff. */
  owner: string | null;
};
const MAX_VENUES = 60;

async function readVenues(admin: ReturnType<typeof createSupabaseAdminClient>, companyId: string) {
  const { data, error } = await admin.from("companies").select("settings").eq("id", companyId).maybeSingle();
  if (error) throw new Error(error.message);
  const settings = (data?.settings ?? {}) as Record<string, unknown>;
  const venues = Array.isArray(settings.savedVenueLayouts) ? (settings.savedVenueLayouts as SavedVenue[]) : [];
  return { settings, venues };
}

async function writeVenues(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  companyId: string,
  settings: Record<string, unknown>,
  venues: SavedVenue[],
) {
  const { error } = await admin
    .from("companies")
    .update({ settings: { ...settings, savedVenueLayouts: venues } })
    .eq("id", companyId);
  if (error) throw new Error(error.message);
}

const venueOwner = (ctx: { dashboardAccess: string; customerCompanyId: string | null }) =>
  ctx.dashboardAccess === "full" ? null : ctx.customerCompanyId ?? "none";
const canSeeVenue = (ctx: { dashboardAccess: string; customerCompanyId: string | null }, venue: SavedVenue) =>
  ctx.dashboardAccess === "full" || venue.owner === venueOwner(ctx);

async function assertEvent(ctx: { supabase: any; companyId: string | null }, eventId: string) {
  const { data: event } = await ctx.supabase.from("events").select("id").eq("id", eventId).eq("company_id", ctx.companyId).maybeSingle();
  if (!event || !ctx.companyId) throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
  return ctx.companyId;
}

export const seatingRouter = router({
  /** Floor plans saved by venue name. */
  venues: protectedProcedure
    .input(z.object({ eventId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const companyId = await assertEvent(ctx, input.eventId);
      const { venues } = await readVenues(createSupabaseAdminClient(), companyId);
      return venues
        .filter((venue) => canSeeVenue(ctx, venue))
        .map(({ id, name, builder, seats, savedAt }) => ({ id, name, builder, seats, savedAt }));
    }),
  saveVenue: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid(),
        name: z.string().trim().min(1).max(80),
        builder: z.record(z.string(), z.unknown()),
        seats: z.number().int().min(0).max(100000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const companyId = await assertEvent(ctx, input.eventId);
      if (JSON.stringify(input.builder).length > 400_000) throw new TRPCError({ code: "BAD_REQUEST", message: "This design is too big to save." });
      const admin = createSupabaseAdminClient();
      const { settings, venues } = await readVenues(admin, companyId);
      const owner = venueOwner(ctx);
      // Same name (for the same owner) replaces the old copy.
      const kept = venues.filter((venue) => !(venue.owner === owner && venue.name.toLowerCase() === input.name.toLowerCase()));
      if (kept.filter((venue) => venue.owner === owner).length >= MAX_VENUES)
        throw new TRPCError({ code: "BAD_REQUEST", message: `You can keep up to ${MAX_VENUES} saved venues. Delete one first.` });
      const venue: SavedVenue = {
        id: crypto.randomUUID(),
        name: input.name,
        builder: input.builder,
        seats: input.seats,
        savedAt: new Date().toISOString(),
        owner,
      };
      await writeVenues(admin, companyId, settings, [venue, ...kept]);
      return { id: venue.id, replaced: kept.length < venues.length };
    }),
  deleteVenue: protectedProcedure
    .input(z.object({ eventId: z.string().uuid(), venueId: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const companyId = await assertEvent(ctx, input.eventId);
      const admin = createSupabaseAdminClient();
      const { settings, venues } = await readVenues(admin, companyId);
      const target = venues.find((venue) => venue.id === input.venueId);
      if (!target || !canSeeVenue(ctx, target)) throw new TRPCError({ code: "NOT_FOUND", message: "Venue not found" });
      await writeVenues(admin, companyId, settings, venues.filter((venue) => venue.id !== input.venueId));
      return { ok: true };
    }),
  publicPlan: publicProcedure
    .input(z.object({ eventId: z.string().uuid() }))
    .query(async ({ input }) =>
      nestedPlan(createSupabaseAdminClient(), input.eventId),
    ),
  get: protectedProcedure
    .input(z.object({ eventId: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const { data: event } = await ctx.supabase
        .from("events")
        .select("id")
        .eq("id", input.eventId)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      if (!event) throw new Error("Event not found");
      return nestedPlan(createSupabaseAdminClient(), input.eventId);
    }),
  /** Reads a floor-plan photo or sketch (and/or notes) and drafts a layout. */
  aiLayout: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid(),
        image: z
          .object({
            // Base64, already shrunk in the browser (about 1600px on the long side).
            data: z.string().min(100).max(6_000_000),
            mediaType: z.enum(["image/jpeg", "image/png", "image/webp", "image/gif"]),
          })
          .nullable(),
        notes: z.string().max(4000).default(""),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (!input.image && input.notes.trim().length < 10) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "Add a picture of the plan, or describe the room in a few words." });
      }
      const { data: event } = await ctx.supabase
        .from("events")
        .select("id")
        .eq("id", input.eventId)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      if (!event) throw new TRPCError({ code: "NOT_FOUND", message: "Event not found" });
      try {
        return await layoutFromPicture({ image: input.image ?? undefined, notes: input.notes });
      } catch (error) {
        if (error instanceof SeatingAiUnavailable) throw new TRPCError({ code: "PRECONDITION_FAILED", message: error.message });
        console.error("seating.aiLayout failed", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: error instanceof Error && !/api|key|anthropic|status/i.test(error.message) ? error.message : "The AI could not build a layout right now. Please try again.",
        });
      }
    }),
  save: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid(),
        floorPlanUrl: z.string().url().nullable(),
        enabled: z.boolean(),
        labels: z.array(mapLabelInput).max(100).default([]),
        sections: z.array(sectionInput).max(150),
        // Seating map maker: which sections are tables, and the form used to
        // make the map so the organizer can edit it again later.
        tables: z
          .record(
            z.string().max(120),
            z.object({
              number: z.number().int().min(1).max(999),
              shape: z.enum(["round", "square", "long", "tall", "booth"]),
              whole: z.boolean(),
              aspect: z.number().min(0.2).max(10),
              zone: z.string().max(120),
              high: z.boolean().optional(),
            }),
          )
          .optional(),
        builder: z.record(z.string(), z.unknown()).optional(),
        // Rows that go up like stairs (cm per row, start height in cm).
        rises: z
          .record(z.string().max(120), z.object({ rise: z.number().min(0).max(80), base: z.number().min(0).max(2000), heights: z.array(z.number().min(0).max(6000)).max(40).optional() }))
          .optional(),
        // Seat style per section in 3D (theatre seat, VIP armchair, ...).
        seatStyles: z.record(z.string().max(120), z.enum(["theatre", "vip", "chair", "simple"])).optional(),
        // Free layouts: keep positions exactly, split by floor, photo per floor.
        layout: z
          .object({
            fixed: z.literal(true),
            floors: z
              .array(
                z.object({
                  id: z.string().min(1).max(40),
                  name: z.string().min(1).max(60),
                  background: z.string().url().max(1000).nullable(),
                }),
              )
              .min(1)
              .max(10),
            sectionFloor: z.record(z.string().max(120), z.string().max(40)),
          })
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const { data: event } = await ctx.supabase
        .from("events")
        .select("id")
        .eq("id", input.eventId)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      if (!event) throw new Error("Event not found");
      const admin = createSupabaseAdminClient();
      // Seats that are already sold (or in someone's checkout right now) move
      // over to the new map by section, row and seat name. Only a sold seat
      // that is missing from the new map stops the save.
      const locked = await lockedSeatsFor(admin, input.eventId);
      const newKeys = new Set<string>();
      for (const section of input.sections)
        for (const row of section.rows) {
          const labels = row.seatDetails?.length
            ? row.seatDetails.map((seat) => seat.label)
            : Array.from({ length: row.seatCount }, (_, i) => String(i + 1));
          for (const label of labels) newKeys.add(seatKey(section.name, row.label, label));
        }
      const missingSold = locked.filter((seat) => seat.sold && !newKeys.has(seat.key));
      if (missingSold.length) {
        const names = missingSold.slice(0, 6).map((seat) => seat.name).join(", ");
        const more = missingSold.length > 6 ? ` and ${missingSold.length - 6} more` : "";
        throw new Error(
          `These seats are already sold, so the new map must still have them: ${names}${more}. Keep those tables or rows (same name, row and seat number), or cancel those orders first.`,
        );
      }
      // Tables and seats the organizer blocked stay blocked on the new map.
      const { data: previousPlan } = await admin.from("seating_plans").select("metadata").eq("event_id", input.eventId).maybeSingle();
      const keptBlocks: string[] = Array.isArray((previousPlan?.metadata as any)?.blockedKeys)
        ? ((previousPlan?.metadata as any).blockedKeys as string[]).filter((key) => newKeys.has(key))
        : [];
      const { data: plan, error } = await admin
        .from("seating_plans")
        .upsert(
          {
            event_id: input.eventId,
            floor_plan_url: input.floorPlanUrl,
            enabled: input.enabled,
            metadata: {
              labels: input.labels,
              ...(input.tables ? { tables: input.tables } : {}),
              ...(input.builder ? { builder: input.builder } : {}),
              ...(input.layout ?? {}),
              ...(input.rises && Object.keys(input.rises).length ? { sectionRise: input.rises } : {}),
              ...(input.seatStyles && Object.keys(input.seatStyles).length ? { seatStyle: input.seatStyles } : {}),
              ...(keptBlocks.length ? { blockedKeys: keptBlocks } : {}),
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "event_id" },
        )
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const { data: oldSections } = await admin.from("seat_sections").select("id").eq("plan_id", plan.id);
      const oldSectionIds = (oldSections ?? []).map((item) => item.id);
      for (let si = 0; si < input.sections.length; si++) {
        const section = input.sections[si];
        const { data: s, error: se } = await admin
          .from("seat_sections")
          .insert({
            plan_id: plan.id,
            name: section.name,
            price: section.price,
            x: section.x,
            y: section.y,
            width: section.width,
            height: section.height,
            rotation: section.rotation,
            color: section.color,
            seat_spacing: section.seatSpacing,
            row_spacing: section.rowSpacing,
            sort_order: si,
          })
          .select("id")
          .single();
        if (se) throw new Error(se.message);
        for (let ri = 0; ri < section.rows.length; ri++) {
          const row = section.rows[ri];
          const { data: r, error: re } = await admin
            .from("seat_rows")
            .insert({
              section_id: s.id,
              label: row.label,
              price: row.price,
              color: row.color,
              sort_order: ri,
            })
            .select("id")
            .single();
          if (re) throw new Error(re.message);
          const rowSpan = Math.min(90, (70 * section.rowSpacing) / 100);
          const seatSpan = Math.min(90, (80 * section.seatSpacing) / 100);
          const seatY =
            section.rows.length === 1
              ? 50
              : 50 - rowSpan / 2 + (ri / (section.rows.length - 1)) * rowSpan;
          const generatedSeats = Array.from(
            { length: row.seatCount },
            (_, i) => ({
              label: String(i + 1),
              price: row.seatPrices?.[String(i + 1)] ?? null,
              color: row.seatColors?.[String(i + 1)] ?? null,
              category: null,
              inventory_status: "available",
              x: Math.round(
                row.seatCount === 1
                  ? 50
                  : 50 - seatSpan / 2 + (i / (row.seatCount - 1)) * seatSpan,
              ),
              y: Math.round(seatY),
            }),
          );
          const seatsToSave = row.seatDetails?.length
            ? row.seatDetails.map((seat) => ({
                label: seat.label,
                price: seat.price,
                color: seat.color,
                category: seat.category,
                inventory_status: seat.status,
                accessible: seat.accessible ?? false,
                x: seat.x,
                y: seat.y,
              }))
            : generatedSeats;
          await admin
            .from("reserved_seats")
            .insert(seatsToSave.map((seat) => ({ row_id: r.id, ...seat })));
        }
      }
      if (locked.length) {
        const { data: fresh } = await admin
          .from("seat_sections")
          .select("id,name,seat_rows(label,reserved_seats(id,label))")
          .eq("plan_id", plan.id);
        const newIdByKey = new Map<string, string>();
        for (const section of (fresh ?? []) as any[]) {
          if (oldSectionIds.includes(section.id)) continue;
          for (const row of section.seat_rows ?? [])
            for (const seat of row.reserved_seats ?? []) newIdByKey.set(seatKey(section.name, row.label, seat.label), seat.id);
        }
        for (const seat of locked) {
          const target = newIdByKey.get(seat.key);
          if (!target) continue;
          if (seat.ticketId) {
            await admin.from("reserved_seats").update({ sold_ticket_id: null }).eq("id", seat.id);
            await admin.from("reserved_seats").update({ sold_ticket_id: seat.ticketId }).eq("id", target);
            await admin.from("tickets").update({ seat_id: target }).eq("seat_id", seat.id);
          }
          if (seat.holdId) await admin.from("seat_holds").update({ seat_id: target }).eq("id", seat.holdId);
        }
      }
      if (oldSectionIds.length) {
        // Old seats can still be named on cancelled tickets; unlink them first.
        const { data: oldRows } = await admin.from("seat_rows").select("reserved_seats(id)").in("section_id", oldSectionIds);
        const oldSeatIds = ((oldRows ?? []) as any[]).flatMap((row) => (row.reserved_seats ?? []).map((seat: any) => seat.id));
        for (let i = 0; i < oldSeatIds.length; i += 200)
          await admin.from("tickets").update({ seat_id: null }).in("seat_id", oldSeatIds.slice(i, i + 200));
        const { error: deleteError } = await admin.from("seat_sections").delete().in("id", oldSectionIds);
        if (deleteError) throw new Error(deleteError.message);
      }
      if (keptBlocks.length) {
        const seats = await seatsWithKeys(admin, plan.id);
        const ids = seats.filter((seat) => keptBlocks.includes(seat.key) && !seat.sold).map((seat) => seat.id);
        for (let i = 0; i < ids.length; i += 200)
          await admin.from("reserved_seats").update({ inventory_status: "blocked" }).in("id", ids.slice(i, i + 200));
      }
      return nestedPlan(admin, input.eventId);
    }),
  /**
   * The organizer blocks or frees tables and seats, so blocked ones can't be
   * bought. Gets the full list of seats that should be blocked. Sold seats and
   * seats in someone's checkout right now are left as they are.
   */
  setBlocked: protectedProcedure
    .input(z.object({ eventId: z.string().uuid(), blockedSeatIds: z.array(z.string().uuid()).max(10000) }))
    .mutation(async ({ ctx, input }) => {
      const { data: event } = await ctx.supabase
        .from("events")
        .select("id")
        .eq("id", input.eventId)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      if (!event) throw new Error("Event not found");
      const admin = createSupabaseAdminClient();
      const { data: plan } = await admin.from("seating_plans").select("id,metadata").eq("event_id", input.eventId).maybeSingle();
      if (!plan) throw new Error("This event has no seat map yet");
      const wanted = new Set(input.blockedSeatIds);
      const seats = await seatsWithKeys(admin, plan.id);
      const toBlock = seats.filter((seat) => wanted.has(seat.id) && !seat.blocked && !seat.sold && !seat.held).map((seat) => seat.id);
      const toFree = seats.filter((seat) => !wanted.has(seat.id) && seat.blocked).map((seat) => seat.id);
      for (let i = 0; i < toBlock.length; i += 200)
        await admin.from("reserved_seats").update({ inventory_status: "blocked" }).in("id", toBlock.slice(i, i + 200));
      for (let i = 0; i < toFree.length; i += 200)
        await admin.from("reserved_seats").update({ inventory_status: "available" }).in("id", toFree.slice(i, i + 200));
      const blockedNow = new Set([...toBlock, ...seats.filter((seat) => seat.blocked && wanted.has(seat.id)).map((seat) => seat.id)]);
      const { error } = await admin
        .from("seating_plans")
        .update({
          metadata: { ...((plan.metadata as any) ?? {}), blockedKeys: seats.filter((seat) => blockedNow.has(seat.id)).map((seat) => seat.key) },
          updated_at: new Date().toISOString(),
        })
        .eq("id", plan.id);
      if (error) throw new Error(error.message);
      return nestedPlan(admin, input.eventId);
    }),
  /** Show or hide the map for buyers without rebuilding it (works after sales). */
  setEnabled: protectedProcedure
    .input(z.object({ eventId: z.string().uuid(), enabled: z.boolean() }))
    .mutation(async ({ ctx, input }) => {
      const { data: event } = await ctx.supabase
        .from("events")
        .select("id")
        .eq("id", input.eventId)
        .eq("company_id", ctx.companyId)
        .maybeSingle();
      if (!event) throw new Error("Event not found");
      const admin = createSupabaseAdminClient();
      const { error } = await admin
        .from("seating_plans")
        .update({ enabled: input.enabled, updated_at: new Date().toISOString() })
        .eq("event_id", input.eventId);
      if (error) throw new Error(error.message);
      return nestedPlan(admin, input.eventId);
    }),
});
