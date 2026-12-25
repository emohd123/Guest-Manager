import { useCallback, useEffect, useRef, useState } from "react";
import { AppState, Linking, Platform } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { requireOptionalNativeModule } from "expo";
import { latestStoreVersion } from "../api/mobileClient";

// The newest store version this phone has heard of, so an old app stays closed without internet too.
const KEY = "iticket_store_version_v1";
// Coming back after this long counts as opening the app again. Shorter breaks (a bank app, a call) never interrupt anyone.
export const REOPENED_AFTER = 30 * 60_000;

const PLAY_ID = "info.iticket.app";
const APPLE_ID = "6846468591";

const isVersion = (value: unknown): value is string => typeof value === "string" && /^\d+(\.\d+)*$/.test(value);

/** Numbers are compared part by part, so 1.0.10 is newer than 1.0.9. */
export function isOlderVersion(installed: string, latest: string) {
  const a = installed.split(".").map(Number), b = latest.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

/**
 * The version downloaded from the store. An over-the-air update can't change it, unlike the version in app.json.
 * Null when it can't be read (web, test app): those are never asked to update.
 */
function installedVersion() {
  const value: unknown = requireOptionalNativeModule<{ nativeApplicationVersion?: string }>("ExpoApplication")?.nativeApplicationVersion;
  return isVersion(value) ? value : null;
}

/**
 * `required` is true while the store has a newer version than this phone. Checked on every opening.
 * A new version takes up to a day to reach every phone's store. Until then, someone who went to the store
 * and came back without it can use the app until the next opening.
 */
export function useRequiredUpdate() {
  const [update, setUpdate] = useState(false);
  const waiting = useRef(false);
  // `settled`: the version has reached every phone. `tried`: this person already went to the store for it.
  const settled = useRef(true);
  const tried = useRef(false);
  waiting.current = update;
  useEffect(() => {
    const installed = installedVersion();
    if (!installed || (Platform.OS !== "ios" && Platform.OS !== "android")) return;
    const platform = Platform.OS;
    let active = true, answered = false, leftAt = 0;
    const apply = (latest: string | null, everywhere: boolean) => {
      settled.current = everywhere;
      if (active) setUpdate(latest !== null && isOlderVersion(installed, latest) && (everywhere || !tried.current));
    };
    const check = async () => {
      try {
        const { released, version, minimumOs } = await latestStoreVersion(platform);
        // An iPhone too old for the new version can't install it, so it keeps the version it has.
        const fits = platform !== "ios" || !isVersion(minimumOs) || !isOlderVersion(String(Platform.Version), minimumOs);
        const latest = isVersion(released) && fits ? released : null;
        answered = true;
        apply(latest, latest === version);
        await (latest && latest === version ? AsyncStorage.setItem(KEY, latest) : AsyncStorage.removeItem(KEY));
      } catch { /* No internet: keep the last answer. */ }
    };
    void AsyncStorage.getItem(KEY).then((saved) => { if (!answered && isVersion(saved)) apply(saved, true); }).catch(() => undefined);
    void check();
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background") leftAt = Date.now();
      else if (state === "active" && leftAt) {
        const reopened = Date.now() - leftAt >= REOPENED_AFTER;
        if (reopened) tried.current = false;
        else if (waiting.current && tried.current && !settled.current) setUpdate(false);
        if (reopened || waiting.current) void check();
        leftAt = 0;
      }
    });
    return () => { active = false; listener.remove(); };
  }, []);
  const openStorePage = useCallback(() => { tried.current = true; void openStore(); }, []);
  return { required: update, openStorePage };
}

/** Opens iTicket's own page in the phone's store app, or in the browser on phones without it. */
async function openStore() {
  const [app, web] = Platform.OS === "ios"
    ? [`itms-apps://apps.apple.com/app/id${APPLE_ID}`, `https://apps.apple.com/app/id${APPLE_ID}`]
    : [`market://details?id=${PLAY_ID}`, `https://play.google.com/store/apps/details?id=${PLAY_ID}`];
  try { await Linking.openURL(app); } catch { await Linking.openURL(web).catch(() => undefined); }
}
