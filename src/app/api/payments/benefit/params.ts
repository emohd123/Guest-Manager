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

export function benefitResultUrl(origin: string, outcome: BenefitOutcome, via?: "card") {
  const url = new URL("/checkout/benefit-result", origin);
  if (via) url.searchParams.set("via", via);
  url.searchParams.set("status", outcome.status);
  url.searchParams.set("message", outcome.message);
  if (outcome.orderNumber) url.searchParams.set("order", outcome.orderNumber);
  if (outcome.companySlug) url.searchParams.set("company", outcome.companySlug);
  if (outcome.eventSlug) url.searchParams.set("event", outcome.eventSlug);
  return url.toString();
}
