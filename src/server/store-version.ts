import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type StorePlatform = "ios" | "android";
export type StoreVersion = { version: string; minimumOs: string | null };
/** `settled` is the last version that had already reached everyone when `version` appeared. */
export type SeenVersion = { version: string; seenAt: number; settled: string | null };

const APPLE_ID = "6846468591";
const PLAY_ID = "info.iticket.app";
const PLATFORM_COMPANY_SLUG = "iticket";

// A new version takes up to a day to reach every phone's store. Asking for it sooner would
// lock people out of the app with no Update button in their store.
const REACHES_EVERYONE_AFTER = 24 * 60 * 60_000;

const VERSION = /^\d+(\.\d+)*$/;

export function readAppleLookup(body: unknown): StoreVersion | null {
  const app = (body as { results?: { version?: unknown; minimumOsVersion?: unknown }[] } | null)?.results?.[0];
  if (typeof app?.version !== "string" || !VERSION.test(app.version)) return null;
  return { version: app.version, minimumOs: typeof app.minimumOsVersion === "string" ? app.minimumOsVersion : null };
}

/** Google has no public address for this, so it is read from the data inside the app's Google Play page. */
export function readPlayPage(html: string): StoreVersion | null {
  const block = html.match(/AF_initDataCallback\(\{key: 'ds:5'[\s\S]*?data:([\s\S]*?), sideChannel: \{\}\}\);<\/script/)?.[1];
  if (!block) return null;
  try {
    const app = JSON.parse(block)?.[1]?.[2];
    // Google shortens the list: late places move into an object at its end, under their number counted from 1.
    const version: unknown = (app?.[140] ?? app?.at?.(-1)?.["141"])?.[0]?.[0]?.[0];
    return typeof version === "string" && VERSION.test(version) ? { version, minimumOs: null } : null;
  } catch {
    return null;
  }
}

async function readStore(platform: StorePlatform) {
  const url = platform === "ios"
    ? `https://itunes.apple.com/lookup?id=${APPLE_ID}&country=bh`
    : `https://play.google.com/store/apps/details?id=${PLAY_ID}&hl=en&gl=BH`;
  const response = await fetch(url, { next: { revalidate: 900 }, signal: AbortSignal.timeout(8_000) });
  if (!response.ok) throw new Error(`Store answered ${response.status}`);
  const found = platform === "ios" ? readAppleLookup(await response.json()) : readPlayPage(await response.text());
  if (!found) throw new Error("Store page has no readable version");
  return found;
}

const settledVersion = (seen: SeenVersion, now: number) => (now - seen.seenAt >= REACHES_EVERYONE_AFTER ? seen.version : seen.settled);

/** What to remember and what to require, given the version in the store now. */
export function nextSeen(seen: SeenVersion | undefined, version: string, now: number) {
  const next = seen?.version === version ? seen : { version, seenAt: now, settled: seen ? settledVersion(seen, now) : null };
  return { next, required: settledVersion(next, now) };
}

/**
 * Remembers when a version first showed in the store. The stores' own dates don't work for this:
 * Google's is the day the version was sent for review. Kept in the iTicket company's settings.
 */
async function rememberVersion(platform: StorePlatform, version: string, now: number) {
  const admin = createSupabaseAdminClient();
  const { data: row, error } = await admin.from("companies").select("id,settings,updated_at").eq("slug", PLATFORM_COMPANY_SLUG).maybeSingle();
  if (error || !row) throw new Error(error?.message ?? "iTicket company not found");
  const settings = (row.settings ?? {}) as Record<string, unknown>;
  const all = (settings.storeVersions ?? {}) as Partial<Record<StorePlatform, SeenVersion>>;
  const { next, required } = nextSeen(all[platform], version, now);
  if (next !== all[platform]) {
    // Lands only if nobody saved the settings in between; otherwise the next request tries again.
    const { error: failed } = await admin
      .from("companies")
      .update({ settings: { ...settings, storeVersions: { ...all, [platform]: next } }, updated_at: new Date(now).toISOString() })
      .eq("id", row.id)
      .eq("updated_at", row.updated_at);
    if (failed) throw new Error(failed.message);
  }
  return required;
}

/**
 * The version every phone can already download, or null.
 * The app closes itself on this answer, so any doubt means null: nobody is asked to update.
 */
export async function requiredStoreVersion(platform: StorePlatform): Promise<StoreVersion | null> {
  try {
    const store = await readStore(platform);
    const required = await rememberVersion(platform, store.version, Date.now());
    return required ? { version: required, minimumOs: store.minimumOs } : null;
  } catch (error) {
    console.error(`[app-version] ${platform}`, error);
    return null;
  }
}
