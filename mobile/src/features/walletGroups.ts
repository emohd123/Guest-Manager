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
