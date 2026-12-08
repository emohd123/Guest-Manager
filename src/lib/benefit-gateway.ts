import crypto from "crypto";

const IV = "PGKEYENCDECIVSPC";
const TEST_HOST = "https://test.benefit-gateway.bh/payment/API/hosted.htm";
const LIVE_HOST = "https://www.benefit-gateway.bh/payment/API/hosted.htm";

type GatewayConfig = {
  tranportalId: string;
  tranportalPassword: string;
  resourceKey: string;
  endpoint: string;
};

export type BenefitGatewayResult = Record<string, unknown>;

/**
 * BENEFIT's gateway uses AES-256-CBC over an URL-encoded JSON array. Keep all
 * credentials server-only: this module must never be imported by a client
 * component or exposed as a NEXT_PUBLIC_ value.
 */
function config(): GatewayConfig | null {
  if (process.env.BENEFIT_GATEWAY_ENABLED !== "true") return null;

  const tranportalId = process.env.BENEFIT_GATEWAY_TRANPORTAL_ID?.trim();
  const tranportalPassword = process.env.BENEFIT_GATEWAY_TRANPORTAL_PASSWORD?.trim();
  const resourceKey = process.env.BENEFIT_GATEWAY_RESOURCE_KEY?.trim();
  if (!tranportalId || !tranportalPassword || !resourceKey) return null;
  if (Buffer.byteLength(resourceKey, "utf8") !== 32) {
    throw new Error("BENEFIT_GATEWAY_RESOURCE_KEY must be exactly 32 UTF-8 bytes.");
  }

  const live = process.env.BENEFIT_GATEWAY_MODE === "live";
  return {
    tranportalId,
    tranportalPassword,
    resourceKey,
    endpoint: live ? LIVE_HOST : TEST_HOST,
  };
}

export function isBenefitGatewayEnabled() {
  return config() !== null;
}

function encrypt(value: string, resourceKey: string) {
  const cipher = crypto.createCipheriv("aes-256-cbc", Buffer.from(resourceKey, "utf8"), Buffer.from(IV, "utf8"));
  return Buffer.concat([cipher.update(encodeURIComponent(value), "utf8"), cipher.final()]).toString("hex").toUpperCase();
}

export function decryptBenefitPayload(trandata: string) {
  const gateway = config();
  if (!gateway) throw new Error("BENEFIT gateway is not configured.");
  if (!/^[0-9a-f]+$/i.test(trandata) || trandata.length % 2 !== 0) {
    throw new Error("Invalid BENEFIT gateway payload.");
  }
  const decipher = crypto.createDecipheriv("aes-256-cbc", Buffer.from(gateway.resourceKey, "utf8"), Buffer.from(IV, "utf8"));
  const encoded = Buffer.concat([decipher.update(Buffer.from(trandata, "hex")), decipher.final()]).toString("utf8");
  const decoded = decodeURIComponent(encoded);
  const parsed = JSON.parse(decoded);
  const result = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!result || typeof result !== "object") throw new Error("Invalid BENEFIT gateway response.");
  return result as BenefitGatewayResult;
}

function amountInBhd(amountInHundredths: number) {
  return (amountInHundredths / 100).toFixed(3);
}

export async function createBenefitHostedCheckout(input: {
  amountInHundredths: number;
  orderId: string;
  trackId: string;
  origin: string;
  companyId: string;
  eventId: string;
}) {
  const gateway = config();
  if (!gateway) throw new Error("BENEFIT gateway is not configured.");
  if (!Number.isSafeInteger(input.amountInHundredths) || input.amountInHundredths <= 0) {
    throw new Error("Invalid payment amount.");
  }

  const transaction = [{
    amt: amountInBhd(input.amountInHundredths),
    action: "1",
    password: gateway.tranportalPassword,
    id: gateway.tranportalId,
    currencycode: "048",
    trackId: input.trackId,
    // The gateway returns UDF values unchanged. They bind a payment result to
    // the server-created order; the callback still independently verifies it.
    udf1: input.orderId,
    udf2: input.companyId,
    udf3: input.eventId,
    udf4: "",
    udf5: "",
    responseURL: `${input.origin}/api/payments/benefit/response`,
    errorURL: `${input.origin}/api/payments/benefit/error`,
  }];

  const response = await fetch(gateway.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify([{ id: gateway.tranportalId, trandata: encrypt(JSON.stringify(transaction), gateway.resourceKey) }]),
    cache: "no-store",
  });
  const raw = await response.text();
  let body: Array<{ status?: string | number; result?: string; error?: string; errorText?: string }>;
  try { body = JSON.parse(raw); } catch { throw new Error("BENEFIT gateway returned an unreadable response."); }
  const result = body[0];
  if (!response.ok || String(result?.status) !== "1" || !result?.result) {
    throw new Error(result?.errorText || result?.error || "BENEFIT gateway could not start this payment.");
  }

  const separator = result.result.indexOf(":");
  const paymentId = separator > 0 ? result.result.slice(0, separator) : "";
  const paymentUrl = separator > 0 ? result.result.slice(separator + 1) : result.result;
  const url = new URL(paymentUrl);
  if (url.protocol !== "https:" || !["test.benefit-gateway.bh", "www.benefit-gateway.bh"].includes(url.hostname)) {
    throw new Error("BENEFIT gateway returned an unexpected payment destination.");
  }
  if (paymentId && !url.searchParams.has("PaymentID")) url.searchParams.set("PaymentID", paymentId);
  return { checkoutUrl: url.toString(), paymentId };
}

export function isCaptured(result: BenefitGatewayResult) {
  return String(result.result ?? "").toUpperCase() === "CAPTURED";
}
