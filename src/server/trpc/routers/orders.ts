import { z } from "zod";
import { router, protectedProcedure } from "../index";
import { orders, orderItems, ticketTypes, guests, tickets, events } from "@/server/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { sendTicketEmail } from "@/server/actions/email";
import crypto from "crypto";
import {
  attentionCandidateSql,
  bankReference,
  issueTicketsForPaidOrder,
  paidNoTicketReason,
  resendOrderTickets,
  staffAppBaseUrl,
} from "@/server/payments/paid-order-repair";
import { getDb } from "@/server/db";

type OrderRow = {
  id: string;
  company_id: string;
  event_id: string;
  contact_id: string | null;
  order_number: string;
  status: "cart" | "pending" | "completed" | "cancelled" | "refunded" | null;
  email: string | null;
  name: string | null;
  subtotal: number | null;
  tax: number | null;
  service_fee: number | null;
  discount: number | null;
  total: number | null;
  currency: string | null;
  payment_method: string | null;
  stripe_payment_intent_id: string | null;
  stripe_charge_id: string | null;
  completed_at: string | null;
  metadata: unknown;
  created_at: string;
  updated_at: string;
};

function mapOrder(row: OrderRow) {
  return {
    id: row.id,
    companyId: row.company_id,
    eventId: row.event_id,
    contactId: row.contact_id,
    orderNumber: row.order_number,
    status: row.status,
    email: row.email,
    name: row.name,
    subtotal: row.subtotal,
    tax: row.tax,
    serviceFee: row.service_fee,
    discount: row.discount,
    total: row.total,
    currency: row.currency,
    paymentMethod: row.payment_method,
    stripePaymentIntentId: row.stripe_payment_intent_id,
    stripeChargeId: row.stripe_charge_id,
    completedAt: row.completed_at,
    metadata: row.metadata,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD-${timestamp}-${random}`;
}

export const ordersRouter = router({
  list: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid().optional(),
        status: z.enum(["cart", "pending", "completed", "cancelled", "refunded"]).optional(),
        search: z.string().optional(),
        /** Only orders the bank took money for but that have no tickets. */
        needsAttention: z.boolean().optional(),
        limit: z.number().min(1).max(200).default(50),
        offset: z.number().min(0).default(0),
      })
    )
    .query(async ({ ctx, input }) => {
      let query = ctx.supabase
        .from("orders")
        .select("*", { count: "exact" })
        .eq("company_id", ctx.companyId)
        .order("created_at", { ascending: false })
        .range(input.offset, input.offset + input.limit - 1);

      if (input.eventId) query = query.eq("event_id", input.eventId);
      if (input.status) query = query.eq("status", input.status);
      if (input.needsAttention) {
        query = query
          .not("status", "in", "(completed,refunded)")
          .or("metadata->mpgs->>status.eq.CAPTURED,metadata->benefit->>result.eq.CAPTURED,metadata->mpgs->>needsReview.not.is.null,metadata->benefit->>needsReview.not.is.null");
      }
      if (input.search) {
        query = query.or(
          `order_number.ilike.%${input.search}%,email.ilike.%${input.search}%,name.ilike.%${input.search}%`
        );
      }

      const { data, error, count } = await query;
      if (error) throw new Error(error.message);

      // Tickets the buyer passed on to someone else, so the list can show
      // who holds them now.
      const orderIds = ((data ?? []) as OrderRow[]).map((row) => row.id);
      const transfersByOrder = new Map<string, Array<{ toName: string | null; toEmail: string }>>();
      if (orderIds.length) {
        const { data: transfers } = await ctx.supabase
          .from("ticket_transfers")
          .select("order_id,to_name,to_email")
          .eq("company_id", ctx.companyId)
          .eq("status", "accepted")
          .in("order_id", orderIds);
        for (const transfer of (transfers ?? []) as Array<{ order_id: string; to_name: string | null; to_email: string }>) {
          const list = transfersByOrder.get(transfer.order_id) ?? [];
          list.push({ toName: transfer.to_name, toEmail: transfer.to_email });
          transfersByOrder.set(transfer.order_id, list);
        }
      }

      return {
        orders: ((data ?? []) as OrderRow[]).map((row) => ({
          ...mapOrder(row),
          transfers: transfersByOrder.get(row.id) ?? [],
          attentionReason: paidNoTicketReason(row),
          bankReference: bankReference(row.metadata),
        })),
        total: count ?? 0,
      };
    }),

  get: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .query(async ({ ctx, input }) => {
      const { data: order, error } = await ctx.supabase
        .from("orders")
        .select("*")
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .maybeSingle();

      if (error) throw new Error(error.message);
      if (!order) throw new Error("Order not found");

      const { data: itemsData, error: itemsError } = await ctx.supabase
        .from("order_items")
        .select("id,order_id,ticket_type_id,quantity,unit_price,total")
        .eq("order_id", input.id);
      if (itemsError) throw new Error(itemsError.message);

      const ticketTypeIds = [...new Set((itemsData ?? []).map((item) => item.ticket_type_id).filter(Boolean))];
      let ticketTypeMap = new Map<string, string>();
      if (ticketTypeIds.length > 0) {
        const { data: ticketTypesData, error: ticketTypesError } = await ctx.supabase
          .from("ticket_types")
          .select("id,name")
          .in("id", ticketTypeIds);
        if (ticketTypesError) throw new Error(ticketTypesError.message);
        ticketTypeMap = new Map((ticketTypesData ?? []).map((ticketType) => [ticketType.id, ticketType.name]));
      }

      const { data: ticketRows, error: ticketRowsError } = await ctx.supabase
        .from("tickets")
        .select("id,guest_id,attendee_name,attendee_email,barcode,status")
        .eq("order_id", input.id)
        .eq("company_id", ctx.companyId);
      if (ticketRowsError) throw new Error(ticketRowsError.message);

      return {
        ...mapOrder(order as OrderRow),
        attentionReason: paidNoTicketReason(order as OrderRow),
        bankReference: bankReference((order as OrderRow).metadata),
        tickets: (ticketRows ?? []).map((ticket) => ({
          id: ticket.id as string,
          guestId: (ticket.guest_id as string | null) ?? null,
          attendeeName: (ticket.attendee_name as string | null) ?? null,
          attendeeEmail: (ticket.attendee_email as string | null) ?? null,
          barcode: (ticket.barcode as string | null) ?? null,
          status: (ticket.status as string | null) ?? null,
        })),
        items: (itemsData ?? []).map((item) => ({
          id: item.id,
          orderId: item.order_id,
          ticketTypeId: item.ticket_type_id,
          quantity: item.quantity,
          unitPrice: item.unit_price,
          total: item.total,
          ticketTypeName: ticketTypeMap.get(item.ticket_type_id) ?? null,
        })),
      };
    }),

  create: protectedProcedure
    .input(
      z.object({
        eventId: z.string().uuid(),
        contactId: z.string().uuid().optional(),
        email: z.string().email().optional(),
        name: z.string().optional(),
        currency: z.string().length(3).default("BHD"),
        items: z.array(
          z.object({
            ticketTypeId: z.string().uuid(),
            quantity: z.number().int().positive(),
            unitPrice: z.number().int().min(0),
          })
        ),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const subtotal = input.items.reduce(
        (sum, item) => sum + item.unitPrice * item.quantity,
        0
      );

      const order = await ctx.db
        .insert(orders)
        .values({
          companyId: ctx.companyId,
          eventId: input.eventId,
          contactId: input.contactId,
          orderNumber: generateOrderNumber(),
          status: "completed",
          email: input.email,
          name: input.name,
          subtotal,
          total: subtotal,
          currency: input.currency,
          completedAt: new Date(),
        })
        .returning();

      if (input.items.length > 0) {
        await ctx.db.insert(orderItems).values(
          input.items.map((item) => ({
            orderId: order[0].id,
            ticketTypeId: item.ticketTypeId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            total: item.unitPrice * item.quantity,
          }))
        );

        // Increment quantitySold for each ticket type, create Guests & Tickets
        for (const item of input.items) {
          // Update ticket type quantity
          await ctx.db
            .update(ticketTypes)
            .set({
              quantitySold: sql`${ticketTypes.quantitySold} + ${item.quantity}`,
              updatedAt: new Date(),
            })
            .where(eq(ticketTypes.id, item.ticketTypeId));

          // Fetch event and ticket type info for the email dispatch
          const [eventRow] = await ctx.db
            .select()
            .from(events)
            .where(eq(events.id, input.eventId))
            .limit(1);

          const [ticketRow] = await ctx.db
            .select()
            .from(ticketTypes)
            .where(eq(ticketTypes.id, item.ticketTypeId))
            .limit(1);

          // Generate guests and tickets for the purchased quantity
          for (let i = 0; i < item.quantity; i++) {
            const [guest] = await ctx.db
              .insert(guests)
              .values({
                companyId: ctx.companyId,
                eventId: input.eventId,
                contactId: input.contactId,
                firstName: input.name ? input.name.split(" ")[0] : "Guest",
                lastName: input.name ? input.name.split(" ").slice(1).join(" ") : "",
                email: input.email,
                status: "confirmed",
                guestType: ticketRow?.name,
              })
              .returning();

            const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

            await ctx.db.insert(tickets).values({
              companyId: ctx.companyId,
              eventId: input.eventId,
              ticketTypeId: item.ticketTypeId,
              orderId: order[0].id,
              guestId: guest.id,
              contactId: input.contactId,
              barcode: barcode,
              attendeeName: input.name,
              attendeeEmail: input.email,
              status: "valid",
            });

            // Dispatch digital ticket email
            if (input.email && eventRow && ticketRow) {
              const emailResult = await sendTicketEmail({
                toEmail: input.email,
                eventName: eventRow.title,
                attendeeName: input.name || "Guest",
                ticketName: ticketRow.name,
                orderNumber: order[0].orderNumber,
                barcode: barcode,
                eventDate: eventRow.startsAt ? new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'Asia/Bahrain' }).format(eventRow.startsAt) : undefined,
              });

              if (!emailResult.success) {
                console.error("[orders.create] Ticket email dispatch failed:", {
                  code: emailResult.code,
                  recipient: input.email,
                  orderId: order[0].id,
                });
              }
            }
          }
        }
      }

      return order[0];
    }),

  updateStatus: protectedProcedure
    .input(
      z.object({
        id: z.string().uuid(),
        status: z.enum(["cart", "pending", "completed", "cancelled", "refunded"]),
      })
    )
    .mutation(async ({ ctx, input }) => {
      const payload: Record<string, unknown> = {
        status: input.status,
        updated_at: new Date().toISOString(),
      };
      if (input.status === "completed") {
        payload.completed_at = new Date().toISOString();
      }

      const { data, error } = await ctx.supabase
        .from("orders")
        .update(payload)
        .eq("id", input.id)
        .eq("company_id", ctx.companyId)
        .select("*")
        .single();

      if (error) throw new Error(error.message);

      // A cancelled or refunded order must not let anyone in: void its
      // tickets so the scanner rejects them.
      if (input.status === "cancelled" || input.status === "refunded") {
        const { error: voidError } = await ctx.supabase
          .from("tickets")
          .update({ status: "voided", updated_at: new Date().toISOString() })
          .eq("order_id", input.id)
          .eq("company_id", ctx.companyId)
          .eq("status", "valid");
        if (voidError) throw new Error(voidError.message);
      }

      return mapOrder(data as OrderRow);
    }),

  // Sales numbers for the dashboard home page: totals, today, last 7 days
  // and the latest orders. Money is in hundredths, like everywhere else.
  summary: protectedProcedure.query(async ({ ctx }) => {
    const { data, error } = await ctx.supabase
      .from("orders")
      .select("id,order_number,name,email,total,currency,status,event_id,completed_at,created_at")
      .eq("company_id", ctx.companyId)
      .eq("status", "completed")
      .order("created_at", { ascending: false })
      .limit(5000);
    if (error) throw new Error(error.message);
    const rows = data ?? [];

    const orderIds = rows.map((row) => row.id as string);
    const quantityByOrder = new Map<string, number>();
    for (let i = 0; i < orderIds.length; i += 500) {
      const chunk = orderIds.slice(i, i + 500);
      const { data: items, error: itemsError } = await ctx.supabase
        .from("order_items")
        .select("order_id,quantity")
        .in("order_id", chunk);
      if (itemsError) throw new Error(itemsError.message);
      for (const item of items ?? []) {
        quantityByOrder.set(item.order_id as string, (quantityByOrder.get(item.order_id as string) ?? 0) + (item.quantity ?? 0));
      }
    }

    // "Today" is Bahrain time (UTC+3).
    const BAHRAIN_OFFSET_MS = 3 * 60 * 60 * 1000;
    const nowBahrain = new Date(Date.now() + BAHRAIN_OFFSET_MS);
    const startOfToday = Date.UTC(nowBahrain.getUTCFullYear(), nowBahrain.getUTCMonth(), nowBahrain.getUTCDate()) - BAHRAIN_OFFSET_MS;
    const startOfWeek = startOfToday - 6 * 24 * 60 * 60 * 1000;

    const totals = { revenue: 0, tickets: 0, orders: 0 };
    const today = { revenue: 0, tickets: 0, orders: 0 };
    const week = { revenue: 0, tickets: 0, orders: 0 };
    for (const row of rows) {
      const when = new Date((row.completed_at as string | null) ?? (row.created_at as string)).getTime();
      const amount = (row.total as number | null) ?? 0;
      const qty = quantityByOrder.get(row.id as string) ?? 0;
      totals.revenue += amount; totals.tickets += qty; totals.orders += 1;
      if (when >= startOfWeek) { week.revenue += amount; week.tickets += qty; week.orders += 1; }
      if (when >= startOfToday) { today.revenue += amount; today.tickets += qty; today.orders += 1; }
    }

    const recent = rows.slice(0, 6);
    const eventIds = [...new Set(recent.map((row) => row.event_id as string))];
    const titles = new Map<string, string>();
    if (eventIds.length) {
      const { data: eventRows } = await ctx.supabase.from("events").select("id,title").in("id", eventIds);
      for (const event of eventRows ?? []) titles.set(event.id as string, event.title as string);
    }

    return {
      currency: (rows[0]?.currency as string | null) ?? "BHD",
      totals,
      today,
      week,
      recentOrders: recent.map((row) => ({
        id: row.id as string,
        orderNumber: row.order_number as string,
        name: (row.name as string | null) ?? null,
        email: (row.email as string | null) ?? null,
        total: (row.total as number | null) ?? 0,
        currency: (row.currency as string | null) ?? "BHD",
        tickets: quantityByOrder.get(row.id as string) ?? 0,
        eventId: row.event_id as string,
        eventTitle: titles.get(row.event_id as string) ?? null,
        createdAt: (row.completed_at as string | null) ?? (row.created_at as string),
      })),
    };
  }),

  // Per-event sales and capacity for the Reports page and its download.
  byEvent: protectedProcedure.query(async ({ ctx }) => {
    const { data: orderRows, error } = await ctx.supabase
      .from("orders")
      .select("id,event_id,total")
      .eq("company_id", ctx.companyId)
      .eq("status", "completed")
      .limit(10000);
    if (error) throw new Error(error.message);

    const result = new Map<string, { eventId: string; orders: number; revenue: number; ticketsSold: number; capacity: number }>();
    const ensure = (eventId: string) => {
      let entry = result.get(eventId);
      if (!entry) {
        entry = { eventId, orders: 0, revenue: 0, ticketsSold: 0, capacity: 0 };
        result.set(eventId, entry);
      }
      return entry;
    };
    const eventByOrder = new Map<string, string>();
    for (const row of orderRows ?? []) {
      const entry = ensure(row.event_id as string);
      entry.orders += 1;
      entry.revenue += (row.total as number | null) ?? 0;
      eventByOrder.set(row.id as string, row.event_id as string);
    }
    const orderIds = [...eventByOrder.keys()];
    for (let i = 0; i < orderIds.length; i += 500) {
      const { data: items, error: itemsError } = await ctx.supabase
        .from("order_items")
        .select("order_id,quantity")
        .in("order_id", orderIds.slice(i, i + 500));
      if (itemsError) throw new Error(itemsError.message);
      for (const item of items ?? []) {
        const eventId = eventByOrder.get(item.order_id as string);
        if (eventId) ensure(eventId).ticketsSold += item.quantity ?? 0;
      }
    }

    const { data: typeRows, error: typeError } = await ctx.supabase
      .from("ticket_types")
      .select("event_id,quantity_total")
      .eq("company_id", ctx.companyId);
    if (typeError) throw new Error(typeError.message);
    for (const row of typeRows ?? []) {
      ensure(row.event_id as string).capacity += (row.quantity_total as number | null) ?? 0;
    }

    return [...result.values()];
  }),

  stats: protectedProcedure
    .input(z.object({ eventId: z.string().uuid().optional() }))
    .query(async ({ ctx, input }) => {
      let ordersQuery = ctx.supabase
        .from("orders")
        .select("id,total", { count: "exact" })
        .eq("company_id", ctx.companyId)
        .eq("status", "completed");

      if (input.eventId) {
        ordersQuery = ordersQuery.eq("event_id", input.eventId);
      }

      const { data: ordersData, error: ordersError, count } = await ordersQuery;
      if (ordersError) throw new Error(ordersError.message);

      const orderIds = (ordersData ?? []).map((order) => order.id);
      let ticketsSold = 0;
      if (orderIds.length > 0) {
        const { data: itemsData, error: itemsError } = await ctx.supabase
          .from("order_items")
          .select("quantity")
          .in("order_id", orderIds);
        if (itemsError) throw new Error(itemsError.message);
        ticketsSold = (itemsData ?? []).reduce((sum, item) => sum + (item.quantity ?? 0), 0);
      }

      const revenue = (ordersData ?? []).reduce((sum, order) => sum + (order.total ?? 0), 0);

      return {
        totalOrders: count ?? 0,
        revenue,
        ticketsSold,
      };
    }),

  /** How many orders were paid at the bank but have no tickets yet. */
  attention: protectedProcedure
    .input(z.object({ eventId: z.string().uuid().optional() }).optional())
    .query(async ({ ctx, input }) => {
      const db = getDb();
      const conditions = [eq(orders.companyId, ctx.companyId), attentionCandidateSql];
      if (input?.eventId) conditions.push(eq(orders.eventId, input.eventId));
      const rows = await db
        .select({ id: orders.id, status: orders.status, metadata: orders.metadata, eventId: orders.eventId })
        .from(orders)
        .where(and(...conditions))
        .limit(200);
      const flagged = rows.filter((row) => paidNoTicketReason(row));
      return { count: flagged.length, eventIds: [...new Set(flagged.map((row) => row.eventId))] };
    }),

  /** Issues the tickets of an order the bank took money for, and emails them. */
  issueTickets: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => {
      const result = await issueTicketsForPaidOrder(input.id, ctx.companyId, staffAppBaseUrl());
      return { status: result.status, message: result.message, seatDropped: result.seatDropped };
    }),

  /** Emails the tickets of a completed order again. */
  resendTickets: protectedProcedure
    .input(z.object({ id: z.string().uuid() }))
    .mutation(async ({ ctx, input }) => resendOrderTickets(input.id, ctx.companyId, staffAppBaseUrl())),
});
