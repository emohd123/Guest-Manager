export const dynamic = "force-dynamic";

import { ticketExpiry } from "@/lib/timezones";
import crypto from "crypto";
import { pgUuidArray } from "@/server/db/pg-uuid-array";
import { NextRequest, NextResponse } from "next/server";
import { clientIp, tooMany, withinLimit } from "@/server/rate-limit";
import { promoLimitMessage } from "@/lib/promo-limit";
import { eventRequiresSeats } from "@/server/seat-map-required";
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { getStripeClient } from "@/lib/stripe";
import { toStripeUnitAmount } from "@/lib/marketplace";
import { getDb } from "@/server/db";
import {
  companies,
  events,
  guests,
  orderItems,
  orders,
  ticketTypes,
  tickets,
  promotions,
} from "@/server/db/schema";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";
import { hashWalkInKey, readWalkInKey } from "@/server/payments/walk-in-key";
import { createTicketQrPayload, isTicketExpired } from "@/lib/ticket-qr";
import { createBenefitCheckout } from "@/server/payments/benefit-orders";
import { isBenefitConfigured } from "@/lib/benefit";
import { saveBuyerContact } from "@/server/services/buyer-contact";
import { assertEventCapacity, assertTicketsAvailable, TicketsUnavailableError } from "@/server/payments/ticket-availability";
import { createMpgsCheckout } from "@/server/payments/mpgs-orders";
import { isMpgsConfigured } from "@/lib/mpgs";
import { createClient as createSupabaseServerClient } from "@/lib/supabase/server";
import { bookSeatsIoObjects, readSeatsIoChartKey, readSeatsIoEventKey, readSeatsIoObjectInfos, readSeatsIoPricing, releaseSeatsIoObjects, seatsIoEventKeyFor } from "@/lib/seatsio";

function generateOrderNumber(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `ORD-${timestamp}-${random}`;
}

function normalizeQuantity(value: unknown) {
  return typeof value === "number" &&
    Number.isInteger(value) &&
    value > 0 &&
    value <= 50
    ? value
    : null;
}

class CheckoutValidationError extends Error {}

