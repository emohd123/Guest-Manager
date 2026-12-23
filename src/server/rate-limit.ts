import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

type Bucket = { count: number; resetAt: number };
const local = new Map<string, Bucket>();

/** The visitor's address as Vercel reports it. */
export function clientIp(request: { headers: Headers }) {
  return request.headers.get("x-real-ip")?.trim()
    || request.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || "unknown";
}

function takeLocal(key: string, max: number, windowSeconds: number) {
  const now = Date.now();
  if (local.size > 5000) for (const [name, bucket] of local) if (bucket.resetAt <= now) local.delete(name);
  const bucket = local.get(key);
  if (!bucket || bucket.resetAt <= now) {
    local.set(key, { count: 1, resetAt: now + windowSeconds * 1000 });
    return true;
  }
  bucket.count += 1;
  return bucket.count <= max;
}

/**
 * Counts one use of `name` by `who` and says whether it is still within `max`
 * per window. The count is kept in the database, because the website runs on
 * many servers at once. If the database can't answer, this server's own count
 * is used, so a problem here never stops customers.
 *
 * Many phones in Bahrain share one internet address, so limits per address
 * must stay generous.
 */
export async function withinLimit(name: string, who: string, max: number, windowSeconds: number) {
  // Only a fingerprint is stored, never the address or email itself.
  const key = `${name}:${createHash("sha256").update(who.toLowerCase()).digest("hex").slice(0, 32)}`;
  if (!takeLocal(key, max, windowSeconds)) return false;
  try {
    const { data, error } = await createSupabaseAdminClient().rpc("take_rate_limit", {
      p_key: key,
      p_max: max,
      p_window_seconds: windowSeconds,
    });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}

export const TOO_MANY = "Too many attempts. Please wait a few minutes and try again.";

export function tooMany(message = TOO_MANY) {
  return NextResponse.json({ error: message, code: "rate_limited" }, { status: 429, headers: { "cache-control": "no-store" } });
}
