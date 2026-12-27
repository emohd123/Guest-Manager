import { after } from "next/server";
import { areaOf } from "@/lib/problem-text";
import { monitoringOn, recordProblem } from "./problems";

// The same error is often reported twice: by our code and by Next.js.
const seen = new WeakSet<object>();

const isError = (value: unknown): value is Error => value instanceof Error || (typeof value === "object" && value !== null && "message" in value && "stack" in value);
const words = (value: unknown) => {
  if (typeof value === "string") return value;
  if (isError(value)) return reason(value);
  if (typeof value === "object" && value !== null) { try { return JSON.stringify(value); } catch { return ""; } }
  return String(value ?? "");
};
/** "Failed query" says nothing by itself; the database's own message underneath does. */
const reason = (error: Error): string => (isError(error.cause) ? reason(error.cause) : error.message.split("\n")[0]);
/** Everything, with the reason underneath, such as the database's own words. */
const chain = (error: Error): string => `${error.stack ?? error.message}${isError(error.cause) ? `\nCaused by: ${chain(error.cause)}` : ""}`;

const areaOfMessage = (text: string) => {
  if (/benefit|mpgs|stripe|\border|checkout|payment/i.test(text)) return "payment";
  if (/ticket|email|resend/i.test(text)) return "tickets and emails";
  if (/scan|check-?in/i.test(text)) return "door staff";
  return "website";
};
const levelOf = (area: string) => (area === "payment" || area === "tickets and emails" ? "urgent" : "normal");

/** Passes every console.error on to the outside problem list, without changing what the log shows. */
export function catchErrors() {
  const original = console.error;
  const marked = original as typeof original & { iticket?: boolean };
  if (marked.iticket || !monitoringOn()) return;
  const wrapped = (...parts: unknown[]) => {
    original(...parts);
    try {
      const error = parts.find(isError);
      if (error) {
        if (seen.has(error)) return;
        seen.add(error);
        // Next.js repeats unhandled errors here; onRequestError keeps them with their address.
        if ("digest" in error) return;
      }
      if (typeof parts[0] === "string" && parts[0].trimStart().startsWith("⨯")) return;
      const title = parts.map(words).filter(Boolean).join(" ").slice(0, 600);
      const area = areaOfMessage(title);
      later(() => recordProblem({ source: "server", area, title, detail: error ? chain(error) : undefined, level: levelOf(area) }));
    } catch {
      // Reporting must never break the page.
    }
  };
  (wrapped as typeof marked).iticket = true;
  console.error = wrapped;
}

export async function requestFailed(error: unknown, path: string, route?: string) {
  if (!isError(error)) return;
  seen.add(error);
  const area = areaOf(path);
  await recordProblem({ source: "server", area, title: reason(error), detail: chain(error), context: { page: route || path.split("?")[0] }, level: levelOf(area) });
}

/** Vercel can stop the server right after the answer is sent; `after` keeps it running until the problem is sent. */
function later(work: () => Promise<void>) {
  try { after(work); } catch { void work(); }
}