const WALK_IN_MAX_TICKETS = 10;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function isWalkInGuestRequest(body: unknown) {
  if (!body || typeof body !== "object") return false;
  const { walkIn, attendeeEmail } = body as { walkIn?: unknown; attendeeEmail?: unknown };
  if (walkIn !== true || typeof attendeeEmail !== "string") return false;
  const email = attendeeEmail.trim();
  return email.length <= 254 && EMAIL_PATTERN.test(email);
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createSupabaseServerClient();
    const authorization = request.headers.get("authorization");
    const bearerToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
    const { data: authData } = bearerToken
      ? await supabase.auth.getUser(bearerToken)
      : await supabase.auth.getUser();
    const buyer = authData.user;
    const body = await request.json();
    // Walk-in quick buy (the event's walk-in QR page): a guest may buy without
    // an account. Tickets go to the email they type, like any other order.
    const walkInGuest = !buyer && isWalkInGuestRequest(body);
    if (!buyer && !walkInGuest) {
      return NextResponse.json(
        { error: "Please sign in before purchasing tickets.", code: "AUTH_REQUIRED" },
        { status: 401 },
      );
    }
    // Every order can send emails and hold stock, so one person can't place them endlessly.
    if (!(await withinLimit("orders", buyer ? `user:${buyer.id}` : `ip:${clientIp(request)}`, buyer ? 30 : 60, 600))) return tooMany();
    if (walkInGuest && !(await withinLimit("orders-email", String(body.attendeeEmail).trim(), 10, 3600))) return tooMany();
    const {
      companySlug,
      eventSlug,
      eventId: requestedEventId,
      attendeeName,
      attendeeEmail,
      cartItems: requestedCartItems,
      selectedSeatIds,
      seatHoldToken,
      seatsIo,
      promoCode,
      paymentMethod,
    } = body as {
      companySlug?: string;
      eventSlug?: string;
      eventId?: string;
      attendeeName: string;
      attendeeEmail: string;
      cartItems?: Array<{
        ticketTypeId: string;
        name: string;
        price: number;
        currency: string;
        quantity: number;
      }>;
      selectedSeatIds?: string[];
      seatHoldToken?: string;
      seatsIo?: boolean;
      promoCode?: string;
      paymentMethod?: "card" | "benefit" | "mpgs";
    };

    const buyerName =
      typeof buyer?.user_metadata?.full_name === "string"
        ? buyer.user_metadata.full_name
        : typeof buyer?.user_metadata?.name === "string"
          ? buyer.user_metadata.name
          : "Guest";
    const resolvedAttendeeName = (typeof attendeeName === "string" && attendeeName.trim().slice(0, 120)) || buyerName;
    const resolvedAttendeeEmail = walkInGuest
      ? String(attendeeEmail).trim().toLowerCase()
      : attendeeEmail?.trim() || buyer?.email || "";
    if (!resolvedAttendeeEmail) {
      return NextResponse.json({ error: "Please enter your email to receive the tickets." }, { status: 400 });
    }
    // Walk-in quick buy: the browser sends a random key so the page can show
    // the ticket QR codes right after paying (only its hash is stored).
    const walkInKey = body?.walkIn === true ? readWalkInKey(body?.walkInKey) : null;
    const walkInKeyHash = walkInKey ? hashWalkInKey(walkInKey) : undefined;
    if (walkInGuest) {
      // Walk-in guests buy general tickets only (no seat map), a few at a time.
      if (selectedSeatIds?.length || seatHoldToken || seatsIo) {
        return NextResponse.json({ error: "Please choose seats on the full event page." }, { status: 400 });
      }
      const walkInCount = (requestedCartItems ?? []).reduce((sum, item) => sum + (Number(item?.quantity) || 0), 0);
      if (walkInCount > WALK_IN_MAX_TICKETS) {
        return NextResponse.json({ error: `Walk-in orders are limited to ${WALK_IN_MAX_TICKETS} tickets.` }, { status: 400 });
      }
    }

    // Seats.io selections are external object IDs and must use the event's
    // active ticket type. The browser price/ID is only a display hint; resolve
    // the real catalog row below after the event has been located.
    let cartItems = requestedCartItems ?? [];
    if (!cartItems.length && requestedEventId && selectedSeatIds?.length) {
      const fallbackTicketType = await getDb()
        .select()
        .from(ticketTypes)
        .where(and(eq(ticketTypes.eventId, requestedEventId), eq(ticketTypes.status, "active")))
        .limit(1);
      const type = fallbackTicketType[0];
      if (!type) return NextResponse.json({ error: "No active ticket type is configured for this event." }, { status: 400 });
      cartItems = [{ ticketTypeId: type.id, name: type.name, price: type.price ?? 0, currency: type.currency ?? "BHD", quantity: selectedSeatIds.length }];
    }

    if ((!companySlug || !eventSlug) && !requestedEventId) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    const db = getDb();
    const company = companySlug
      ? await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.slug, companySlug)).limit(1)
      : [];
    const event = requestedEventId
      ? await db.select().from(events).where(and(eq(events.id, requestedEventId), eq(events.status, "published"), isNull(events.deletedAt))).limit(1)
      : company[0]
        ? await db.select().from(events).where(and(eq(events.companyId, company[0].id), eq(events.slug, eventSlug!), eq(events.status, "published"), isNull(events.deletedAt))).limit(1)
        : [];

    // Private events and events with their page switched off are never sold here.
    if (!event[0] || event[0].eventType === "conference" || (event[0].settings as { publicPage?: { enabled?: boolean } } | null)?.publicPage?.enabled === false) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }
    if (isTicketExpired(ticketExpiry(event[0].startsAt, event[0].endsAt))) {
      return NextResponse.json({ error: "This event has ended, so tickets are no longer available.", code: "EVENT_ENDED" }, { status: 400 });
    }
    // Seat map events cost what the chosen seats cost. Without held seats the
    // order would fall back to the ticket type's own price, often 0.
    const seating = await eventRequiresSeats(db, event[0].id, event[0].settings);
    if (seating === "seats.io" && !selectedSeatIds?.length) {
      return NextResponse.json({ error: "Please choose your seats on the seat map first." }, { status: 400 });
    }
    if (seating === "own" && !seatHoldToken) {
      // Tickets without a seat (general admission) can still be sold at their own
      // price. A ticket type priced 0 is only the seat map's base, so it needs seats.
      const wanted = cartItems.map((item) => item.ticketTypeId).filter(Boolean);
      const types = wanted.length
        ? await db.select({ id: ticketTypes.id, price: ticketTypes.price }).from(ticketTypes).where(and(eq(ticketTypes.eventId, event[0].id), inArray(ticketTypes.id, wanted)))
        : [];
      const plainTickets = wanted.length > 0 && !selectedSeatIds?.length && wanted.every((id) => Number(types.find((type) => type.id === id)?.price ?? 0) > 0);
      if (!plainTickets) {
        return NextResponse.json({ error: "Please choose your seats on the seat map first." }, { status: 400 });
      }
    }
    if (seating !== "seats.io" && selectedSeatIds?.length && !seatHoldToken) {
      return NextResponse.json({ error: "Your seat hold expired. Please select your seats again." }, { status: 409 });
    }
    const resolvedCompany = company[0]
      ? company[0]
      : (await db.select({ id: companies.id, name: companies.name }).from(companies).where(eq(companies.id, event[0].companyId)).limit(1))[0];
    if (!resolvedCompany) return NextResponse.json({ error: "Company not found" }, { status: 404 });

    // A selected seat is authoritative evidence that this is a seating
    // checkout. Do not rely solely on the client-side `seatsIo` marker: older
    // links, browser restores, and third-party chart redirects can drop that
    // flag. Always resolve the ticket type from the same published event so a
    // seat can never be booked against a different event's ticket type.
    if (selectedSeatIds?.length) {
      const activeTicketTypes = await db
        .select()
        .from(ticketTypes)
        .where(and(eq(ticketTypes.eventId, event[0].id), eq(ticketTypes.status, "active")));
      const requestedTypeId = requestedCartItems?.[0]?.ticketTypeId;
      const type =
        activeTicketTypes.find((record) => record.id === requestedTypeId) ??
        activeTicketTypes.find((record) => Number(record.price ?? 0) === 0) ??
        activeTicketTypes[0];
      if (!type) {
        return NextResponse.json({ error: "No active ticket type is configured for this event." }, { status: 400 });
      }
      const fallbackPrice = Number(type.price ?? 0);
      const seatsIoChartKey = readSeatsIoChartKey(event[0].settings);
      const seatsIoEventKey = readSeatsIoEventKey(event[0].settings) ?? (seatsIoChartKey ? seatsIoEventKeyFor(event[0].id, seatsIoChartKey) : event[0].id);
      const categoryPrices = readSeatsIoPricing(event[0].settings);
      const seatPrices = new Map<number, number>();
      if (categoryPrices.length) {
        const objectInfos = await readSeatsIoObjectInfos(seatsIoEventKey, selectedSeatIds);
        selectedSeatIds.forEach((seatId) => {
          const info = objectInfos[seatId] ?? {};
          const nestedCategory = info.category && typeof info.category === "object"
            ? (info.category as Record<string, unknown>) : null;
          const category = info.categoryKey ?? info.categoryLabel ?? nestedCategory?.key ?? nestedCategory?.label;
          const configured = categoryPrices.find((entry) => String(entry.category) === String(category));
          const price = configured?.price ?? fallbackPrice;
          seatPrices.set(price, (seatPrices.get(price) ?? 0) + 1);
        });
      } else {
        seatPrices.set(fallbackPrice, selectedSeatIds.length);
      }
      cartItems = Array.from(seatPrices, ([price, quantity]) => ({
        ticketTypeId: type.id,
        name: type.name,
        price,
        currency: type.currency ?? "BHD",
        quantity,
      }));
    }

    const eventSettings =
      event[0].settings && typeof event[0].settings === "object"
        ? (event[0].settings as Record<string, any>)
        : {};
    if (cartItems.some((item) => normalizeQuantity(item.quantity) == null)) {
      return NextResponse.json(
        { error: "Please choose a valid ticket quantity." },
        { status: 400 },
      );
    }

    const aggregatedCart = Array.from(
      cartItems
        .reduce((itemsByTicketType, item) => {
          const quantity = normalizeQuantity(item.quantity) ?? 0;
          // Seats of one ticket type can have different prices: keep those apart.
          const key = selectedSeatIds?.length ? `${item.ticketTypeId}:${item.price}` : item.ticketTypeId;
          const existing = itemsByTicketType.get(key);
          itemsByTicketType.set(key, {
            ...item,
            quantity: (existing?.quantity ?? 0) + quantity,
          });
          return itemsByTicketType;
        }, new Map<string, (typeof cartItems)[number]>())
        .values(),
    );

    if (aggregatedCart.length === 0) {
      return NextResponse.json(
        { error: "Please choose a valid ticket quantity." },
        { status: 400 },
      );
    }

    const ticketTypeIds = aggregatedCart.map((item) => item.ticketTypeId);
    const validTicketTypes = await db
      .select()
      .from(ticketTypes)
      .where(and(eq(ticketTypes.eventId, event[0].id)));
    const validIds = new Set(
      validTicketTypes.map((ticketType) => ticketType.id),
    );

    for (const id of ticketTypeIds) {
      if (!validIds.has(id)) {
        return NextResponse.json(
          { error: "Invalid ticket type" },
          { status: 400 },
        );
      }
    }

    // Free ticket types are reservations and must remain claimable even when
    // the paid registration switch is disabled. Decide this from the server's
    // catalog prices rather than trusting the client subtotal.
    const catalogSubtotal = aggregatedCart.reduce((sum, item) => {
      const ticketType = validTicketTypes.find((record) => record.id === item.ticketTypeId);
      const unitPrice = selectedSeatIds?.length ? item.price : (ticketType?.price ?? 0);
      return sum + unitPrice * item.quantity;
    }, 0);
    if (!event[0].registrationEnabled && catalogSubtotal > 0) {
      return NextResponse.json(
        { error: "Registration is not open" },
        { status: 400 },
      );
    }

    const now = new Date();
    const isReservedSeating = Boolean(selectedSeatIds?.length);
    const normalizedCartItems = aggregatedCart
      .map((item) => {
        const ticketType = validTicketTypes.find(
          (record) => record.id === item.ticketTypeId,
        );
        if (!ticketType) return null;
        const minPerOrder = ticketType.minPerOrder ?? 1;
        const maxPerOrder = ticketType.maxPerOrder ?? 10;
        const quantitySold = ticketType.quantitySold ?? 0;
        const remaining =
          ticketType.quantityTotal == null
            ? Number.POSITIVE_INFINITY
            : ticketType.quantityTotal - quantitySold;
        const saleStartsAt = ticketType.saleStartsAt
          ? new Date(ticketType.saleStartsAt)
          : null;
        const saleEndsAt = ticketType.saleEndsAt
          ? new Date(ticketType.saleEndsAt)
          : null;

        if (ticketType.status !== "active") {
          throw new CheckoutValidationError(
            `${ticketType.name} is not available.`,
          );
        }
        if (saleStartsAt && saleStartsAt > now) {
          throw new CheckoutValidationError(
            `${ticketType.name} is not on sale yet.`,
          );
        }
        if (saleEndsAt && saleEndsAt < now) {
          throw new CheckoutValidationError(
            `${ticketType.name} sales have ended.`,
          );
        }
        if (!isReservedSeating && (item.quantity < minPerOrder || item.quantity > maxPerOrder)) {
          throw new CheckoutValidationError(
            `${ticketType.name} allows ${minPerOrder}-${maxPerOrder} tickets per order.`,
          );
        }
        if (!isReservedSeating && item.quantity > remaining) {
          throw new CheckoutValidationError(
            `${ticketType.name} is sold out or has limited availability.`,
          );
        }

        return {
          ...item,
          // Keep the Seats.io category label for the customer's ticket/PDF;
          // normal tickets continue to use the catalog ticket type name.
          name: isReservedSeating && seatsIo && item.name?.trim()
            ? item.name.trim()
            : ticketType.name ?? item.name,
          currency: ticketType.currency ?? item.currency,
          // The ticket (or seat) price alone decides whether an order is free or paid.
          price: selectedSeatIds?.length
            ? item.price
            : (ticketType.price ?? 0),
        };
      })
      .filter(Boolean) as Array<
      (typeof aggregatedCart)[number] & {
        price: number;
        currency: string;
        name: string;
      }
    >;

    const requestedQuantity = normalizedCartItems.reduce(
      (sum, item) => sum + item.quantity,
      0,
    );
    let selectedSeats: Array<{
      id: string;
      label: string;
      row_label: string;
      section_name: string;
      price: number;
    }> = [];
    if (seatHoldToken) {
      if (!seatHoldToken || selectedSeatIds?.length !== requestedQuantity) {
        return NextResponse.json(
          { error: "Choose one available seat for every ticket." },
          { status: 400 },
        );
      }
      const result = await db.execute(sql`
        SELECT rs.id,rs.label,sr.label row_label,ss.name section_name,COALESCE(rs.price,sr.price,ss.price)::int price
        FROM reserved_seats rs JOIN seat_rows sr ON sr.id=rs.row_id JOIN seat_sections ss ON ss.id=sr.section_id
        JOIN seating_plans sp ON sp.id=ss.plan_id JOIN seat_holds sh ON sh.seat_id=rs.id
        WHERE sp.event_id=${event[0].id} AND rs.id=ANY(${pgUuidArray(selectedSeatIds ?? [])}::uuid[]) AND rs.sold_ticket_id IS NULL AND rs.inventory_status='available'
          AND sh.hold_token=${seatHoldToken}::uuid AND sh.status='pending' AND sh.expires_at>now()
        ORDER BY ss.sort_order,sr.sort_order,rs.label`);
      selectedSeats = result as unknown as typeof selectedSeats;
      if (selectedSeats.length !== requestedQuantity)
        return NextResponse.json(
          {
            error:
              "Your seat hold expired or a seat is unavailable. Please select again.",
          },
          { status: 409 },
        );
      const ticketFallbackPrices = normalizedCartItems.flatMap((item) =>
        Array.from({ length: item.quantity }, () => item.price),
      );
      selectedSeats = selectedSeats.map((seat, index) => ({
        ...seat,
        price: seat.price ?? ticketFallbackPrices[index] ?? 0,
      }));
    }

    const grossSubtotal = selectedSeats.length
      ? selectedSeats.reduce((sum, seat) => sum + seat.price, 0)
      : normalizedCartItems.reduce(
          (sum, item) => sum + item.price * item.quantity,
          0,
        );
    let appliedPromo: typeof promotions.$inferSelect | null = null;
    if (promoCode?.trim()) {
      const promoRows = await db.select().from(promotions).where(and(eq(promotions.companyId, resolvedCompany.id), eq(promotions.eventId, event[0].id), sql`upper(${promotions.code}) = ${promoCode.trim().toUpperCase()}`, eq(promotions.isActive, true))).limit(1);
      const promo = promoRows[0];
      if (!promo || (promo.startsAt && promo.startsAt > now) || (promo.endsAt && promo.endsAt < now)) throw new CheckoutValidationError("This promo code is not active.");
      if (promo.maxUses != null && requestedQuantity > promo.maxUses - (promo.currentUses ?? 0)) throw new CheckoutValidationError(promoLimitMessage(promo.maxUses, promo.currentUses));
      appliedPromo = promo;
    }
    const discountPercentage = appliedPromo?.discountType === "percentage" ? Math.min(100, Math.max(0, Number(appliedPromo.value))) : 0;
    const discountFactor = 1 - discountPercentage / 100;
    const subtotal = grossSubtotal * discountFactor;
    const currencies = [
      ...new Set(
        normalizedCartItems.map((item) => item.currency.toUpperCase()),
      ),
    ];
    if (currencies.length > 1) {
      return NextResponse.json(
        { error: "Please checkout one currency at a time." },
        { status: 400 },
      );
    }

    if (subtotal > 0 && seatHoldToken) {
      // Paying on the bank's page can take longer than the 5-minute seat
      // hold, so keep this buyer's seats for 10 minutes while they pay.
      await db.execute(sql`update seat_holds
        set expires_at = greatest(expires_at, now() + interval '10 minutes')
        where hold_token = ${seatHoldToken}::uuid and status = 'pending' and expires_at > now()`);
    }

    if (subtotal > 0 && paymentMethod === "benefit") {
      if (!isBenefitConfigured()) {
        throw new CheckoutValidationError("BENEFIT payments are not available right now. Please pay by card.");
      }
      if (currencies[0] !== "BHD") {
        throw new CheckoutValidationError("BENEFIT only accepts payments in Bahraini Dinar (BHD).");
      }
      try {
        const { checkoutUrl } = await createBenefitCheckout({
          origin: request.nextUrl.origin,
          companyId: resolvedCompany.id,
          eventId: event[0].id,
          companySlug: companySlug ?? "",
          eventSlug: eventSlug ?? event[0].slug ?? "",
          eventTitle: event[0].title,
          attendeeName: resolvedAttendeeName,
          attendeeEmail: resolvedAttendeeEmail,
          cartItems: normalizedCartItems,
          seatHoldToken: seatHoldToken ?? null,
          subtotal,
          serviceFee: subtotal * 0.1,
          discount: grossSubtotal - subtotal,
          currency: currencies[0],
          promoCode: appliedPromo?.code ?? "",
          discountPercentage,
          walkInKeyHash,
        });
        return NextResponse.json({ checkoutUrl });
      } catch (benefitError) {
        if (benefitError instanceof TicketsUnavailableError) throw new CheckoutValidationError(benefitError.message);
        console.error("[orders] BENEFIT checkout failed:", benefitError);
        return NextResponse.json(
          { error: "BENEFIT payment could not be started. Please try again or pay by card.", code: "BENEFIT_INIT_FAILED" },
          { status: 502 },
        );
      }
    }

    if (subtotal > 0 && paymentMethod === "mpgs") {
      if (!isMpgsConfigured()) {
        throw new CheckoutValidationError("Visa / Mastercard payments are not available right now. Please choose BENEFIT debit card.");
      }
      if (currencies[0] !== "BHD") {
        throw new CheckoutValidationError("Card payments are only available in Bahraini Dinar (BHD).");
      }
      try {
        const { checkoutUrl } = await createMpgsCheckout({
          origin: request.nextUrl.origin,
          companyId: resolvedCompany.id,
          eventId: event[0].id,
          companySlug: companySlug ?? "",
          eventSlug: eventSlug ?? event[0].slug ?? "",
          eventTitle: event[0].title,
          attendeeName: resolvedAttendeeName,
          attendeeEmail: resolvedAttendeeEmail,
          cartItems: normalizedCartItems,
          seatHoldToken: seatHoldToken ?? null,
          subtotal,
          serviceFee: subtotal * 0.1,
          discount: grossSubtotal - subtotal,
          currency: currencies[0],
          promoCode: appliedPromo?.code ?? "",
          discountPercentage,
          walkInKeyHash,
        });
        return NextResponse.json({ checkoutUrl });
      } catch (mpgsError) {
        if (mpgsError instanceof TicketsUnavailableError) throw new CheckoutValidationError(mpgsError.message);
        console.error("[orders] Card (MPGS) checkout failed:", mpgsError);
        return NextResponse.json(
          { error: "Card payment could not be started. Please try again or pay with BENEFIT.", code: "MPGS_INIT_FAILED" },
          { status: 502 },
        );
      }
    }

    if (subtotal > 0) {
      if (!process.env.STRIPE_SECRET_KEY?.trim()) {
        throw new CheckoutValidationError("Card payments aren't available right now. Please choose BENEFIT debit card.");
      }
      const stripe = getStripeClient();
      const origin = request.nextUrl.origin;
      const serviceFee = subtotal * 0.1;
      const lineItems = selectedSeats.length
        ? selectedSeats.map((seat) => ({
            price_data: {
              currency: currencies[0].toLowerCase(),
              product_data: {
                // Tables from the seating map maker are named "Table 3" with
                // row "3", so skip the row there.
                name: seat.section_name === `Table ${seat.row_label}`
                  ? `${event[0].title} — ${seat.section_name}, Seat ${seat.label}`
                  : `${event[0].title} — ${seat.section_name}, Row ${seat.row_label}, Seat ${seat.label}`,
              },
              unit_amount: toStripeUnitAmount(seat.price * discountFactor, currencies[0]),
            },
            quantity: 1,
          }))
        : normalizedCartItems.map((item) => ({
            price_data: {
              currency: item.currency.toLowerCase(),
              product_data: {
                name: `${item.name} - ${event[0].title}`,
              },
              unit_amount: toStripeUnitAmount(item.price * discountFactor, item.currency),
            },
            quantity: item.quantity,
          }));

      const session = await stripe.checkout.sessions.create({
        payment_method_types: ["card"],
        line_items: [
          ...lineItems,
          {
            price_data: {
              currency: currencies[0].toLowerCase(),
              product_data: { name: "iTicket service fee (10%)" },
              unit_amount: toStripeUnitAmount(serviceFee, currencies[0]),
            },
            quantity: 1,
          },
        ],
        mode: "payment",
        customer_email: resolvedAttendeeEmail,
        metadata: {
          companyId: resolvedCompany.id,
          eventId: event[0].id,
          attendeeName: resolvedAttendeeName,
          attendeeEmail: resolvedAttendeeEmail,
          cartItems: JSON.stringify(normalizedCartItems),
          seatHoldToken: seatHoldToken ?? "",
          ticketSubtotal: String(subtotal),
          serviceFee: String(serviceFee),
          promoCode: appliedPromo?.code ?? "",
          discountPercentage: String(discountPercentage),
        },
        success_url: `${origin}/e/${companySlug}/${eventSlug}?success=1&session_id={CHECKOUT_SESSION_ID}`,
        cancel_url: `${origin}/e/${companySlug}/${eventSlug}?cancelled=1`,
      });

      return NextResponse.json({ checkoutUrl: session.url });
    }

    const orderNumber = generateOrderNumber();
    const origin = request.nextUrl.origin;
    const externalSeatIds = selectedSeatIds?.length && !seatHoldToken ? selectedSeatIds : [];
    const seatsIoEventKey = externalSeatIds.length
      // The public renderer falls back to the database event id when an
      // explicit Seats.io event key has not been saved yet. Keep checkout on
      // that exact same key so a newly connected chart can be booked too.
      ? (readSeatsIoEventKey(eventSettings) ?? event[0].id)
      : "";
    let seatsIoBooked = false;
    if (externalSeatIds.length) {
      if (!process.env.SEATSIO_SECRET_KEY) {
        return NextResponse.json({ error: "Reserved seating is not configured yet. Please try again later.", code: "SEATSIO_NOT_CONFIGURED" }, { status: 503 });
      }
      try {
        // Seats.io's booking endpoint is atomic and prevents two buyers from
        // claiming the same table/seat. The chart is rendered without a
        // client session so this server-side booking is authoritative.
        await bookSeatsIoObjects(seatsIoEventKey, externalSeatIds, orderNumber);
        seatsIoBooked = true;
      } catch (error) {
        console.error("[orders] Seats.io booking failed:", error);
        return NextResponse.json({ error: "One or more selected seats are no longer available. Please choose again.", code: "SEATS_UNAVAILABLE" }, { status: 409 });
      }
    }
    const ticketTasks: Array<{
      ticketId: string;
      barcode: string;
      ticketTypeName: string;
    }> = [];
    let orderId = "";

    try {
      await db.transaction(async (tx) => {
      await assertEventCapacity(tx, { eventId: event[0].id, email: resolvedAttendeeEmail, quantity: requestedQuantity });
      if (!isReservedSeating) {
        await assertTicketsAvailable(tx, { eventId: event[0].id, email: resolvedAttendeeEmail, items: normalizedCartItems });
      }
      const [order] = await tx
        .insert(orders)
        .values({
          companyId: resolvedCompany.id,
          eventId: event[0].id,
          orderNumber,
          status: "completed",
          paymentMethod: "free",
          email: resolvedAttendeeEmail,
          name: resolvedAttendeeName,
          subtotal: subtotal,
          total: subtotal,
          currency: normalizedCartItems[0]?.currency ?? "BHD",
          completedAt: new Date(),
          ...(walkInKeyHash ? { metadata: { walkInKeyHash } } : {}),
        })
        .returning();
      orderId = order.id;

      if (appliedPromo) {
        // Counted together with the order, so the ticket limit holds even when many people buy at once.
        const [counted] = await tx
          .update(promotions)
          .set({ currentUses: sql`coalesce(${promotions.currentUses}, 0) + ${requestedQuantity}` })
          .where(and(
            eq(promotions.id, appliedPromo.id),
            sql`(${promotions.maxUses} IS NULL OR coalesce(${promotions.currentUses}, 0) + ${requestedQuantity} <= ${promotions.maxUses})`,
          ))
          .returning({ id: promotions.id });
        if (!counted) throw new CheckoutValidationError(promoLimitMessage(appliedPromo.maxUses, appliedPromo.maxUses));
      }

      await tx.insert(orderItems).values(
        normalizedCartItems.map((item) => ({
          orderId: order.id,
          ticketTypeId: item.ticketTypeId,
          quantity: item.quantity,
          unitPrice: item.price * discountFactor,
          total: item.price * discountFactor * item.quantity,
        })),
      );

      for (const item of normalizedCartItems) {
        // Seats.io owns reserved-seat inventory; do not consume the fallback ticket type quantity.
        if (!isReservedSeating) {
        const updatedTicketType = await tx
          .update(ticketTypes)
          .set({
            // Older ticket rows may have a null quantity_sold despite the
            // column default. Treat those as zero for free reservations too.
            quantitySold: sql`coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity}`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(ticketTypes.id, item.ticketTypeId),
              eq(ticketTypes.status, "active"),
              sql`(${ticketTypes.quantityTotal} IS NULL OR coalesce(${ticketTypes.quantitySold}, 0) + ${item.quantity} <= ${ticketTypes.quantityTotal})`,
            ),
          )
          .returning({ id: ticketTypes.id });

        if (!updatedTicketType[0]) {
          throw new CheckoutValidationError(
            `${item.name} is no longer available.`,
          );
        }
        }


        const ticketType = validTicketTypes.find(
          (record) => record.id === item.ticketTypeId,
        );
        const [firstName, ...lastNameParts] = resolvedAttendeeName
          .trim()
          .split(/\s+/)
          .filter(Boolean);

        for (let i = 0; i < item.quantity; i++) {
          const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;
          const [newGuest] = await tx
            .insert(guests)
            .values({
              companyId: resolvedCompany.id,
              eventId: event[0].id,
              firstName: firstName || "Guest",
              lastName: lastNameParts.join(" "),
              email: resolvedAttendeeEmail,
              status: "confirmed",
              guestType: ticketType?.name ?? item.name,
              source: "registration",
            })
            .returning();

          const [newTicket] = await tx
            .insert(tickets)
            .values({
              companyId: resolvedCompany.id,
              eventId: event[0].id,
              ticketTypeId: item.ticketTypeId,
              orderId: order.id,
              guestId: newGuest.id,
              barcode,
              attendeeName: resolvedAttendeeName,
              attendeeEmail: resolvedAttendeeEmail,
              metadata: {
                ...(selectedSeatIds?.length
                  ? {
                      seatingProvider: seatHoldToken ? "iticket" : "seats.io",
                      selectedSeatId: selectedSeatIds[ticketTasks.length] ?? null,
                    }
                  : {}),
                // Persist the exact display label and unit price used at checkout
                // so generated PDFs cannot fall back to a different catalog row.
                ticketTypeName: item.name,
                price: selectedSeats[ticketTasks.length]?.price ?? item.price,
                currency: item.currency,
                ...(selectedSeats[ticketTasks.length]
                  ? {
                      seat: {
                        section: selectedSeats[ticketTasks.length].section_name,
                        row: selectedSeats[ticketTasks.length].row_label,
                        seat: selectedSeats[ticketTasks.length].label,
                        price: selectedSeats[ticketTasks.length].price,
                      },
                    }
                  : {}),
              },
              status: "valid",
            })
            .returning();

          ticketTasks.push({
            ticketId: newTicket.id,
            barcode,
            ticketTypeName: ticketType?.name ?? item.name,
          });
        }
      }
      if (seatHoldToken) {
        await tx.execute(
          sql`SELECT finalize_seat_hold(${seatHoldToken}::uuid, ${order.id}::uuid, ${pgUuidArray(ticketTasks.map((task) => task.ticketId))}::uuid[])`,
        );
      }
      });
    } catch (error) {
      if (seatsIoBooked) await releaseSeatsIoObjects(seatsIoEventKey, externalSeatIds);
      throw error;
    }

    // Wait for the ticket emails: on Vercel, work left running after the
    // response can be stopped before the email is sent.
    await Promise.allSettled(ticketTasks.map((task) =>
      generateAndSendTicket({
        ticketId: task.ticketId,
        toEmail: resolvedAttendeeEmail,
        attendeeName: resolvedAttendeeName,
        ticketTypeName: task.ticketTypeName,
        orderNumber,
        barcode: task.barcode,
        eventName: event[0].title,
        eventStartsAt: event[0].startsAt,
        eventEndsAt: event[0].endsAt ?? undefined,
        appBaseUrl: origin,
        eventSettings: event[0].settings,
      }).catch((error) => console.error("[orders] ticket send failed:", error)),
    ));

    await saveBuyerContact({ companyId: resolvedCompany.id, name: resolvedAttendeeName, email: resolvedAttendeeEmail });

    const ticketExpiresAt = ticketExpiry(event[0].startsAt, event[0].endsAt);
    return NextResponse.json({
      success: true,
      orderNumber,
      orderId,
      // Walk-in quick buy shows the entry QR codes on screen straight away.
      ...(body?.walkIn === true
        ? {
            tickets: ticketTasks.map((task) => ({
              ticketTypeName: task.ticketTypeName,
              qrValue: createTicketQrPayload(task.barcode, ticketExpiresAt),
            })),
          }
        : {}),
    });
  } catch (error) {
    if (error instanceof CheckoutValidationError || error instanceof TicketsUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }
    console.error("Order creation error:", error);
    return NextResponse.json(
      {
        error: "Failed to create order",
        // Keep the client message safe while preserving a support reference in server logs.
        code: "ORDER_CREATION_FAILED",
      },
      { status: 500 },
    );
  }
}
