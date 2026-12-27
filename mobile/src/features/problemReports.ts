import { Dimensions, Platform } from "react-native";
import Constants from "expo-constants";
import * as Updates from "expo-updates";
import { getApiBaseUrl } from "../config";

type Kind = "crash" | "server" | "error";
type ErrorHandler = (error: unknown, isFatal?: boolean) => void;
type AppGlobals = {
  ErrorUtils?: { getGlobalHandler?: () => ErrorHandler | undefined; setGlobalHandler?: (handler: ErrorHandler) => void };
  HermesInternal?: { enablePromiseRejectionTracker?: (options: { allRejections: boolean; onUnhandled: (id: number, reason: unknown) => void }) => void } | null;
};

const sent = new Set<string>();
// A lost connection or a wrong password is not a fault of the app.
const NOT_A_FAULT = /network|connection|timed out|aborted|unauthori[sz]ed|sign in/i;
const nativeVersion = () => Constants.expoConfig?.version ?? "";

/** Tells iTicket about a problem in the app: each one once per opening, ten at most. Never throws and never waits. */
export function reportProblem(kind: Kind, title: string, detail?: string, page?: string): Promise<void> {
  try {
    const key = `${kind}|${title.replace(/\d+/g, "#")}`;
    if (__DEV__ || !title || sent.has(key) || sent.size >= 10 || (kind === "error" && NOT_A_FAULT.test(title))) return Promise.resolve();
    sent.add(key);
    const { width, height } = Dimensions.get("window");
    return fetch(`${getApiBaseUrl()}/api/monitor/report`, {
      method: "POST",
      credentials: "omit",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        source: "app", kind, title: title.slice(0, 300), detail: detail?.slice(0, 4000), page: page?.slice(0, 200),
        version: `${nativeVersion()}${Updates.updateId ? ` (update ${Updates.updateId.slice(0, 8)})` : ""}`,
        device: `${Platform.OS} ${Platform.Version}, ${Math.round(width)}x${Math.round(height)}`,
      }),
    }).then(() => undefined, () => undefined);
  } catch {
    return Promise.resolve();
  }
}

/** Our own server answered with a fault. Ids are taken out of the address, so the same fault counts as one. */
export function reportServerFault(status: number, path: string, method = "GET") {
  if (status < 500) return;
  const page = path.split("?")[0].replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, "[id]");
  void reportProblem("server", `Our server answered ${status} to ${method} ${page}`, undefined, page);
}

const parts = (error: unknown) => error instanceof Error ? [error.message, error.stack] as const : [String(error ?? ""), undefined] as const;

let watching = false;
/** Catches errors that nothing else handles, including the ones that close the app. */
export function watchForProblems() {
  if (watching || __DEV__) return;
  watching = true;
  const app = globalThis as unknown as AppGlobals;
  try {
    const before = app.ErrorUtils?.getGlobalHandler?.();
    app.ErrorUtils?.setGlobalHandler?.((error, isFatal) => {
      const [title, detail] = parts(error);
      const report = reportProblem(isFatal ? "crash" : "error", title, detail);
      if (!isFatal) { before?.(error, isFatal); return; }
      // The phone closes the app after this, so give the report a moment to leave first.
      const close = () => before?.(error, isFatal);
      void Promise.race([report, new Promise<void>((resolve) => setTimeout(resolve, 1200))]).then(close, close);
    });
    app.HermesInternal?.enablePromiseRejectionTracker?.({ allRejections: true, onUnhandled: (_id, reason) => { const [title, detail] = parts(reason); void reportProblem("error", title, detail); } });
  } catch {
    // The app works the same without it.
  }
}
