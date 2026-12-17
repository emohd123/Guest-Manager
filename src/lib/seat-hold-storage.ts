/** The buyer's own seat hold for an event, kept in this browser tab. */
export type SavedSeatHold = { token: string; seatIds: string[]; expiresAt: string | null };

const key = (eventId: string) => `iticket-seat-hold:${eventId}`;

export function readSeatHold(eventId: string): SavedSeatHold | null {
  if (typeof window === "undefined") return null;
  try {
    const saved = JSON.parse(window.sessionStorage.getItem(key(eventId)) ?? "null") as SavedSeatHold | null;
    if (!saved?.token || !Array.isArray(saved.seatIds)) return null;
    if (saved.expiresAt && new Date(saved.expiresAt).getTime() <= Date.now()) {
      window.sessionStorage.removeItem(key(eventId));
      return null;
    }
    return saved;
  } catch {
    return null;
  }
}

export function saveSeatHold(eventId: string, hold: SavedSeatHold) {
  try {
    window.sessionStorage.setItem(key(eventId), JSON.stringify(hold));
  } catch {
    // Private mode: the hold still works, it just isn't remembered.
  }
}

export function clearSeatHold(eventId: string) {
  try {
    window.sessionStorage.removeItem(key(eventId));
  } catch {
    // Nothing saved.
  }
}
