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

/**
 * The event's own local time, ready for date-fns `format`. Buyers abroad and our
 * server (which runs on UTC) then print the same date and time as buyers in Bahrain.
 */
export function eventLocalTime(value: string | Date | null | undefined, timeZone?: string | null): Date {
  const date = parseDbTimestamp(value);
  if (Number.isNaN(date.getTime())) return date;
  const options = { year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", hourCycle: "h23" } as const;
  let formatter: Intl.DateTimeFormat;
  try {
    formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: timeZone || "Asia/Bahrain" });
  } catch {
    formatter = new Intl.DateTimeFormat("en-US", { ...options, timeZone: "Asia/Bahrain" });
  }
  const part = Object.fromEntries(formatter.formatToParts(date).map(({ type, value: text }) => [type, Number(text)]));
  return new Date(part.year, part.month - 1, part.day, part.hour, part.minute);
}
