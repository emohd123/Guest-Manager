"use client";

import { usePublicCopy } from "@/lib/use-public-copy";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Status =
  | "unsupported"
  | "disabled"
  | "enabled"
  | "permission_denied"
  | "unavailable"
  | "saving"
  | "error";
type Packet = {
  status: Status;
  newEvents?: boolean;
  identity?: { id: string; secret: string };
  device?: {
    id: string;
    secret: string;
    token: string;
    platform: "android" | "ios";
  };
};
type BridgeWindow = Window & {
  ReactNativeWebView?: { postMessage: (message: string) => void };
};
function send(action: string, newEvents?: boolean) {
  (window as BridgeWindow).ReactNativeWebView?.postMessage(
    JSON.stringify({ type: "iticket:notifications", action, newEvents }),
  );
}
type NotificationContext = {
  status: Status;
  newEvents: boolean;
  message: string;
  enable: () => void;
  disable: () => void;
  preferences: (enabled: boolean) => void;
};
const Context = createContext<NotificationContext>({
  status: "unsupported",
  newEvents: false,
  message: "",
  enable() {},
  disable() {},
  preferences() {},
});
let registrationsPaused = false;
let registrationBarrier = Promise.resolve();
let nativeDeviceProof: Packet["identity"];
export async function pauseNotificationRegistration() {
  registrationsPaused = true;
  await registrationBarrier;
}

export async function detachAccountNotifications() {
  await pauseNotificationRegistration();
  const response = await fetch("/api/notifications/device?scope=account", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(nativeDeviceProof ?? {}),
  });
  if (!response.ok) {
    registrationsPaused = false;
    throw new Error(
      "Could not disconnect this phone’s account alerts. Please retry signing out.",
    );
  }
}

export async function detachConferenceNotifications() {
  await pauseNotificationRegistration();
  const response = await fetch("/api/notifications/device?scope=conference", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(nativeDeviceProof ?? {}),
  });
  if (!response.ok)
    throw new Error(
      "Could not disconnect conference alerts. Please retry signing out.",
    );
}

export function NativeNotificationProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [status, setStatus] = useState<Status>("unsupported");
  const [newEvents, setNewEvents] = useState(false);
  const [message, setMessage] = useState("");
  const sequence = useRef(Promise.resolve());
  useEffect(() => {
    let active = true;
    const receive = (event: Event) => {
      const packet = (event as CustomEvent<Packet>).detail;
      if (packet?.identity) nativeDeviceProof = packet.identity;
      if (
        registrationsPaused ||
        !packet ||
        !["enabled", "disabled", "permission_denied", "unavailable"].includes(
          packet.status,
        )
      )
        return;
      sequence.current = sequence.current
        .then(async () => {
          if (!active || registrationsPaused) return;
          setNewEvents(!!packet.newEvents);
          if (packet.status === "enabled" && packet.device) {
            setStatus("saving");
            const response = await fetch("/api/notifications/device", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                ...packet.device,
                newEvents: !!packet.newEvents,
              }),
            });
            if (!response.ok)
              throw new Error(
                "Your phone’s alerts could not be connected. Tap Enable notifications to retry.",
              );
          const connected = await response.json() as { accountConnected?: boolean; conferenceConnected?: boolean };
            if (active) {
              setStatus("enabled");
              setMessage(
              connected.accountConnected || connected.conferenceConnected
                ? "Event updates and account replies are enabled on this phone."
                : "Notifications are enabled. Sign in or open your conference to receive its updates.",
              );
            }
          } else {
            const response = await fetch("/api/notifications/device", {
              method: "DELETE",
              headers: { "content-type": "application/json" },
              body: JSON.stringify(packet.identity ?? {}),
            });
            if (!response.ok)
              throw new Error(
                "Notification settings could not be saved. Please retry.",
              );
            if (active) {
              setStatus(packet.status);
              setMessage(
                packet.status === "permission_denied"
                  ? "Notifications are blocked. Allow them in your phone’s app settings, then try again."
                  : packet.status === "unavailable"
                    ? "Push notifications are not available in this app build yet. Your updates remain in your account and conference page."
                    : "Notifications are off on this phone.",
              );
            }
          }
        })
        .catch((error) => {
          if (active) {
            setStatus("error");
            setMessage(
              error instanceof Error
                ? error.message
                : "Could not save notification settings.",
            );
          }
        });
      registrationBarrier = sequence.current;
    };
    window.addEventListener("iticket:notifications", receive);
    const auth = createClient().auth;
    const subscription =
      typeof auth.onAuthStateChange === "function"
        ? auth.onAuthStateChange(() => {
            send("status");
          }).data.subscription
        : null;
    send("status");
    return () => {
      active = false;
      subscription?.unsubscribe();
      window.removeEventListener("iticket:notifications", receive);
    };
  }, []);
  useEffect(() => {
    registrationsPaused = false;
    send("status");
  }, [pathname]);
  return (
    <Context.Provider
      value={{
        status,
        newEvents,
        message,
        enable() {
          setStatus("saving");
          send("enable", newEvents);
        },
        async disable() {
          setStatus("saving");
          try {
            await sequence.current;
            const response = await fetch("/api/notifications/device", {
              method: "DELETE",
            });
            if (!response.ok) throw new Error();
            send("disable");
          } catch {
            setStatus("error");
            setMessage(
              "Could not turn off alerts. Please check your connection and retry.",
            );
          }
        },
        preferences(value) {
          setNewEvents(value);
          if (status === "enabled") {
            setStatus("saving");
            send("preferences", value);
          }
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}

export function NotificationSettings() {
  const tr = usePublicCopy();
  const notification = useContext(Context);
  const busy = notification.status === "saving";
  return (
    <section
      className="rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 dark:border-white/15 dark:bg-slate-900 dark:text-white"
      aria-label={tr("Notification settings")}
    >
      <h2 className="text-lg font-bold">{tr("Notifications")}</h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
         {tr("Get conference announcements, event updates and replies on your phone.")} </p>
      {notification.status === "unsupported" ? (
        <p className="mt-3 text-sm">
           {tr("Phone alerts are available in the iTicket app. You can still read your updates here.")} </p>
      ) : (
        <>
          <label className="mt-4 flex min-h-11 items-center gap-3 text-sm">
            <input
              type="checkbox"
              checked={notification.newEvents}
              disabled={busy}
              onChange={(event) =>
                notification.preferences(event.target.checked)
              }
            />
             {tr("Also tell me about newly published public events")} </label>
          <button
            type="button"
            disabled={busy}
            onClick={
              notification.status === "enabled"
                ? notification.disable
                : notification.enable
            }
            className="mt-3 min-h-11 rounded-full bg-cyan-700 px-5 text-sm font-bold text-white disabled:opacity-60"
          >
            {busy
              ? tr("Saving…")
              : notification.status === "enabled"
                ? tr("Turn off notifications")
                : tr("Enable notifications")}
          </button>
          <p
            role="status"
            className="mt-3 text-sm text-slate-600 dark:text-slate-300"
          >
            {notification.message}
          </p>
        </>
      )}
    </section>
  );
}
