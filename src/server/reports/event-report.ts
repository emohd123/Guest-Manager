import { createHmac, timingSafeEqual } from "crypto";
import { parseDbTimestamp } from "@/lib/timezones";

/**
 * Everything a client or organiser needs to know about one event: sales,
 * payments, tickets, guests and check-ins. Used by the event report page and
 * by the full Excel download. Money values are in hundredths, like the rest
 * of the app.
 */

type Supabase = { from: (table: string) => any };

type OrderRow = {
  id: string;
  order_number: string;
  status: string | null;
  email: string | null;
  name: string | null;
  subtotal: number | null;
  tax: number | null;
  service_fee: number | null;
  discount: number | null;
  total: number | null;
  currency: string | null;
  payment_method: string | null;
  completed_at: string | null;
  metadata: Record<string, any> | null;
  created_at: string;
};

type OrderItemRow = { order_id: string; ticket_type_id: string; quantity: number | null; unit_price: number | null; total: number | null };
type TicketTypeRow = { id: string; name: string; price: number | null; currency: string | null; quantity_total: number | null; status: string | null };
type TicketRow = {
  id: string;
  ticket_type_id: string;
  order_id: string | null;
  guest_id: string | null;
  barcode: string;
  status: string | null;
  attendee_name: string | null;
  attendee_email: string | null;
  checked_in: boolean | null;
  checked_in_at: string | null;
  created_at: string;
};
type GuestRow = {
  id: string;
  first_name: string | null;
  last_name: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  guest_type: string | null;
  table_number: string | null;
  seat_number: string | null;
  rsvp_status: string | null;
  source: string | null;
  checked_in_at: string | null;
  checked_out_at: string | null;
  created_at: string;
};
type ScanRow = {
  id: string;
  ticket_id: string | null;
  device_id: string | null;
  scan_type: string;
  barcode: string | null;
  result: string | null;
  scanned_at: string;
  device_info: Record<string, unknown> | null;
};

const PAGE = 1000;

/** Supabase returns at most 1000 rows per request, so read big events in pages. */
async function fetchAll<T>(build: () => any): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as T[]));
    if (!data || data.length < PAGE) break;
  }
  return rows;
}

export const PAYMENT_METHOD_LABELS: Record<string, string> = {
  benefit: "BENEFIT debit card",
  mpgs: "Visa / Mastercard",
  card: "Card (Stripe)",
  free: "Free ticket",
  manual: "Manual / cash",
};

export function paymentMethodLabel(method: string | null, total: number | null) {
  if (!method) return (total ?? 0) > 0 ? "Other" : "Free ticket";
  return PAYMENT_METHOD_LABELS[method] ?? method;
}

export function paymentReference(order: Pick<OrderRow, "payment_method" | "metadata">) {
  const meta = order.metadata ?? {};
  if (order.payment_method === "benefit") return String(meta.benefit?.paymentId ?? meta.benefit?.trackId ?? "");
  if (order.payment_method === "mpgs") return String(meta.mpgs?.transactionId ?? meta.mpgs?.orderId ?? "");
  return String(meta.stripePaymentIntentId ?? "");
}

const BAHRAIN_DAY = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bahrain", year: "numeric", month: "2-digit", day: "2-digit" });

