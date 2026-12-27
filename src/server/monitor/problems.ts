import { createHash, randomUUID } from "node:crypto";
import { isNoise, sameProblemKey, scrub } from "@/lib/problem-text";
import { withinLimit } from "@/server/rate-limit";

export type Problem = {
  source: "server" | "website" | "app";
  area: string;
  title: string;
  detail?: string;
  context?: Record<string, string | undefined>;
  /** Money, tickets or a closed app. Anything "minor" is listed without an email. */
  level?: "urgent" | "normal" | "minor";
};

/** Preview copies of the website use the live database, so only the live website reports. */
export const monitoringOn = () => process.env.VERCEL_ENV === "production" || process.env.MONITOR_LOCAL === "1";

const LEVEL = { urgent: "fatal", normal: "error", minor: "warning" } as const;
// Sentry's free plan keeps 5,000 reports a month. One fault that hits everyone must not use them up,
// and reports from visitors' screens, which anyone can fake, must not crowd out our own server's.
const SAME_PROBLEM_AN_HOUR = 5;
const REPORTS_A_DAY = 80;

/** SENTRY_DSN looks like https://key@host/project. */
function sentryAddress() {
  try {
    const url = new URL(process.env.SENTRY_DSN?.trim() ?? "");
    const project = url.pathname.replace(/\//g, "");
    return url.username && project ? { url: `${url.origin}/api/${project}/envelope/`, key: url.username } : null;
  } catch {
    return null;
  }
}

/** Sends a problem to Sentry, outside iTicket, with personal details taken out. Never throws: a fault here must not reach customers. */
export async function recordProblem({ source, area, title: rawTitle, detail, context = {}, level = "normal" }: Problem) {
  if (!monitoringOn()) return;
  try {
    const title = scrub(rawTitle).replace(/\s+/g, " ").trim().slice(0, 300);
    const sentry = sentryAddress();
    if (!sentry || !title || isNoise(title)) return;
    const fingerprint = createHash("sha256").update(`${source}|${area}|${sameProblemKey(title)}`).digest("hex").slice(0, 32);
    if (!(await withinLimit("monitor-problem", fingerprint, SAME_PROBLEM_AN_HOUR, 3600))) return;
    if (!(await withinLimit("monitor-day", source === "server" ? "server" : "screens", REPORTS_A_DAY, 86_400))) return;

    const clean = (value?: string) => (value ? scrub(value).slice(0, 200) : undefined);
    const event = {
      event_id: randomUUID().replaceAll("-", ""),
      timestamp: new Date().toISOString(),
      platform: "other",
      environment: "live",
      level: LEVEL[level],
      message: { formatted: title },
      fingerprint: [fingerprint],
      tags: { source, area, page: clean(context.page), version: clean(context.version) },
      extra: { device: clean(context.device), detail: detail ? scrub(detail).slice(0, 6000) : undefined },
    };
    const body = [{ event_id: event.event_id, sent_at: event.timestamp }, { type: "event" }, event].map((part) => JSON.stringify(part)).join("\n");
    const response = await fetch(sentry.url, {
      method: "POST",
      headers: { "content-type": "application/x-sentry-envelope", "x-sentry-auth": `Sentry sentry_version=7, sentry_client=iticket/1.0, sentry_key=${sentry.key}` },
      body,
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) throw new Error(`Sentry answered ${response.status}`);
  } catch (error) {
    console.warn("[monitor] could not send a problem:", error instanceof Error ? error.message : error);
  }
}
