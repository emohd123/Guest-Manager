export const dynamic = "force-dynamic";

import { ticketExpiry, toUtcIso } from "@/lib/timezones";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { matchEmail, quoteFilterValue } from "@/server/email-match";
import { ensureAppUserForAuthUser } from "@/server/auth/app-user";
import { incomingTransfers, outgoingTransfers, transfersEnabled } from "@/server/services/ticket-transfers";
import { isPrivateRelayEmail, receiveEmailOf } from "@/server/services/receive-email";
import { readSeatsIoChartKey, readSeatsIoEventKey, readSeatsIoObjectInfos, readSeatsIoPricing, seatsIoEventKeyFor } from "@/lib/seatsio";

export async function GET(request: NextRequest) {
  const supabase = await createClient();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const {
    data: { user },
  } = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();

  if (!user?.email) {
    return NextResponse.json({ error: "Sign in to view your tickets." }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const email = user.email.toLowerCase();

  // Start loading tickets, orders and messages now, while the account checks
  // below run, instead of waiting for them one after another.
  const listsPromise = Promise.all([
    matchEmail(admin.from("orders").select("id,order_number,status,email,name,total,currency,completed_at,created_at,events(id,title,slug,starts_at,ends_at,cover_image_url,settings,companies(slug,name))"), "email", email)
      .order("created_at", { ascending: false })
      .limit(50),
    matchEmail(admin.from("tickets").select("id,barcode,status,attendee_name,attendee_email,checked_in,metadata,created_at,events(id,title,slug,starts_at,ends_at,cover_image_url,settings,companies(slug,name)),ticket_types(name,currency,price)"), "attendee_email", email)
      .order("created_at", { ascending: false })
      .limit(100),
    matchEmail(admin.from("visitor_messages").select("id,event_id,subject,body,admin_reply,replied_at,created_at,events(id,title,slug,companies(slug,name))"), "guest_email", email)
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  // Ticket transfers are optional: if they can't load, still show the tickets.
  const transfersPromise = Promise.all([incomingTransfers([email, receiveEmailOf(user)].filter((value): value is string => Boolean(value))), outgoingTransfers(email)])
    .catch((transferError) => {
      console.error("[account/summary] transfers failed", transferError);
      return [[], new Map()] as [Awaited<ReturnType<typeof incomingTransfers>>, Awaited<ReturnType<typeof outgoingTransfers>>];
    });

  // Provision/link a customer contact before checking dashboard access. This
  // makes the account button work on the very first visit, not only after the
  // customer has already opened the dashboard.
  try {
    await ensureAppUserForAuthUser(supabase, user);
  } catch {
    // Buyer accounts remain usable even when optional dashboard provisioning
    // cannot run in a partially configured local environment.
  }
  const { data: adminProfile, error: adminProfileError } = await admin
    .from("users")
    .select("id,role,company_id,dashboard_access,dashboard_permissions,customer_company_id,companies(id,name,slug)")
    .eq("id", user.id)
    .maybeSingle();

  if (adminProfileError) {
    return NextResponse.json({ error: adminProfileError.message }, { status: 500 });
  }

  // A customer contact may be a buyer before their first dashboard session.
  // Resolve the company link directly by verified email so the buyer account
  // can still offer the read-only company dashboard immediately.
  let linkedCustomerCompany: { id: string; owner_company_id: string } | null = null;
  if (!adminProfile?.customer_company_id) {
    const { data: customerCompany } = await matchEmail(admin.from("customer_companies").select("id,owner_company_id"), "email", email)
      .is("deleted_at", null)
      .maybeSingle();
    linkedCustomerCompany = customerCompany ?? null;
  }

  const [
    { data: orders, error: ordersError },
    { data: tickets, error: ticketsError },
    { data: messages, error: messagesError },
  ] = await listsPromise;

  const attendedEventIds = Array.from(
    new Set(
      [...(orders ?? []), ...(tickets ?? [])]
        .map((record: any) => {
          const eventRecord = Array.isArray(record.events) ? record.events[0] : record.events;
          return eventRecord?.id;
        })
        .filter(Boolean)
    )
  );

  let notifications: any[] = [];
  let notificationsError = null;
  if (attendedEventIds.length > 0) {
    const response = await admin
      .from("visitor_notifications")
      .select("id,event_id,recipient_email,title,body,type,is_read,created_at,events(id,title,slug,companies(slug,name))")
      .in("event_id", attendedEventIds)
      .or(`recipient_email.eq.${quoteFilterValue(email)},recipient_email.is.null`)
      .order("created_at", { ascending: false })
      .limit(50);
    notifications = response.data ?? [];
    notificationsError = response.error;
  } else {
    const response = await admin
      .from("visitor_notifications")
      .select("id,event_id,recipient_email,title,body,type,is_read,created_at,events(id,title,slug,companies(slug,name))")
      .eq("recipient_email", email)
      .order("created_at", { ascending: false })
      .limit(50);
    notifications = response.data ?? [];
    notificationsError = response.error;
  }

  const error = ordersError ?? ticketsError ?? notificationsError ?? messagesError;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  // Backfill the display label and price for older Seats.io tickets that were
  // created before category metadata was persisted on each ticket. Only tickets
  // still missing them are looked up, with one Seats.io call per event and a
  // short time limit, so the ticket list never waits long on Seats.io.
  const needsSeatInfo = (ticket: any) => {
    const metadata = ticket.metadata && typeof ticket.metadata === "object" ? ticket.metadata : {};
    return metadata.seatingProvider === "seats.io" && typeof metadata.selectedSeatId === "string" &&
      (typeof metadata.ticketTypeName !== "string" || metadata.price == null);
  };
  const seatLookups = new Map<string, { settings: any; seatIds: Set<string> }>();
  for (const ticket of (tickets ?? []) as any[]) {
    if (!needsSeatInfo(ticket)) continue;
    const eventRecord = Array.isArray(ticket.events) ? ticket.events[0] : ticket.events;
    const settings = eventRecord?.settings ?? {};
    const chartKey = readSeatsIoChartKey(settings);
    const eventKey = readSeatsIoEventKey(settings) ?? (chartKey && eventRecord?.id ? seatsIoEventKeyFor(eventRecord.id, chartKey) : null);
    if (!eventKey) continue;
    const entry = seatLookups.get(eventKey) ?? { settings, seatIds: new Set<string>() };
    entry.seatIds.add(ticket.metadata.selectedSeatId);
    seatLookups.set(eventKey, entry);
  }
  const seatInfoByEvent = new Map<string, Record<string, Record<string, unknown>>>();
  await Promise.all([...seatLookups].map(async ([eventKey, entry]) => {
    try {
      const infos = await Promise.race([
        readSeatsIoObjectInfos(eventKey, [...entry.seatIds]),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Seats.io timeout")), 2500)),
      ]);
      seatInfoByEvent.set(eventKey, infos);
    } catch {
      // Show the ticket with what is stored; Seats.io details are optional.
    }
  }));
  const enrichedTickets = ((tickets ?? []) as any[]).map((ticket: any) => {
    if (!needsSeatInfo(ticket)) return ticket;
    const metadata = ticket.metadata;
    const eventRecord = Array.isArray(ticket.events) ? ticket.events[0] : ticket.events;
    const settings = eventRecord?.settings ?? {};
    const chartKey = readSeatsIoChartKey(settings);
    const eventKey = readSeatsIoEventKey(settings) ?? (chartKey && eventRecord?.id ? seatsIoEventKeyFor(eventRecord.id, chartKey) : null);
    const info = (eventKey ? seatInfoByEvent.get(eventKey)?.[metadata.selectedSeatId] : undefined) ?? {};
    const nestedCategory = info.category && typeof info.category === "object" ? info.category as Record<string, unknown> : null;
    const categoryKey = info.categoryKey ?? nestedCategory?.key;
    const categoryLabel = info.categoryLabel ?? nestedCategory?.label ?? (typeof categoryKey === "string" ? categoryKey : null);
    const configured = readSeatsIoPricing(settings).find((entry) => String(entry.category) === String(categoryKey));
    return {
      ...ticket,
      metadata: {
        ...metadata,
        ...(typeof metadata.ticketTypeName !== "string" && typeof categoryLabel === "string" && categoryLabel.trim()
          ? { ticketTypeName: categoryLabel.trim() }
          : {}),
        ...(metadata.price == null && configured ? { price: configured.price } : {}),
      },
    };
  });

  // Phones and the account pages only use these event page fields, so send
  // just those instead of each event's full settings (much smaller response).
  const slimEvent = (eventRecord: any) => {
    if (!eventRecord || typeof eventRecord !== "object") return eventRecord;
    const page = eventRecord.settings?.publicPage ?? {};
    return {
      ...eventRecord,
      settings: { publicPage: { venueName: page.venueName, locationText: page.locationText, coverImage: page.coverImage, heroImage: page.heroImage } },
      ...("starts_at" in eventRecord ? { starts_at: toUtcIso(eventRecord.starts_at) } : {}),
      ...("ends_at" in eventRecord ? { ends_at: ticketExpiry(eventRecord.starts_at, eventRecord.ends_at) } : {}),
      transfers_enabled: transfersEnabled(eventRecord.settings),
    };
  };
  const slimEvents = (record: any) => ({
    ...record,
    events: Array.isArray(record.events) ? record.events.map(slimEvent) : slimEvent(record.events),
  });

  const [incoming, outgoing] = await transfersPromise;

  return NextResponse.json({
    profile: {
      email: user.email,
      name: user.user_metadata?.name ?? user.email.split("@")[0],
      mobile: String(user.user_metadata?.mobile || user.user_metadata?.phone || ""),
      mobileCountry: typeof user.user_metadata?.mobileCountry === "string" ? user.user_metadata.mobileCountry : null,
      // Apple Hide My Email accounts: the real email they confirmed for
      // receiving tickets, and whether to suggest adding one.
      receiveEmail: receiveEmailOf(user),
      privateRelay: isPrivateRelayEmail(user.email),
    },
    adminAccess:
      (adminProfile?.company_id &&
        (adminProfile.dashboard_access === "limited" ||
          adminProfile.dashboard_access === "full" ||
          adminProfile.role === "owner" ||
          adminProfile.role === "admin")) ||
      Boolean(linkedCustomerCompany)
        ? {
            role: adminProfile?.role ?? "staff",
            companyId: adminProfile?.company_id ?? linkedCustomerCompany?.owner_company_id,
            customerCompanyId: adminProfile?.customer_company_id ?? linkedCustomerCompany?.id ?? null,
            canScan: Boolean(adminProfile?.company_id && (adminProfile.dashboard_access === "full" || ["owner", "admin"].includes(adminProfile.role) || (Array.isArray(adminProfile.dashboard_permissions) && adminProfile.dashboard_permissions.includes("scans")))),
            readOnly: !adminProfile?.dashboard_access || adminProfile.dashboard_access === "limited" || Boolean(adminProfile?.customer_company_id ?? linkedCustomerCompany),
            company: adminProfile?.companies ?? null,
          }
        : null,
    orders: (orders ?? []).map(slimEvents),
    tickets: enrichedTickets.map((ticket: any) => ({ ...slimEvents(ticket), pending_transfer: outgoing.get(ticket.id) ?? null })),
    incomingTransfers: incoming,
    notifications,
    messages: messages ?? [],
    unreadCount: (notifications ?? []).filter((notification: any) => !notification.is_read).length,
  });
}
