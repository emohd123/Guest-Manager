type EmailQuery = {
  eq: (column: string, value: string) => unknown;
  ilike: (column: string, pattern: string) => unknown;
};

/**
 * Finds rows for exactly this email, whatever the letter case. "_" and "%" are
 * wildcards in ilike, so an address such as "j_hn@..." would otherwise also
 * match john@.... "*" can't be escaped in the data API, so it is compared as is.
 */
export function matchEmail<Query>(query: Query, column: string, email: string): Query {
  // Not a constraint on Query: checking it against the long generated query types overwhelms TypeScript.
  const filter = query as unknown as EmailQuery;
  return (email.includes("*")
    ? filter.eq(column, email)
    : filter.ilike(column, email.replace(/[\\%_]/g, "\\$&"))) as Query;
}

/** Wraps a value for use inside a PostgREST or(...) filter. */
export function quoteFilterValue(value: string) {
  return `"${value.replace(/[\\"]/g, "\\$&")}"`;
}