export async function loadEventReport(supabase: Supabase, companyId: string, eventId: string) {
  const { data: event, error: eventError } = await supabase
    .from("events")
    .select("id,title,slug,status,starts_at,ends_at,max_capacity,customer_company_id")
    .eq("company_id", companyId)
    .eq("id", eventId)
    .maybeSingle();
  if (eventError) throw new Error(eventError.message);
  if (!event) throw new Error("Event not found");

  const [orders, ticketTypes, tickets, guests, scans] = await Promise.all([
    fetchAll<OrderRow>(() => supabase.from("orders").select("id,order_number,status,email,name,subtotal,tax,service_fee,discount,total,currency,payment_method,completed_at,metadata,created_at").eq("company_id", companyId).eq("event_id", eventId).neq("status", "cart").order("created_at", { ascending: true })),
    fetchAll<TicketTypeRow>(() => supabase.from("ticket_types").select("id,name,price,currency,quantity_total,status").eq("company_id", companyId).eq("event_id", eventId).order("sort_order", { ascending: true })),
    fetchAll<TicketRow>(() => supabase.from("tickets").select("id,ticket_type_id,order_id,guest_id,barcode,status,attendee_name,attendee_email,checked_in,checked_in_at,created_at").eq("company_id", companyId).eq("event_id", eventId).order("created_at", { ascending: true })),
    fetchAll<GuestRow>(() => supabase.from("guests").select("id,first_name,last_name,email,phone,status,guest_type,table_number,seat_number,rsvp_status,source,checked_in_at,checked_out_at,created_at").eq("company_id", companyId).eq("event_id", eventId).order("created_at", { ascending: true })),
    fetchAll<ScanRow>(() => supabase.from("scans").select("id,ticket_id,device_id,scan_type,barcode,result,scanned_at,device_info").eq("company_id", companyId).eq("event_id", eventId).order("scanned_at", { ascending: true })),
  ]);

  const orderIds = orders.map((order) => order.id);
  const items: OrderItemRow[] = [];
  for (let i = 0; i < orderIds.length; i += 200) {
    const chunk = orderIds.slice(i, i + 200);
    items.push(...(await fetchAll<OrderItemRow>(() => supabase.from("order_items").select("order_id,ticket_type_id,quantity,unit_price,total").in("order_id", chunk).order("order_id"))));
  }

  const deviceIds = [...new Set(scans.map((scan) => scan.device_id).filter(Boolean))] as string[];
  const deviceNames = new Map<string, string>();
  if (deviceIds.length) {
    const { data } = await supabase.from("devices").select("id,name").in("id", deviceIds);
    for (const device of data ?? []) deviceNames.set(device.id, device.name);
  }

  const currency = orders.find((order) => order.currency)?.currency ?? ticketTypes.find((type) => type.currency)?.currency ?? "BHD";
  const completed = orders.filter((order) => order.status === "completed");
  const completedIds = new Set(completed.map((order) => order.id));
  const typeName = new Map(ticketTypes.map((type) => [type.id, type.name]));
  const guestById = new Map(guests.map((guest) => [guest.id, guest]));
  const ticketById = new Map(tickets.map((ticket) => [ticket.id, ticket]));
  const orderById = new Map(orders.map((order) => [order.id, order]));

  const ticketIsCheckedIn = (ticket: TicketRow) => {
    const guest = ticket.guest_id ? guestById.get(ticket.guest_id) : null;
    return Boolean(ticket.checked_in || ticket.status === "used" || guest?.status === "checked_in");
  };

  const sum = (values: Array<number | null | undefined>) => values.reduce<number>((acc, value) => acc + (value ?? 0), 0);
  const completedItems = items.filter((item) => completedIds.has(item.order_id));
  const ticketsSold = sum(completedItems.map((item) => item.quantity));
  const capacity = sum(ticketTypes.map((type) => type.quantity_total)) || event.max_capacity || 0;
  const checkedInGuests = guests.filter((guest) => guest.status === "checked_in").length;
  const checkedInTickets = tickets.filter(ticketIsCheckedIn).length;
  const checkedIn = Math.max(checkedInGuests, checkedInTickets);
  const admitted = Math.max(tickets.filter((ticket) => ticket.status !== "voided").length, guests.length);

  const summary = {
    currency,
    grossSales: sum(completed.map((order) => order.subtotal ?? order.total)),
    discounts: sum(completed.map((order) => order.discount)),
    fees: sum(completed.map((order) => order.service_fee)),
    tax: sum(completed.map((order) => order.tax)),
    revenue: sum(completed.map((order) => order.total)),
    refunded: sum(orders.filter((order) => order.status === "refunded").map((order) => order.total)),
    ordersCompleted: completed.length,
    ordersPending: orders.filter((order) => order.status === "pending").length,
    ordersCancelled: orders.filter((order) => order.status === "cancelled").length,
    ordersRefunded: orders.filter((order) => order.status === "refunded").length,
    ticketsSold,
    ticketsIssued: tickets.filter((ticket) => ticket.status !== "voided").length,
    capacity,
    guests: guests.length,
    checkedIn,
    noShows: guests.filter((guest) => guest.status === "no_show").length,
    notArrived: Math.max(admitted - checkedIn, 0),
    attendanceRate: admitted > 0 ? Math.round((checkedIn / admitted) * 100) : 0,
    sellThrough: capacity > 0 ? Math.min(Math.round((ticketsSold / capacity) * 100), 100) : 0,
    averageOrder: completed.length ? Math.round(sum(completed.map((order) => order.total)) / completed.length) : 0,
    scans: scans.length,
    invalidScans: scans.filter((scan) => scan.scan_type === "invalid" || scan.result === "invalid").length,
  };

  const byTicketType = ticketTypes.map((type) => {
    const typeItems = completedItems.filter((item) => item.ticket_type_id === type.id);
    const typeTickets = tickets.filter((ticket) => ticket.ticket_type_id === type.id && ticket.status !== "voided");
    const sold = sum(typeItems.map((item) => item.quantity));
    const checked = typeTickets.filter(ticketIsCheckedIn).length;
    return {
      id: type.id,
      name: type.name,
      price: type.price ?? 0,
      capacity: type.quantity_total,
      sold,
      issued: typeTickets.length,
      revenue: sum(typeItems.map((item) => item.total)),
      checkedIn: checked,
      arrivedPct: typeTickets.length ? Math.round((checked / typeTickets.length) * 100) : 0,
    };
  });

  const methods = new Map<string, { label: string; orders: number; amount: number }>();
  for (const order of completed) {
    const label = paymentMethodLabel(order.payment_method, order.total);
    const entry = methods.get(label) ?? { label, orders: 0, amount: 0 };
    entry.orders += 1;
    entry.amount += order.total ?? 0;
    methods.set(label, entry);
  }
  const byPaymentMethod = [...methods.values()].sort((a, b) => b.amount - a.amount);

  const days = new Map<string, { day: string; orders: number; tickets: number; revenue: number }>();
  const ticketsPerOrder = new Map<string, number>();
  for (const item of completedItems) ticketsPerOrder.set(item.order_id, (ticketsPerOrder.get(item.order_id) ?? 0) + (item.quantity ?? 0));
  for (const order of completed) {
    const day = BAHRAIN_DAY.format(parseDbTimestamp(order.completed_at ?? order.created_at));
    const entry = days.get(day) ?? { day, orders: 0, tickets: 0, revenue: 0 };
    entry.orders += 1;
    entry.tickets += ticketsPerOrder.get(order.id) ?? 0;
    entry.revenue += order.total ?? 0;
    days.set(day, entry);
  }
  const salesByDay = [...days.values()].sort((a, b) => a.day.localeCompare(b.day));

  const itemsByOrder = new Map<string, OrderItemRow[]>();
  for (const item of items) itemsByOrder.set(item.order_id, [...(itemsByOrder.get(item.order_id) ?? []), item]);

  const orderRows = orders.map((order) => ({
    orderNumber: order.order_number,
    createdAt: order.created_at,
    completedAt: order.completed_at,
    status: order.status ?? "",
    buyer: order.name ?? "",
    email: order.email ?? "",
    tickets: (itemsByOrder.get(order.id) ?? []).map((item) => `${item.quantity} x ${typeName.get(item.ticket_type_id) ?? "Ticket"}`).join(", "),
    quantity: sum((itemsByOrder.get(order.id) ?? []).map((item) => item.quantity)),
    subtotal: order.subtotal ?? 0,
    discount: order.discount ?? 0,
    fees: order.service_fee ?? 0,
    total: order.total ?? 0,
    currency: order.currency ?? currency,
    paymentMethod: paymentMethodLabel(order.payment_method, order.total),
    paymentReference: paymentReference(order),
  }));

  const ticketRows = tickets.map((ticket) => {
    const guest = ticket.guest_id ? guestById.get(ticket.guest_id) : null;
    const order = ticket.order_id ? orderById.get(ticket.order_id) : null;
    const guestName = guest ? `${guest.first_name ?? ""} ${guest.last_name ?? ""}`.trim() : "";
    return {
      barcode: ticket.barcode,
      ticketType: typeName.get(ticket.ticket_type_id) ?? "",
      attendee: ticket.attendee_name ?? guestName,
      email: ticket.attendee_email ?? guest?.email ?? "",
      orderNumber: order?.order_number ?? "",
      status: ticket.status ?? "",
      checkedIn: ticketIsCheckedIn(ticket),
      checkedInAt: ticket.checked_in_at ?? guest?.checked_in_at ?? null,
      issuedAt: ticket.created_at,
    };
  });

  const guestRows = guests.map((guest) => ({
    name: `${guest.first_name ?? ""} ${guest.last_name ?? ""}`.trim() || "Guest",
    email: guest.email ?? "",
    phone: guest.phone ?? "",
    type: guest.guest_type ?? "",
    status: guest.status.replace(/_/g, " "),
    rsvp: guest.rsvp_status ?? "",
    table: guest.table_number ?? "",
    seat: guest.seat_number ?? "",
    source: guest.source ?? "",
    checkedInAt: guest.checked_in_at,
    checkedOutAt: guest.checked_out_at,
    addedAt: guest.created_at,
  }));

  const scanRows = scans.map((scan) => {
    const ticket = scan.ticket_id ? ticketById.get(scan.ticket_id) : null;
    const fallbackDevice = typeof scan.device_info?.deviceName === "string" ? scan.device_info.deviceName : "";
    return {
      scannedAt: scan.scanned_at,
      action: scan.scan_type.replace(/_/g, " "),
      result: scan.result ?? "",
      barcode: scan.barcode ?? ticket?.barcode ?? "",
      attendee: ticket?.attendee_name ?? "",
      ticketType: ticket ? typeName.get(ticket.ticket_type_id) ?? "" : "",
      device: (scan.device_id ? deviceNames.get(scan.device_id) : null) ?? fallbackDevice,
    };
  });

  return {
    event: { id: event.id, title: event.title as string, status: event.status as string, startsAt: event.starts_at as string, endsAt: event.ends_at as string | null },
    summary,
    byTicketType,
    byPaymentMethod,
    salesByDay,
    orders: orderRows,
    tickets: ticketRows,
    guests: guestRows,
    scans: scanRows,
  };
}

