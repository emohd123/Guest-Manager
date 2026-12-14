import type { WalletEvent, WalletTicket } from "../api/nativeCustomer";

export type WalletEventGroup = { key: string; event: WalletEvent | null; tickets: WalletTicket[]; transferred?: boolean };

/** A ticket this person sent to someone else (kept for their records, without a working QR). */
export function isTransferredOut(ticket: WalletTicket) {
  return ticket.status === "voided" && Boolean(ticket.metadata?.transferredTo);
}

// Group by identity, never by title: unrelated events can share the same name.
// Preserve API order, and keep unlinked legacy tickets separate.
export function groupWalletTickets(tickets: WalletTicket[]): WalletEventGroup[] {
  const groups = new Map<string, WalletEventGroup>();
  for (const ticket of tickets) {
    const event = (Array.isArray(ticket.events) ? ticket.events[0] : ticket.events) || null;
    // Transferred tickets get their own group under Past events.
    const transferred = isTransferredOut(ticket);
    const key = `${event?.id ? `event:${event.id}` : `ticket:${ticket.id}`}${transferred ? ":transferred" : ""}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, event, tickets: [], ...(transferred ? { transferred: true } : {}) };
      groups.set(key, group);
    }
    group.tickets.push(ticket);
  }
  return [...groups.values()];
}

function eventTime(group: WalletEventGroup, field: "starts_at" | "ends_at") {
  const value = group.event?.[field];
  const time = value ? Date.parse(value) : NaN;
  return Number.isFinite(time) ? time : null;
}
/** True once the event has finished (its end, or its start when no end is set, is in the past). */
export function walletGroupEnded(group: WalletEventGroup, now = Date.now()) {
  if (group.transferred) return true;
  const end = eventTime(group, "ends_at") ?? eventTime(group, "starts_at");
  return end !== null && end <= now;
}
// Customers look for their next event first: upcoming events soonest first,
// then past events most recent first, then tickets without event details.
export function sortWalletGroups(groups: WalletEventGroup[], now = Date.now()): WalletEventGroup[] {
  const rank = (group: WalletEventGroup) => eventTime(group, "starts_at") === null ? 2 : walletGroupEnded(group, now) ? 1 : 0;
  return [...groups].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank) return byRank;
    const startA = eventTime(a, "starts_at") ?? 0, startB = eventTime(b, "starts_at") ?? 0;
    return rank(a) === 0 ? startA - startB : startB - startA;
  });
}

function first<T>(value: T | T[] | null | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}
/** Ticket label as the website shows it: the name saved on the ticket, then the ticket type. */
export function walletTicketLabel(ticket: WalletTicket) {
  const saved = ticket.metadata?.ticketTypeName;
  if (typeof saved === "string" && saved.trim()) return saved.trim();
  return first(ticket.ticket_types)?.name || "General Admission";
}
function ticketSortKey(ticket: WalletTicket) {
  const seat = ticket.metadata?.seat ?? {};
  return [walletTicketLabel(ticket), seat.section ?? "", seat.row ?? "", seat.seat ?? "", ticket.created_at ?? ""].join("|");
}
/**
 * Same split and order as the website's My Tickets (groupTicketsByEvent):
 * upcoming events soonest first (undated last), past events newest first,
 * and each event's tickets ordered by type, then seat.
 */
export function splitWalletGroups(groups: WalletEventGroup[], now = Date.now()) {
  const sorted = groups.map((group) => ({ ...group, tickets: [...group.tickets].sort((a, b) => ticketSortKey(a).localeCompare(ticketSortKey(b), undefined, { numeric: true })) }));
  const start = (group: WalletEventGroup) => eventTime(group, "starts_at");
  const upcoming = sorted.filter((group) => !walletGroupEnded(group, now)).sort((a, b) => (start(a) ?? Number.MAX_SAFE_INTEGER) - (start(b) ?? Number.MAX_SAFE_INTEGER));
  const past = sorted.filter((group) => walletGroupEnded(group, now)).sort((a, b) => (start(b) ?? 0) - (start(a) ?? 0));
  return { upcoming, past };
}
