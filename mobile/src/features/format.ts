// Making one of these formatters is slow on phones (Android most of all), and
// lists need hundreds of dates and prices. So each kind is made once and kept.
const dates = new Map<string, Intl.DateTimeFormat>();
const numbers = new Map<string, Intl.NumberFormat>();

/** Same text as `date.toLocaleString(language, options)`. */
export function formatDate(date: Date, language: string, options: Intl.DateTimeFormatOptions) {
  const key = language + JSON.stringify(options);
  let format = dates.get(key);
  if (!format) { format = new Intl.DateTimeFormat(language, options); dates.set(key, format); }
  return format.format(date);
}

/** Same text as `value.toLocaleString(language, { style: "currency", currency })`. */
export function formatCurrency(value: number, language: string, currency: string) {
  const key = language + currency;
  let format = numbers.get(key);
  if (!format) { format = new Intl.NumberFormat(language, { style: "currency", currency }); numbers.set(key, format); }
  return format.format(value);
}