export type EventReport = Awaited<ReturnType<typeof loadEventReport>>;

const THREE_DECIMALS = new Set(["BHD", "JOD", "KWD", "OMR", "TND"]);

/** Plain number for spreadsheets, e.g. 12.500 for 1250 hundredths of BHD. */
export function moneyValue(hundredths: number, currency: string) {
  return (hundredths / 100).toFixed(THREE_DECIMALS.has(currency.toUpperCase()) ? 3 : 2);
}

const BAHRAIN_TIME = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", dateStyle: "medium", timeStyle: "short" });

export function bahrainTime(value: string | null | undefined) {
  if (!value) return "";
  const date = parseDbTimestamp(value);
  return Number.isNaN(date.getTime()) ? "" : BAHRAIN_TIME.format(date);
}

/** Workbook sheets for the full event report download. */
export function eventReportSheets(report: EventReport) {
  const { summary: s } = report;
  const m = (value: number) => moneyValue(value, s.currency);
  return [
    {
      name: "Summary",
      widths: [44, 34],
      numericColumns: [1],
      rows: [
        ["Event report", report.event.title],
        ["Event date (Bahrain time)", bahrainTime(report.event.startsAt)],
        ["Event status", report.event.status],
        ["Report created (Bahrain time)", bahrainTime(new Date().toISOString())],
        ["", ""],
        ["SALES", ""],
        [`Total revenue (${s.currency})`, m(s.revenue)],
        [`Gross ticket sales (${s.currency})`, m(s.grossSales)],
        [`Discounts (${s.currency})`, m(s.discounts)],
        [`Service fees (${s.currency})`, m(s.fees)],
        [`Refunded (${s.currency})`, m(s.refunded)],
        [`Average order (${s.currency})`, m(s.averageOrder)],
        ["Paid orders", String(s.ordersCompleted)],
        ["Pending orders", String(s.ordersPending)],
        ["Cancelled orders", String(s.ordersCancelled)],
        ["Refunded orders", String(s.ordersRefunded)],
        ["", ""],
        ["TICKETS", ""],
        ["Tickets sold", String(s.ticketsSold)],
        ["Tickets issued (incl. free and guest tickets)", String(s.ticketsIssued)],
        ["Capacity", s.capacity ? String(s.capacity) : "Not set"],
        ["Sold out %", `${s.sellThrough}%`],
        ["", ""],
        ["ATTENDANCE", ""],
        ["Guests on list", String(s.guests)],
        ["Checked in", String(s.checkedIn)],
        ["Not arrived", String(s.notArrived)],
        ["No-shows", String(s.noShows)],
        ["Attendance rate", `${s.attendanceRate}%`],
        ["Total scans", String(s.scans)],
        ["Rejected scans", String(s.invalidScans)],
      ],
    },
    {
      name: "Ticket types",
      widths: [28, 14, 12, 12, 12, 16, 12, 12],
      numericColumns: [1, 2, 3, 4, 5, 6],
      rows: [
        ["Ticket type", `Price (${s.currency})`, "Capacity", "Sold", "Issued", `Revenue (${s.currency})`, "Checked in", "Arrived %"],
        ...report.byTicketType.map((row) => [row.name, m(row.price), row.capacity == null ? "" : String(row.capacity), String(row.sold), String(row.issued), m(row.revenue), String(row.checkedIn), `${row.arrivedPct}%`]),
      ],
    },
    {
      name: "Payments",
      widths: [26, 12, 18],
      numericColumns: [1, 2],
      rows: [
        ["Payment method", "Paid orders", `Amount (${s.currency})`],
        ...report.byPaymentMethod.map((row) => [row.label, String(row.orders), m(row.amount)]),
      ],
    },
    {
      name: "Daily sales",
      widths: [14, 10, 10, 16],
      numericColumns: [1, 2, 3],
      rows: [
        ["Day (Bahrain)", "Orders", "Tickets", `Revenue (${s.currency})`],
        ...report.salesByDay.map((row) => [row.day, String(row.orders), String(row.tickets), m(row.revenue)]),
      ],
    },
    {
      name: "Orders",
      widths: [22, 20, 20, 12, 24, 30, 36, 8, 12, 12, 12, 12, 22, 26],
      numericColumns: [7, 8, 9, 10, 11],
      rows: [
        ["Order #", "Ordered (Bahrain)", "Paid (Bahrain)", "Status", "Buyer", "Email", "Tickets", "Qty", "Subtotal", "Discount", "Fees", "Total", "Payment method", "Payment reference"],
        ...report.orders.map((row) => [row.orderNumber, bahrainTime(row.createdAt), bahrainTime(row.completedAt), row.status, row.buyer, row.email, row.tickets, String(row.quantity), m(row.subtotal), m(row.discount), m(row.fees), m(row.total), row.paymentMethod, row.paymentReference]),
      ],
    },
    {
      name: "Tickets",
      widths: [24, 22, 24, 30, 22, 10, 12, 20, 20],
      rows: [
        ["Ticket code", "Ticket type", "Attendee", "Email", "Order #", "Status", "Checked in", "Checked in at", "Issued at"],
        ...report.tickets.map((row) => [row.barcode, row.ticketType, row.attendee, row.email, row.orderNumber, row.status, row.checkedIn ? "Yes" : "No", bahrainTime(row.checkedInAt), bahrainTime(row.issuedAt)]),
      ],
    },
    {
      name: "Guests",
      widths: [24, 30, 16, 14, 14, 12, 10, 10, 14, 20, 20, 20],
      rows: [
        ["Name", "Email", "Phone", "Guest type", "Status", "RSVP", "Table", "Seat", "Source", "Checked in at", "Checked out at", "Added at"],
        ...report.guests.map((row) => [row.name, row.email, row.phone, row.type, row.status, row.rsvp, row.table, row.seat, row.source, bahrainTime(row.checkedInAt), bahrainTime(row.checkedOutAt), bahrainTime(row.addedAt)]),
      ],
    },
    {
      name: "Check-in log",
      widths: [20, 12, 12, 24, 24, 22, 20],
      rows: [
        ["Scanned at (Bahrain)", "Action", "Result", "Ticket code", "Attendee", "Ticket type", "Device"],
        ...report.scans.map((row) => [row.scannedAt ? bahrainTime(row.scannedAt) : "", row.action, row.result, row.barcode, row.attendee, row.ticketType, row.device]),
      ],
    },
  ];
}

function reportSecret() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Server is not configured.");
  return `event-report-export:${key}`;
}

/** Short-lived download token, so the app can open the Excel report in the phone's browser without a website session. */
export function signReportToken(eventId: string, companyId: string, ttlSeconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", reportSecret()).update(`${eventId}.${companyId}.${exp}`).digest("base64url");
  return `${companyId}.${exp}.${sig}`;
}

/** Returns the company the token was made for, or null if it is wrong or expired. */
export function verifyReportToken(eventId: string, token: string) {
  const [companyId, expText, sig] = token.split(".");
  const exp = Number(expText);
  if (!companyId || !/^[0-9a-f-]{36}$/i.test(companyId) || !Number.isFinite(exp) || exp < Date.now() / 1000 || !sig) return null;
  const expected = createHmac("sha256", reportSecret()).update(`${eventId}.${companyId}.${exp}`).digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b) ? companyId : null;
}
