import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import * as Crypto from "expo-crypto";
import * as Notifications from "expo-notifications";
import { getApiBaseUrl, getExpoProjectId, isPushConfigured } from "../config";
import { nativeRequest } from "../api/nativeCustomer";
import { secureGet, secureSet } from "../storage/secureStorage";
import { notificationDestination } from "./notificationRouting";
import { loadCustomer } from "../storage/customerSession";
import { loadPrivateConferenceSession } from "../storage/conferenceSession";
import AsyncStorage from "@react-native-async-storage/async-storage";

/** Same key the app uses for its English/Arabic switch. */
const LOCALE_KEY = "iticket_native_locale_v1";
async function appLocale(): Promise<"en" | "ar"> {
  try { return (await AsyncStorage.getItem(LOCALE_KEY)) === "ar" ? "ar" : "en"; } catch { return "en"; }
}

const IDENTITY = "iticket.push.identity.v1";
const PREFS = "iticket.push.preferences.v1";
type PushIdentity = { id: string; secret: string };
/** locale: the app language, so notifications arrive in Arabic or English. Read from storage when not given. */
export async function connectNativePush(accountToken?: string, conferenceToken?: string, newEvents = false, locale?: "en" | "ar") {
  if (!isPushConfigured()) throw new Error("Push notifications are disabled in this test build.");
  if (Platform.OS !== "android" && Platform.OS !== "ios") throw new Error("Notifications require an installed mobile app.");
  const [customer, conference] = await Promise.all([loadCustomer(), loadPrivateConferenceSession()]);
  accountToken ||= customer && (!customer.expiresAt || customer.expiresAt * 1000 > Date.now()) ? customer.token : undefined;
  conferenceToken ||= conference?.token;
  if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("general", { name: "iTicket updates", importance: Notifications.AndroidImportance.HIGH });
  const permissions = await Notifications.requestPermissionsAsync();
  if (permissions.status !== "granted") throw new Error("Enable notifications in your device settings first.");
  const projectId = getExpoProjectId();
  if (!projectId) throw new Error("Notification project is not configured.");
  let timeout: ReturnType<typeof setTimeout> | undefined;
  try {
    const { data: token } = await Promise.race([Notifications.getExpoPushTokenAsync({ projectId }), new Promise<never>((_, reject) => { timeout = setTimeout(() => reject(new Error("Notification registration timed out.")), 20000); })]);
    let identity: PushIdentity | null = null;
    try { identity = JSON.parse((await secureGet(IDENTITY)) || "null"); } catch { /* Replace corrupted local proof. */ }
    if (!identity?.id || !identity.secret) {
      identity = { id: Crypto.randomUUID(), secret: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, Crypto.randomUUID() + Crypto.randomUUID()) };
      await secureSet(IDENTITY, JSON.stringify(identity));
    }
    await nativeRequest("/api/notifications/device", accountToken, { method: "POST", headers: conferenceToken ? { "x-conference-access": conferenceToken } : {}, body: JSON.stringify({ ...identity, token, platform: Platform.OS, newEvents, locale: locale ?? await appLocale() }) });
    await secureSet(PREFS, JSON.stringify({ enabled: true, newEvents }));
  } finally { if (timeout) clearTimeout(timeout); }
}
export async function disconnectNativePush(scope: "account" | "conference" | "all" = "all") {
  const raw = await secureGet(IDENTITY);
  if (scope === "all") await secureSet(PREFS, JSON.stringify({ enabled: false, newEvents: false }));
  if (!raw) return;
  await nativeRequest(`/api/notifications/device?scope=${scope}`, undefined, { method: "DELETE", body: raw });
}
export function useNativePushNavigation(onOpen: (url: string) => void) {
  const callback = useRef(onOpen);
  callback.current = onOpen;
  useEffect(() => {
    if (!isPushConfigured()) return;
    let active = true;
    let last = "";
    async function open(response: Notifications.NotificationResponse | null) {
      if (!response || !active) return;
      const id = response.notification.request.identifier;
      if (id === last || id === await secureGet("iticket.push.last-opened.v1")) return;
      const destination = notificationDestination(response.notification.request.content.data, getApiBaseUrl());
      if (!destination || !active) return;
      last = id;
      await secureSet("iticket.push.last-opened.v1", id);
      if (active) callback.current(destination);
    }
    const listener = Notifications.addNotificationResponseReceivedListener((response) => { void open(response).catch(() => undefined); });
    void Notifications.getLastNotificationResponseAsync().then(open).catch(() => undefined);
    return () => { active = false; listener.remove(); };
  }, []);
}

export type PushPreferences = { enabled: boolean; newEvents: boolean };
export async function readPushPreferences(): Promise<PushPreferences> {
  try {
    const value = JSON.parse((await secureGet(PREFS)) || "null");
    return { enabled: value?.enabled === true, newEvents: value?.newEvents === true };
  } catch {
    return { enabled: false, newEvents: false };
  }
}

const ASKED = "iticket.push.asked.v1";
/** True once the app has shown its own "turn on notifications?" question on this phone. */
export async function pushQuestionAsked() {
  return (await secureGet(ASKED)) === "1";
}
export async function markPushQuestionAsked() {
  await secureSet(ASKED, "1");
}

/**
 * Re-registers this phone quietly when notifications are already on, so the
 * server keeps a fresh token (sends skip phones not seen for 90 days) and links
 * the phone to the signed-in account. Never shows a permission dialog.
 */
export async function refreshNativePush(accountToken?: string, locale?: "en" | "ar") {
  if (!isPushConfigured()) return;
  const prefs = await readPushPreferences();
  if (!prefs.enabled) return;
  const permission = await Notifications.getPermissionsAsync();
  if (permission.status !== "granted") return;
  await connectNativePush(accountToken, undefined, prefs.newEvents, locale);
}
