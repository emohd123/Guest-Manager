import { useCallback, useEffect, useRef } from "react";
import { AppState, Platform } from "react-native";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import * as Notifications from "expo-notifications";
import { notificationDestination } from "./notificationRouting";
import { isPushConfigured } from "../config";

const PREFERENCES = "iticket.push.preferences.v1";
const IDENTITY = "iticket.push.identity.v1";
const LAST_OPENED = "iticket.push.last-opened.v1";
type Preferences = { enabled: boolean; newEvents: boolean };
type Identity = { id: string; secret: string };
type Packet = {
  status: "enabled" | "disabled" | "permission_denied" | "unavailable";
  newEvents: boolean;
  device?: Identity & { token: string; platform: string };
};
async function pushToken(projectId: string) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      Notifications.getExpoPushTokenAsync({ projectId }),
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Notification registration timed out")),
          20000,
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
async function preferences(): Promise<Preferences> {
  try {
    const value = JSON.parse(
      (await SecureStore.getItemAsync(PREFERENCES)) ?? "null",
    );
    return {
      enabled: value?.enabled === true,
      newEvents: value?.newEvents === true,
    };
  } catch {
    return { enabled: false, newEvents: false };
  }
}
Notifications.setNotificationHandler({
  handleNotification: async () => {
    const enabled = isPushConfigured() && (await preferences()).enabled;
    return {
      shouldShowBanner: enabled,
      shouldShowList: enabled,
      shouldPlaySound: enabled,
      shouldSetBadge: false,
    };
  },
});

export function useWebsiteNotifications(options: {
  websiteUrl: string;
  webView: React.RefObject<{
    injectJavaScript: (script: string) => void;
  } | null>;
  onOpenUrl: (url: string) => void;
}) {
  const token = useRef("");
  const sequence = useRef(Promise.resolve());
  const openUrl = useRef(options.onOpenUrl);
  useEffect(() => {
    openUrl.current = options.onOpenUrl;
  }, [options.onOpenUrl]);
  const origin = new URL(options.websiteUrl).origin;
  const publish = useCallback(
    async (packet: Packet) => {
      let identity: Identity | undefined;
      try {
        const stored = await SecureStore.getItemAsync(IDENTITY);
        if (stored) identity = JSON.parse(stored);
      } catch {
        /* A new phone has no existing registration to revoke. */
      }
      options.webView.current?.injectJavaScript(
        `if(window.location.origin===${JSON.stringify(origin)}){window.dispatchEvent(new CustomEvent("iticket:notifications",{detail:${JSON.stringify({ ...packet, identity })}}));}true;`,
      );
    },
    [options.webView, origin],
  );

  const sync = useCallback(
    (action: string, newEvents?: boolean) => {
      sequence.current = sequence.current
        .then(async () => {
          if (!isPushConfigured()) {
            await publish({ status: "unavailable", newEvents: false });
            return;
          }
          const prefs = await preferences();
          if (typeof newEvents === "boolean") prefs.newEvents = newEvents;
          if (action === "disable") {
            prefs.enabled = false;
            await SecureStore.setItemAsync(PREFERENCES, JSON.stringify(prefs));
            await publish({ status: "disabled", newEvents: prefs.newEvents });
            return;
          }
          if (!prefs.enabled && action !== "enable") {
            await publish({ status: "disabled", newEvents: prefs.newEvents });
            return;
          }
          if (Platform.OS === "android")
            await Notifications.setNotificationChannelAsync("general", {
              name: "iTicket updates",
              importance: Notifications.AndroidImportance.HIGH,
              sound: "default",
            });
          const permission =
            action === "enable"
              ? await Notifications.requestPermissionsAsync()
              : await Notifications.getPermissionsAsync();
          if (!permission.granted) {
            await publish({
              status: "permission_denied",
              newEvents: prefs.newEvents,
            });
            return;
          }
          const projectId =
            Constants.easConfig?.projectId ??
            Constants.expoConfig?.extra?.eas?.projectId;
          if (!projectId || !["android", "ios"].includes(Platform.OS))
            throw new Error("Push is unavailable");
          if (!token.current) token.current = (await pushToken(projectId)).data;
          const stored = await SecureStore.getItemAsync(IDENTITY);
          let identity: Identity;
          if (stored) identity = JSON.parse(stored);
          else {
            const bytes = await Crypto.getRandomBytesAsync(32);
            identity = {
              id: Crypto.randomUUID(),
              secret: Array.from(bytes, (byte) =>
                byte.toString(16).padStart(2, "0"),
              ).join(""),
            };
            await SecureStore.setItemAsync(IDENTITY, JSON.stringify(identity));
          }
          prefs.enabled = true;
          await SecureStore.setItemAsync(PREFERENCES, JSON.stringify(prefs));
          await publish({
            status: "enabled",
            newEvents: prefs.newEvents,
            device: {
              ...identity,
              token: token.current,
              platform: Platform.OS,
            },
          });
        })
        .catch(() => publish({ status: "unavailable", newEvents: false }));
    },
    [publish],
  );

  useEffect(() => {
    let active = true;
    if (!isPushConfigured()) return;
    let lastHandled = "";
    const open = async (
      response: Notifications.NotificationResponse | null,
    ) => {
      if (!response || !active) return;
      const id = response.notification.request.identifier;
      if (
        id === lastHandled ||
        id === (await SecureStore.getItemAsync(LAST_OPENED))
      )
        return;
      const destination = notificationDestination(
        response.notification.request.content.data,
        options.websiteUrl,
      );
      if (!destination || !active) return;
      lastHandled = id;
      await SecureStore.setItemAsync(LAST_OPENED, id);
      if (active) openUrl.current(destination);
    };
    const responses = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        void open(response).catch(() => undefined);
      },
    );
    const received = Notifications.addNotificationReceivedListener(() => {
      options.webView.current?.injectJavaScript(
        `if(window.location.origin===${JSON.stringify(origin)}){window.dispatchEvent(new Event("iticket:notification-received"));}true;`,
      );
    });
    const tokens = Notifications.addPushTokenListener(() => {
      token.current = "";
      sync("status");
    });
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") sync("status");
    });
    void Notifications.getLastNotificationResponseAsync()
      .then(open)
      .catch(() => undefined);
    return () => {
      active = false;
      responses.remove();
      received.remove();
      tokens.remove();
      appState.remove();
    };
  }, [options.websiteUrl, options.webView, origin, sync]);

  return {
    onLoad() {
      sync("status");
    },
    onMessage(event: { nativeEvent: { url: string; data: string } }) {
      try {
        if (
          new URL(event.nativeEvent.url).origin !== origin ||
          event.nativeEvent.data.length > 1000
        )
          return;
        const message = JSON.parse(event.nativeEvent.data);
        if (
          message.type !== "iticket:notifications" ||
          !["enable", "disable", "status", "preferences"].includes(
            message.action,
          )
        )
          return;
        sync(
          message.action,
          typeof message.newEvents === "boolean"
            ? message.newEvents
            : undefined,
        );
      } catch {
        /* Ignore messages from unrelated pages or integrations. */
      }
    },
  };
}
