import { connect } from "node:tls";
import { unstable_cache } from "next/cache";
import { getAppUrl } from "@/lib/app-urls";
import { getMpgsConfig } from "@/lib/mpgs";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { withinLimit } from "@/server/rate-limit";
import { recordProblem } from "./problems";

export type Level = "ok" | "warn" | "down" | "unknown";
export type CheckResult = { name: CheckName; level: Level; message: string; used?: number; allowed?: number };

/** Every check, with the service it belongs to. The outside watcher shows one line per service. */
export const CHECKS = {
  database: { label: "Database", service: "supabase" },
  signIn: { label: "Sign-in", service: "supabase" },
  connections: { label: "Database connections", service: "supabase" },
  databaseSize: { label: "Database space", service: "supabase" },
  storageSize: { label: "Pictures and videos space", service: "supabase" },
  monthlyUsers: { label: "Signed-in people this month", service: "supabase" },
  googleSignIn: { label: "Google sign-in", service: "google-sign-in" },
  pages: { label: "Website pages and app data", service: "website" },
  paidNoTicket: { label: "Paid orders without tickets", service: "paid-orders" },
  benefit: { label: "BENEFIT payments", service: "benefit" },
  benefitLimit: { label: "BENEFIT payments this month (Fixie)", service: "benefit" },
  cards: { label: "Visa and Mastercard payments", service: "cards" },
  emails: { label: "Ticket emails", service: "emails" },
  emailLimit: { label: "Emails today (Resend)", service: "emails" },
  emailMonth: { label: "Emails this month (Resend)", service: "emails" },
  domain: { label: "Website address iticket.info", service: "renewals" },
  certificate: { label: "Website security certificate", service: "renewals" },
  stores: { label: "App in Google Play and App Store", service: "app-stores" },
} as const;
export type CheckName = keyof typeof CHECKS;

/**
 * What each plan includes. After an upgrade, set MONITOR_LIMITS in Vercel, for example {"databaseSize":8000,"benefitLimit":2500}.
 * Sizes are in MB. 0 means no limit.
 */
const FREE_PLANS = { emailLimit: 100, emailMonth: 3000, databaseSize: 500, storageSize: 1000, monthlyUsers: 50_000, benefitLimit: 500 };
function planLimits(): typeof FREE_PLANS {
  try { return { ...FREE_PLANS, ...JSON.parse(process.env.MONITOR_LIMITS || "{}") }; } catch { return FREE_PLANS; }
}

const MB = 1024 * 1024;
const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error)).slice(0, 200);
const get = (url: string, headers?: Record<string, string>) => fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(10_000) });

/** Early warning at 70% of a limit, urgent at 90%. */
export function limitCheck(name: CheckName, used: number, allowed: number, unit: string, whenFull: string): CheckResult {
  const amount = `${Math.round(used).toLocaleString("en")} of ${allowed.toLocaleString("en")}${unit}`;
  if (!allowed) return { name, level: "ok", message: `${Math.round(used).toLocaleString("en")}${unit} used, no limit on this plan.`, used };
  const share = used / allowed;
  const level: Level = share >= 0.9 ? "down" : share >= 0.7 ? "warn" : "ok";
  return { name, level, used, allowed, message: `${amount} used (${Math.round(share * 100)}%).${level === "ok" ? "" : ` ${whenFull}`}` };
}

type Numbers = Record<"databaseBytes" | "storageBytes" | "connections" | "maxConnections" | "monthlyUsers" | "emailsToday" | "emailsFailed" | "emailsBounced"
  | "benefitStartsMonth" | "paidNoTicket" | "benefitStarted" | "benefitNotStarted" | "cardStarted" | "cardNotStarted", number>;

async function readNumbers() {
  const { data, error } = await createSupabaseAdminClient().rpc("monitor_numbers").abortSignal(AbortSignal.timeout(10_000));
  if (error) throw new Error(error.message);
  return data as Numbers;
}

