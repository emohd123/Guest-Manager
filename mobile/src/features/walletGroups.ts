import type { WalletEvent, WalletTicket } from "../api/nativeCustomer";

export type WalletEventGroup = { key: string; event: WalletEvent | null; tickets: WalletTicket[] };

// Group by identity, never by title: unrelated events can share the same name.
// Preserve API order, and keep unlinked legacy tickets separate.
export function groupWalletTickets(tickets: WalletTicket[]): WalletEventGroup[] {
  const groups = new Map<string, WalletEventGroup>();
  for (const ticket of tickets) {
    const event = (Array.isArray(ticket.events) ? ticket.events[0] : ticket.events) || null;
    const key = event?.id ? `event:${event.id}` : `ticket:${ticket.id}`;
    let group = groups.get(key);
    if (!group) {
      group = { key, event, tickets: [] };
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
