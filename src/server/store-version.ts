export type StorePlatform = "ios" | "android";
export type StoreVersion = { version: string; minimumOs: string | null };

const APPLE_ID = "6846468591";
const PLAY_ID = "info.iticket.app";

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

/**
 * The version in the store now, or null. It is required as soon as it is released.
 * The app closes itself on this answer, so any doubt means null: nobody is asked to update.
 */
export async function requiredStoreVersion(platform: StorePlatform): Promise<StoreVersion | null> {
  try {
    return await readStore(platform);
  } catch (error) {
    console.error(`[app-version] ${platform}`, error);
    return null;
  }
}
