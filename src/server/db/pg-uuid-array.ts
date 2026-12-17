const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A list of ids as one Postgres array value, for `${pgUuidArray(ids)}::uuid[]`
 * in a drizzle `sql` template. Passing a JS array there expands to a row
 * ("($1, $2)"), which Postgres cannot cast to uuid[].
 */
export function pgUuidArray(ids: string[]) {
  for (const id of ids) if (!UUID.test(id)) throw new Error("Invalid id");
  return `{${ids.join(",")}}`;
}
