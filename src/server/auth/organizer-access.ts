import { assertEventAccess } from "@/server/auth/event-access";

type Db = { from: (table: string) => any };
type OrganizerContext = { companyId: string; customerCompanyId: string | null; dashboardAccess: string; role: string | null; userId: string };

/**
 * Reads a client (customer company) account may call. "event" means the call
 * must name one of their events; "own" means the procedure scopes itself to
 * the signed-in account.
 */
export const CLIENT_READS: Record<string, "event" | "own"> = {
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

/**
 * What an organizer account may call, on top of the client reads above.
 * "event": the input names one of their events (eventId, or id for events.*).
 * "own": the procedure scopes itself to the organizer's customer company.
 * "row:<table>": the input id (or ids) is a row of that table, which must
 * belong to one of their events.
 */
type OrganizerRule = "event" | "own" | `row:${string}`;
export const ORGANIZER_PROCEDURES: Record<string, OrganizerRule> = {
  ...CLIENT_READS,
  "settings.updateUser": "own",
  "settings.getMyTeam": "own",
  "settings.addTeamMember": "own",
  "settings.removeTeamMember": "own",
  "events.create": "own",
  "events.update": "event",
  "events.setTicketTransfers": "event",
  "events.delete": "event",
  "events.duplicate": "event",
  "events.archive": "event",
  "eventExperience.updateSettings": "event",
  "eventExperience.upsertSession": "event",
  "eventExperience.deleteSession": "event",
  "eventExperience.questions": "event",
  "guests.create": "event",
  "guests.bulkCreate": "event",
  "guests.bulkCreateConferenceCredentials": "event",
  "guests.checkIn": "event",
  "guests.undoCheckIn": "event",
  "guests.get": "row:guests",
  "guests.update": "row:guests",
  "guests.delete": "row:guests",
  "guests.bulkDelete": "row:guests",
  "guests.bulkUpdateStatus": "row:guests",
  "guests.sendTicketEmail": "row:guests",
  "ticketTypes.create": "event",
  "ticketTypes.get": "row:ticket_types",
  "ticketTypes.update": "row:ticket_types",
  "ticketTypes.delete": "row:ticket_types",
  "orders.get": "row:orders",
  "orders.updateStatus": "row:orders",
  "orders.attention": "event",
  "orders.issueTickets": "row:orders",
  "orders.resendTickets": "row:orders",
  "seating.get": "event",
  "seating.save": "event",
  "seating.setEnabled": "event",
  "seating.setBlocked": "event",
  "seating.aiLayout": "event",
  "seating.venues": "event",
  "seating.saveVenue": "event",
  "seating.deleteVenue": "event",
  "scans.process": "event",
  "scans.list": "event",
  "scans.create": "event",
  "tickets.list": "event",
  "tickets.getByBarcode": "event",
  "tickets.sendEmail": "row:tickets",
  "promotions.list": "event",
  "promotions.create": "event",
  "promotions.remove": "row:promotions",
  "devices.list": "event",
  "devices.stats": "event",
  "devices.getPairingAccess": "event",
  "devices.rotatePairingAccess": "event",
  "devices.createPairingQrToken": "event",
  "devices.update": "event",
  "devices.archive": "event",
  "devices.delete": "event",
};

/** The row ids an organizer call works on (id, ids, guestId or ticketId). */
function rowIdsOf(input: Record<string, unknown>) {
  const ids: string[] = [];
  for (const key of ["id", "guestId", "ticketId"]) if (typeof input[key] === "string") ids.push(input[key] as string);
  if (Array.isArray(input.ids)) ids.push(...input.ids.filter((id): id is string => typeof id === "string"));
  return ids;
}

/**
 * Why an organizer may not make this call, or null when it is allowed.
 * Checks the procedure is on the list and that every event or row it touches
 * belongs to the organizer's own company.
 */
export async function organizerDenialReason(path: string, input: Record<string, unknown>, ctx: OrganizerContext, supabase: Db): Promise<string | null> {
  const rule = ORGANIZER_PROCEDURES[path];
  if (!rule) return "not_allowed_for_organizer";
  if (!ctx.customerCompanyId) return "no_customer_company";
  if (rule === "own") return null;
  if (rule === "event") {
    const eventId = typeof input.eventId === "string"
      ? input.eventId
      : path.startsWith("events.") && typeof input.id === "string" ? input.id : null;
    if (!eventId) return "missing_event";
    try {
      await assertEventAccess({ ...ctx, supabase }, eventId);
      return null;
    } catch {
      return "event_ownership";
    }
  }
  const table = rule.slice(4);
  const ids = Array.from(new Set(rowIdsOf(input)));
  if (!ids.length) return "missing_row";
  const { data: rows, error } = await supabase.from(table).select("id,event_id").eq("company_id", ctx.companyId).in("id", ids);
  if (error || (rows ?? []).length !== ids.length) return "row_not_found";
  const eventIds = Array.from(new Set((rows as Array<{ event_id: string | null }>).map((row) => row.event_id)));
  if (eventIds.some((id) => !id)) return "row_without_event";
  const { data: owned } = await supabase
    .from("events")
    .select("id")
    .eq("company_id", ctx.companyId)
    .eq("customer_company_id", ctx.customerCompanyId)
    .in("id", eventIds as string[]);
  if ((owned ?? []).length !== eventIds.length) return "row_event_ownership";
  return null;
}