/** The answers that must never be wrong for long: is it up, can people pay, do they get tickets. */
async function quickChecks(numbers: Numbers | null, trouble: string): Promise<CheckResult[]> {
  const results = await Promise.all([signIn(), pages(), cards(numbers)]);
  const checks: CheckResult[] = [
    numbers ? { name: "database", level: "ok", message: "Answering." } : { name: "database", level: "down", message: `The database does not answer: ${trouble}` },
    ...results.flat(),
  ];
  if (!numbers) return checks;
  checks.push(
    numbers.paidNoTicket
      ? { name: "paidNoTicket", level: "down", message: `${numbers.paidNoTicket} paid order${numbers.paidNoTicket === 1 ? " has" : "s have"} no tickets. Open Orders in the dashboard and press "Issue tickets".`, used: numbers.paidNoTicket }
      : { name: "paidNoTicket", level: "ok", message: "Every paid order of the last 14 days has its tickets." },
    paymentStarts("benefit", numbers.benefitStarted, numbers.benefitNotStarted),
    numbers.emailsFailed
      ? { name: "emails", level: "down", message: `${numbers.emailsFailed} ticket email${numbers.emailsFailed === 1 ? " was" : "s were"} refused in the last 24 hours. The tickets still show in My tickets. Send them again from the order.`, used: numbers.emailsFailed }
      : numbers.emailsBounced >= 5
        ? { name: "emails", level: "warn", message: `${numbers.emailsBounced} ticket emails came back in the last 24 hours, usually because the address was typed wrong.` }
        : { name: "emails", level: "ok", message: "No refused emails in the last 24 hours." },
    limitCheck("connections", numbers.connections, numbers.maxConnections, "", "When full, pages stop loading. A bigger Supabase plan raises it."),
  );
  return checks;
}

function paymentStarts(name: "benefit" | "cards", started: number, failed: number): CheckResult {
  if (!failed) return { name, level: "ok", message: started ? `${started} payment page${started === 1 ? "" : "s"} opened in the last hour, none failed.` : "No failures in the last hour." };
  const message = `The bank's payment page did not open for ${failed} of ${failed + started} buyers in the last hour.`;
  return { name, level: failed >= 2 && failed >= started ? "down" : "warn", message };
}

async function signIn(): Promise<CheckResult[]> {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  try {
    const response = await get(`${base}/auth/v1/settings`, { apikey: key });
    if (!response.ok) throw new Error(`it answered ${response.status}`);
    const settings = (await response.json()) as { external?: { google?: boolean } };
    return [
      { name: "signIn", level: "ok", message: "Answering." },
      settings.external?.google ? { name: "googleSignIn", level: "ok", message: "Switched on." } : { name: "googleSignIn", level: "down", message: "Google sign-in is switched off in Supabase." },
    ];
  } catch (error) {
    return [{ name: "signIn", level: "down", message: `People can't sign in: ${errorText(error)}` }];
  }
}

const PAGES = [["/", "the home page"], ["/search", "the search page"], ["/api/events/discover", "the event list"], ["/api/mobile/v1/whats-on", "the app's home page"]] as const;
async function pages(): Promise<CheckResult> {
  const bad = (await Promise.all(PAGES.map(async ([path, label]) => {
    try {
      const response = await get(`${getAppUrl()}${path}`);
      return response.ok ? null : `${label} answered ${response.status}`;
    } catch (error) {
      return `${label} did not answer (${errorText(error)})`;
    }
  }))).filter(Boolean);
  return bad.length ? { name: "pages", level: "down", message: `Not working: ${bad.join(", ")}.` } : { name: "pages", level: "ok", message: "Home, search, event list and app data all load." };
}

async function cards(numbers: Numbers | null): Promise<CheckResult> {
  const config = getMpgsConfig();
  if (!config) return { name: "cards", level: "down", message: "Card payments are not set up on the live website." };
  if (numbers?.cardNotStarted) return paymentStarts("cards", numbers.cardStarted, numbers.cardNotStarted);
  try {
    const response = await get(`${config.gatewayUrl}/api/rest/version/${config.apiVersion}/information`, { accept: "application/json" });
    const status = ((await response.json()) as { status?: string }).status;
    if (status !== "OPERATING") throw new Error(`it answered ${status ?? response.status}`);
    return { name: "cards", level: "ok", message: "The card bank says it is working." };
  } catch (error) {
    return { name: "cards", level: "down", message: `The card bank is not answering: ${errorText(error)}` };
  }
}

