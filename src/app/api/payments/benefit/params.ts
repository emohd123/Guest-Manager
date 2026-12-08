import type { NextRequest } from "next/server";
import type { BenefitOutcome } from "@/server/payments/benefit-orders";

/** BENEFIT may send values in the query string or as a form POST. */
export async function readBenefitParams(request: NextRequest) {
  const params = new URLSearchParams(request.nextUrl.searchParams);
  if (request.method === "POST") {
    const raw = await request.text().catch(() => "");
    const contentType = request.headers.get("content-type") ?? "";
    if (raw && contentType.includes("application/json")) {
      try {
        const json = JSON.parse(raw) as unknown;
        const first = (Array.isArray(json) ? json[0] : json) as Record<string, unknown> | undefined;
        for (const [key, value] of Object.entries(first ?? {})) {
          if (value != null) params.set(key, String(value));
        }
      } catch {
        // fall through: not JSON
      }
    } else if (raw) {
      new URLSearchParams(raw).forEach((value, key) => params.set(key, value));
    }
  }
  return params;
}

/** Case-insensitive lookup, since the gateway mixes `trackid` and `trackId`. */
export function getParam(params: URLSearchParams, name: string) {
  const wanted = name.toLowerCase();
  for (const [key, value] of params) {
    if (key.toLowerCase() === wanted && value) return value;
  }
  return "";
}

export function benefitResultUrl(origin: string, outcome: BenefitOutcome, via?: "card", path = "/checkout/benefit-result") {
  const url = new URL(path, origin);
  if (via) url.searchParams.set("via", via);
  url.searchParams.set("status", outcome.status);
  url.searchParams.set("message", outcome.message);
  if (outcome.orderNumber) url.searchParams.set("order", outcome.orderNumber);
  if (outcome.companySlug) url.searchParams.set("company", outcome.companySlug);
  if (outcome.eventSlug) url.searchParams.set("event", outcome.eventSlug);
  return url.toString();
}

/**
 * Where to send the customer after a merchant notification. BENEFIT forwards
 * the browser there with a form POST, which a page cannot accept, so this
 * points at a route that answers GET and POST with a redirect to the page.
 */
export function benefitDoneUrl(origin: string, outcome: BenefitOutcome) {
  return benefitResultUrl(origin, outcome, undefined, "/api/payments/benefit/done");
}
