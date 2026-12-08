import { createHmac } from "node:crypto";

/** Server-side BenefitPay status verification; never send the secret to clients. */
export function benefitPaySignature(parameters: Record<string, string>, secret: string): string {
  const canonical = Object.keys(parameters).sort().map((key) => `${key}=${JSON.stringify(parameters[key])}`).join(",");
  return createHmac("sha256", secret).update(canonical, "utf8").digest("base64");
}

export type BenefitPayExpected = { merchantId: string; reference: string; amountFils: number; currency: "BHD" };
export type BenefitPayStatus = "confirmed" | "failed" | "pending";

export function validateBenefitPayStatus(body: unknown, expected: BenefitPayExpected): BenefitPayStatus {
  if (!body || typeof body !== "object") return "pending";
  const envelope = body as { meta?: { status?: unknown }; response?: Record<string, unknown> };
  if (String(envelope.meta?.status ?? "").toUpperCase() !== "OK" || !envelope.response) return "pending";
  const response = envelope.response;
  const status = String(response.status ?? "").toLowerCase();
  if (status !== "success" && status !== "failed") return "pending";
  if (String(response.reference_number ?? "") !== expected.reference) return "pending";
  const currency = String(response.currency ?? "").toUpperCase();
  if (currency !== expected.currency && currency !== "048") return "pending";
  const amount = String(response.amount ?? "");
  if (!/^\d+(?:\.\d{1,3})?$/.test(amount)) return "pending";
  const [whole, decimals = ""] = amount.split(".");
  const fils = Number(whole) * 1000 + Number(decimals.padEnd(3, "0"));
  if (!Number.isSafeInteger(fils) || fils !== expected.amountFils) return "pending";
  // The documented response does not include a merchant ID. It is bound to
  // the signed request, not accepted from the browser or mobile callback.
  return status === "success" ? "confirmed" : "failed";
}

export async function checkBenefitPayStatus(expected: BenefitPayExpected, config: { baseUrl: string; clientId: string; secret: string }, fetcher: typeof fetch = fetch): Promise<BenefitPayStatus> {
  if (!expected.merchantId || !expected.reference || !config.clientId || !config.secret || !Number.isSafeInteger(expected.amountFils) || expected.amountFils <= 0) throw new Error("Invalid BenefitPay verification configuration.");
  const base = new URL(config.baseUrl);
  if (base.protocol !== "https:" || !["www.test-benefitpay.bh", "www.benefitpay.bh"].includes(base.hostname) || base.username || base.password || base.port) throw new Error("Invalid BenefitPay verification endpoint.");
  const params = { merchant_id: expected.merchantId, reference_id: expected.reference };
  const endpoint = new URL("/web/v1/merchant/transaction/check-status", base);
  const result = await fetcher(endpoint, { method: "POST", headers: { "Content-Type": "application/json", "X-CLIENT-ID": config.clientId, "X-FOO-Signature-Type": "KEYVAL", "X-FOO-Signature": benefitPaySignature(params, config.secret) }, body: JSON.stringify(params), cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
  if (!result.ok) return "pending";
  return validateBenefitPayStatus(await result.json().catch(() => null), expected);
}