/** Limits and renewals move slowly, so once an hour is enough. */
async function slowChecks(numbers: Numbers | null): Promise<CheckResult[]> {
  const limits = planLimits();
  const outside = await Promise.all([emailUsage(numbers, limits), domain(), certificate(), stores()]);
  const checks = outside.flat();
  if (numbers) checks.push(
    limitCheck("databaseSize", numbers.databaseBytes / MB, limits.databaseSize, " MB", "When full, nobody can buy or sign up. Upgrade Supabase to Pro."),
    limitCheck("storageSize", numbers.storageBytes / MB, limits.storageSize, " MB", "When full, new pictures and videos can't be uploaded. Upgrade Supabase to Pro."),
    limitCheck("monthlyUsers", numbers.monthlyUsers, limits.monthlyUsers, " people", "Upgrade Supabase to Pro."),
    limitCheck("benefitLimit", numbers.benefitStartsMonth, limits.benefitLimit, " payments", "When full, BENEFIT payments stop until next month. Upgrade Fixie."),
  );
  return checks;
}

type ResendUsage = { emails?: Record<"daily" | "monthly", { used?: number; limit?: number | null } | undefined> };
async function emailUsage(numbers: Numbers | null, limits: typeof FREE_PLANS): Promise<CheckResult[]> {
  const full = "When full, buyers stop getting ticket emails and sign-up codes. Upgrade Resend to Pro.";
  try {
    const response = await get("https://api.resend.com/usage", { authorization: `Bearer ${process.env.RESEND_API_KEY?.trim()}` });
    if (!response.ok) throw new Error(`Resend answered ${response.status}`);
    const { emails } = (await response.json()) as ResendUsage;
    if (typeof emails?.daily?.used !== "number" || typeof emails.monthly?.used !== "number") throw new Error("Resend's answer has no numbers");
    return [
      limitCheck("emailLimit", emails.daily.used, emails.daily.limit ?? 0, " emails", full),
      limitCheck("emailMonth", emails.monthly.used, emails.monthly.limit ?? 0, " emails", full),
    ];
  } catch {
    // The key may only be allowed to send. Then our own list of ticket emails is the best guess, which misses codes and confirmations.
    if (!numbers) return [];
    const guess = limitCheck("emailLimit", numbers.emailsToday, limits.emailLimit, " ticket emails", full);
    return [
      { ...guess, message: `${guess.message} Resend didn't share its own count, so other emails are not included.` },
      { name: "emailMonth", level: "unknown", message: "Resend didn't share its count. Look on resend.com under Usage." },
    ];
  }
}

function daysLeft(name: "domain" | "certificate", until: Date, warnAt: number, urgentAt: number, action: string): CheckResult {
  const days = Math.floor((until.getTime() - Date.now()) / 86_400_000);
  const date = until.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Bahrain" });
  return { name, level: days <= urgentAt ? "down" : days <= warnAt ? "warn" : "ok", message: `Valid until ${date} (${days} days).${days <= warnAt ? ` ${action}` : ""}` };
}

async function domain(): Promise<CheckResult> {
  try {
    const response = await get("https://rdap.identitydigital.services/rdap/domain/iticket.info", { accept: "application/rdap+json" });
    if (!response.ok) throw new Error(`the register answered ${response.status}`);
    const { events } = (await response.json()) as { events?: Array<{ eventAction?: string; eventDate?: string }> };
    const until = new Date(events?.find((event) => event.eventAction === "expiration")?.eventDate ?? NaN);
    if (Number.isNaN(until.getTime())) throw new Error("no end date in the answer");
    return daysLeft("domain", until, 45, 14, "Renew it, or the website, the app and all emails stop.");
  } catch (error) {
    return { name: "domain", level: "unknown", message: `Could not read the end date: ${errorText(error)}` };
  }
}

