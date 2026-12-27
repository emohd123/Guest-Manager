"use client";

import { useEffect } from "react";
import { isNoise, sameProblemKey } from "@/lib/problem-text";

const REPORT = "/api/monitor/report";
const sent = new Set<string>();

/** Tells iTicket about a problem on this screen. Each one once per visit, ten at most, and never in the visitor's way. */
export function reportProblem(kind: "crash" | "server" | "error", title: string, detail?: string) {
  try {
    const key = `${kind}|${sameProblemKey(title)}`;
    if (!title || sent.has(key) || sent.size >= 10 || isNoise(title) || isNoise(detail?.slice(0, 500) ?? "")) return;
    sent.add(key);
    const body = JSON.stringify({ source: "website", kind, title: title.slice(0, 300), detail: detail?.slice(0, 4000), page: window.location.pathname.slice(0, 200), device: navigator.userAgent.slice(0, 120) });
    void realFetch()(REPORT, { method: "POST", headers: { "content-type": "application/json" }, body, keepalive: true }).catch(() => undefined);
  } catch {
    // Reporting must never break the page.
  }
}

type Marked = typeof window.fetch & { original?: typeof window.fetch };
const realFetch = () => (window.fetch as Marked).original ?? window.fetch;

/** Watches the page for errors in the code and for faults in our own server's answers. */
export function ProblemReporter() {
  useEffect(() => {
    const onError = (event: ErrorEvent) => reportProblem("error", event.message, event.error?.stack);
    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      reportProblem("error", reason instanceof Error ? reason.message : typeof reason === "string" ? reason : "", reason instanceof Error ? reason.stack : undefined);
    };
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    const original = realFetch().bind(window);
    const watched: Marked = async (input, init) => {
      const response = await original(input, init);
      if (response.status >= 500) {
        try {
          const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
          if (url.origin === window.location.origin && url.pathname.startsWith("/api/") && url.pathname !== REPORT && url.pathname !== "/api/health")
            reportProblem("server", `Our server answered ${response.status} to ${(init?.method ?? "GET").toUpperCase()} ${url.pathname.slice(0, 160)}`);
        } catch {
          // The page gets its answer whatever happens here.
        }
      }
      return response;
    };
    watched.original = original;
    window.fetch = watched;
    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      if (window.fetch === watched) window.fetch = original;
    };
  }, []);
  return null;
}
