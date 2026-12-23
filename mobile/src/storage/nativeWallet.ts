import type { WalletTicket } from "../api/nativeCustomer";
import { secureDelete, secureGet, secureSet } from "./secureStorage";
const key = (userId: string) => `iticket.wallet.v1.${userId}`;
/** What is stored right now, when this app session wrote it. */
let saved: { userId: string; raw: string } | null = null;
// Keep individual secure-store values small. The index is written last so a
// partial write never advertises an incomplete cached wallet.
export async function storeWallet(userId: string, tickets: WalletTicket[]) {
  // Do not persist unrelated server settings, private metadata or identities.
  const raw = JSON.stringify(tickets.map((ticket) => ({ id: ticket.id, barcode: ticket.barcode, status: ticket.status,
    checked_in: ticket.checked_in, attendee_name: ticket.attendee_name, ticket_types: ticket.ticket_types,
    events: (Array.isArray(ticket.events) ? ticket.events : [ticket.events]).filter(Boolean).map((event) => ({ id: event!.id, title: event!.title, starts_at: event!.starts_at, ends_at: event!.ends_at, slug: event!.slug, cover_image_url: event!.cover_image_url })) })));
  // My tickets refreshes every few seconds. Saving goes through the phone's encrypted storage piece by piece,
  // so it only happens when something changed.
  if (saved?.userId === userId && saved.raw === raw) return;
  await clearWallet(userId);
  const characters = Array.from(raw);
  const count = Math.ceil(characters.length / 450);
  for (let i = 0; i < count; i++) await secureSet(`${key(userId)}.${i}`, characters.slice(i * 450, (i + 1) * 450).join(""));
  await secureSet(key(userId), String(count));
  saved = { userId, raw };
}
export async function readWallet(userId: string): Promise<WalletTicket[]> {
  const count = Number(await secureGet(key(userId)));
  if (!Number.isInteger(count) || count < 1 || count > 500) return [];
  const parts = await Promise.all(Array.from({ length: count }, (_, i) => secureGet(`${key(userId)}.${i}`)));
  if (parts.some((part) => part === null)) return [];
  try { const value: unknown = JSON.parse(parts.join("")); return Array.isArray(value) ? value as WalletTicket[] : []; } catch { return []; }
}
export async function clearWallet(userId: string) {
  saved = null;
  const count = Number(await secureGet(key(userId)));
  await secureDelete(key(userId));
  if (Number.isInteger(count) && count > 0 && count <= 500) await Promise.all(Array.from({ length: count }, (_, i) => secureDelete(`${key(userId)}.${i}`)));
}