async function certificate(): Promise<CheckResult> {
  const host = new URL(getAppUrl()).hostname;
  try {
    const until = await new Promise<Date>((resolve, reject) => {
      const socket = connect({ host, port: 443, servername: host, timeout: 8000 }, () => { resolve(new Date(socket.getPeerCertificate().valid_to)); socket.end(); });
      socket.on("error", reject);
      socket.on("timeout", () => socket.destroy(new Error("no answer")));
    });
    return daysLeft("certificate", until, 14, 5, "Vercel should have renewed it by itself. Check Domains in Vercel.");
  } catch (error) {
    return { name: "certificate", level: "unknown", message: `Could not be read: ${errorText(error)}` };
  }
}

async function stores(): Promise<CheckResult> {
  try {
    const [apple, google] = await Promise.all([
      get("https://itunes.apple.com/lookup?id=6846468591&country=bh").then(async (response) => ((await response.json()) as { resultCount?: number }).resultCount !== 0),
      get("https://play.google.com/store/apps/details?id=info.iticket.app&hl=en&gl=BH").then((response) => response.status !== 404),
    ]);
    const missing = [!apple && "the App Store", !google && "Google Play"].filter(Boolean).join(" and ");
    return missing ? { name: "stores", level: "down", message: `The app can't be found in ${missing}.` } : { name: "stores", level: "ok", message: "The app is in both stores." };
  } catch (error) {
    return { name: "stores", level: "unknown", message: `The stores did not answer: ${errorText(error)}` };
  }
}

/** One lost request is not a fault: whatever looks broken is asked again before anyone is told. */
async function twice(checks: () => Promise<CheckResult[]>) {
  const first = await checks();
  if (!first.some((check) => check.level === "down")) return first;
  await new Promise((resolve) => setTimeout(resolve, 5_000));
  return checks();
}

const readNumbersSafely = async () => {
  try { return { numbers: await readNumbers(), trouble: "" }; } catch (error) { return { numbers: null, trouble: errorText(error) }; }
};
const quick = async () => { const { numbers, trouble } = await readNumbersSafely(); return quickChecks(numbers, trouble); };
const slow = unstable_cache(async () => slowChecks((await readNumbersSafely()).numbers), ["monitor-slow-checks"], { revalidate: 3600 });

/** Tells Sentry why, twice a day at most for as long as it lasts. */
async function explain(check: CheckResult) {
  if (!(await withinLimit("monitor-check", `${check.name}|${check.level}`, 1, 43_200))) return;
  const urgent = check.level === "down";
  await recordProblem({
    source: "server",
    area: CHECKS[check.name].service,
    title: `${CHECKS[check.name].label}: ${urgent ? "needs you now" : "early warning"}`,
    detail: check.message,
    level: urgent ? "urgent" : "normal",
  });
}

const STATE = { ok: "fine", unknown: "fine", warn: "early warning", down: "problem" } as const;
const WORSE: Record<Level, number> = { ok: 0, unknown: 0, warn: 1, down: 2 };

async function run() {
  const results = (await Promise.all([twice(quick), slow()])).flat();
  await Promise.all(results.filter((check) => WORSE[check.level] > 0).map(explain));
  const worst = new Map<string, Level>(Object.values(CHECKS).map(({ service }) => [service, "ok"]));
  for (const { name, level } of results) {
    const { service } = CHECKS[name];
    if (WORSE[level] > WORSE[worst.get(service)!]) worst.set(service, level);
  }
  return { checkedAt: new Date().toISOString(), services: Object.fromEntries([...worst].map(([service, level]) => [service, STATE[level]])) };
}

let latest: { at: number; answer: ReturnType<typeof run> } | null = null;
/** Anyone can open the address, so each server does the work at most every 100 seconds. */
export function runChecks() {
  if (!latest || Date.now() - latest.at > 100_000) {
    const answer = run();
    latest = { at: Date.now(), answer };
    answer.catch(() => { latest = null; });
  }
  return latest.answer;
}
