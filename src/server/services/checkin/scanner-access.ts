/**
 * Door scanners paired with an event's access code and PIN only work until
 * the event is over. Access ends a short grace period after the event's end
 * time (so late check-outs still work). Events without an end time are
 * treated as lasting 12 hours.
 */
export const SCANNER_GRACE_HOURS = 2;
const DEFAULT_EVENT_HOURS = 12;
const HOUR = 60 * 60 * 1000;
const MAX_TOKEN_SECONDS = 60 * 60 * 24 * 30;

export const EVENT_FINISHED_MESSAGE =
  "This event has finished, so its scanner code no longer works.";

type DateLike = Date | string | null | undefined;

function toTime(value: DateLike) {
  if (!value) return null;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

/** When scanner access for an event ends, or null if the event has no dates. */
export function scannerAccessEndsAt(startsAt: DateLike, endsAt: DateLike): Date | null {
  const end = toTime(endsAt);
  const start = toTime(startsAt);
  const eventEnd = end ?? (start !== null ? start + DEFAULT_EVENT_HOURS * HOUR : null);
  return eventEnd === null ? null : new Date(eventEnd + SCANNER_GRACE_HOURS * HOUR);
}

export function scannerAccessEnded(startsAt: DateLike, endsAt: DateLike, now = Date.now()) {
  const accessEnd = scannerAccessEndsAt(startsAt, endsAt);
  return accessEnd !== null && now >= accessEnd.getTime();
}

/** Device token lifetime: at most 30 days, and never past the event's scanner access end. */
export function scannerTokenTtlSeconds(startsAt: DateLike, endsAt: DateLike, now = Date.now()) {
  const accessEnd = scannerAccessEndsAt(startsAt, endsAt);
  if (!accessEnd) return MAX_TOKEN_SECONDS;
  const remaining = Math.floor((accessEnd.getTime() - now) / 1000);
  return Math.max(60, Math.min(MAX_TOKEN_SECONDS, remaining));
}
