import { parseDbTimestamp } from "./timezones";

export type TicketQrPayload = {
  v: 1;
  ticket: string;
  expiresAt?: string;
};

export function createTicketQrPayload(ticket: string, expiresAt?: string | null) {
  return JSON.stringify({
    v: 1,
    ticket,
    ...(expiresAt ? { expiresAt } : {}),
  } satisfies TicketQrPayload);
}

export function parseTicketQrValue(value: string) {
  const raw = value.trim();
  if (!raw) return { ticket: "", expiresAt: undefined as string | undefined };

  try {
    const parsed = JSON.parse(raw) as Partial<TicketQrPayload>;
    if (parsed && parsed.v === 1 && typeof parsed.ticket === "string") {
      return {
        ticket: parsed.ticket.trim(),
        expiresAt: typeof parsed.expiresAt === "string" ? parsed.expiresAt : undefined,
      };
    }
  } catch {
    // Legacy tickets encoded only the barcode. Keep accepting them.
  }

  return { ticket: raw, expiresAt: undefined as string | undefined };
}

export function isTicketExpired(expiresAt?: string | null, now = Date.now()) {
  if (!expiresAt) return false;
  const timestamp = parseDbTimestamp(expiresAt).getTime();
  return Number.isFinite(timestamp) && now >= timestamp;
}

/**
 * Staff can type the ticket number printed under the QR code instead of
 * scanning it. Return every spelling that may match the stored barcode:
 * as typed, without spaces, upper-cased, and with or without the "TKT-"
 * prefix. The exact value always comes first.
 */
export function ticketNumberCandidates(value: string): string[] {
  const typed = value.trim();
  if (!typed) return [];
  const compact = typed.replace(/\s+/g, "");
  const upper = compact.toUpperCase();
  const bare = upper.replace(/^TKT[-_]?/, "");
  const candidates = [typed, compact, upper];
  if (bare && /^[0-9A-F]{8,64}$/.test(bare)) candidates.push(`TKT-${bare}`, bare);
  // Quotes and backslashes cannot be part of a printed ticket number and
  // would need escaping in the lookup filter; the exact value still reaches
  // the scan workflow unchanged.
  return [...new Set(candidates)].filter((candidate) => candidate && !/["\\]/.test(candidate));
}
