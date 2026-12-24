export const TIMEZONE_OPTIONS = [
  {
    value: "America/New_York",
    label: "(UTC-05:00) Eastern Time (US & Canada)",
  },
  {
    value: "America/Chicago",
    label: "(UTC-06:00) Central Time (US & Canada)",
  },
  {
    value: "America/Denver",
    label: "(UTC-07:00) Mountain Time (US & Canada)",
  },
  {
    value: "America/Los_Angeles",
    label: "(UTC-08:00) Pacific Time (US & Canada)",
  },
  {
    value: "Europe/London",
    label: "(UTC+00:00) Dublin, Edinburgh, Lisbon, London",
  },
  {
    value: "Europe/Paris",
    label: "(UTC+01:00) Amsterdam, Berlin, Paris, Rome",
  },
  {
    value: "Asia/Bahrain",
    label: "(UTC+03:00) Bahrain",
  },
  {
    value: "Asia/Tokyo",
    label: "(UTC+09:00) Osaka, Sapporo, Tokyo",
  },
  {
    value: "UTC",
    label: "(UTC+00:00) Coordinated Universal Time",
  },
] as const;

/**
 * Supabase returns `timestamp without time zone` columns as strings with no
 * offset (e.g. "2026-12-30T16:00:00"). The app stores those values in UTC, but
 * `new Date(value)` parses an offset-less string as the viewer's LOCAL time,
 * which shifts every displayed time (and every re-saved time) by the viewer's
 * UTC offset. Always parse database timestamps through this helper.
 */
export function parseDbTimestamp(value: string | Date | null | undefined): Date {
  if (value instanceof Date) return value;
  if (!value) return new Date(NaN);
  const trimmed = value.trim();
  const hasOffset = /(?:[zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  const isDateTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(trimmed);
  return new Date(isDateTime && !hasOffset ? `${trimmed.replace(" ", "T")}Z` : trimmed);
}

/** iTicket works in Bahrain time only (UTC+3 all year, no summer time). */
export const EVENT_TIME_ZONE = "Asia/Bahrain";
const BAHRAIN_OFFSET_MS = 3 * 60 * 60 * 1000;

/**
 * Bahrain wall-clock time, ready for date-fns `format`. Staff and buyers abroad and
 * our server (which runs on UTC) then print the same date and time as in Bahrain.
 */
export function eventLocalTime(value: string | Date | null | undefined): Date {
  const date = parseDbTimestamp(value);
  if (Number.isNaN(date.getTime())) return date;
  const local = new Date(date.getTime() + BAHRAIN_OFFSET_MS);
  return new Date(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate(), local.getUTCHours(), local.getUTCMinutes(), local.getUTCSeconds());
}

/** Database time as ISO with "Z", so phones never read it as their own local time. */
export function toUtcIso(value: string | Date | null | undefined): string | null {
  const date = parseDbTimestamp(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Value for a datetime-local box, in Bahrain time. */
export function toBahrainInput(value: string | Date | null | undefined): string {
  const date = parseDbTimestamp(value);
  return Number.isNaN(date.getTime()) ? "" : new Date(date.getTime() + BAHRAIN_OFFSET_MS).toISOString().slice(0, 16);
}

/** Reads a datetime-local box ("2027-01-10T20:00") as Bahrain time. */
export function fromBahrainInput(value: string): string {
  return new Date(`${value.slice(0, 16)}:00+03:00`).toISOString();
}

const DEFAULT_EVENT_HOURS = 12;

/** When tickets stop working: the event's end. Older events without an end count as 12 hours, like the door scanner. */
export function ticketExpiry(startsAt: string | Date | null | undefined, endsAt: string | Date | null | undefined): string | null {
  const end = toUtcIso(endsAt);
  if (end) return end;
  const start = parseDbTimestamp(startsAt);
  return Number.isNaN(start.getTime()) ? null : new Date(start.getTime() + DEFAULT_EVENT_HOURS * 60 * 60 * 1000).toISOString();
}
