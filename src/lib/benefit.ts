import crypto from "crypto";
import { ProxyAgent, fetch as undiciFetch } from "undici";

/**
 * BENEFIT Payment Gateway (Bahrain) — bank hosted REST integration.
 *
 * Flow (see "BENEFIT Payment Gateway - Integration Guide v1.4", chapter 4):
 *  1. We POST an AES encrypted `trandata` payload to the hosted endpoint.
 *  2. BENEFIT answers (in plain JSON) with a payment id and payment page URL.
 *  3. The customer is redirected there and enters card + PIN.
 *  4. BENEFIT sends the encrypted result back to our response URL.
 *
 * Environment variables (credentials come from the acquiring bank):
 *  - BENEFIT_GATEWAY_ENABLED              "true" shows BENEFIT at checkout
 *  - BENEFIT_GATEWAY_TRANPORTAL_ID
 *  - BENEFIT_GATEWAY_TRANPORTAL_PASSWORD
 *  - BENEFIT_GATEWAY_RESOURCE_KEY         terminal resource key used for AES
 *  - BENEFIT_GATEWAY_MODE                 "test" (default) or "live"/"production"
 * Optional:
 *  - BENEFIT_GATEWAY_ENDPOINT             override the hosted endpoint URL
 *  - BENEFIT_GATEWAY_MERCHANT_NOTIFICATION  "true" when the bank enabled
 *                                         Merchant Notification on the terminal
 *  - BENEFIT_PROXY_URL                    http(s)://user:pass@host:port of a
 *                                         fixed-IP proxy. BENEFIT only accepts
 *                                         calls from allow-listed IPs, and our
 *                                         host's outgoing IPs change, so the
 *                                         server calls to BENEFIT go through it.
 *  - FIXIE_URL                            used when BENEFIT_PROXY_URL is not set
 *                                         (Fixie integration)
 */

const AES_IV = "PGKEYENCDECIVSPC";
const BHD_CURRENCY_CODE = "048";

const ENDPOINTS = {
  test: "https://test.benefit-gateway.bh/payment/API/hosted.htm",
  live: "https://www.benefit-gateway.bh/payment/API/hosted.htm",
} as const;

export type BenefitConfig = {
  tranportalId: string;
  tranportalPassword: string;
  resourceKey: string;
  endpoint: string;
  environment: "test" | "live";
  merchantNotification: boolean;
};

function isTruthy(value: string | undefined) {
  return ["true", "1", "yes", "on"].includes(value?.trim().toLowerCase() ?? "");
}

let proxyAgent: { url: string; agent: ProxyAgent } | null = null;

/**
 * fetch for server calls to BENEFIT: through BENEFIT_PROXY_URL (fixed IP) when
 * set, otherwise a normal fetch. Only BENEFIT calls use the proxy.
 */
export async function benefitFetch(url: string, init: { method: string; headers: Record<string, string>; body: string }) {
  const proxyUrl = (process.env.BENEFIT_PROXY_URL || process.env.FIXIE_URL)?.trim();
  if (!proxyUrl) {
    const response = await fetch(url, { ...init, cache: "no-store" });
    return { status: response.status, text: await response.text() };
  }
  if (!proxyAgent || proxyAgent.url !== proxyUrl) {
    proxyAgent = { url: proxyUrl, agent: new ProxyAgent(proxyUrl) };
  }
  const response = await undiciFetch(url, { ...init, dispatcher: proxyAgent.agent });
  return { status: response.status, text: await response.text() };
}

export function getBenefitConfig(): BenefitConfig | null {
  if (!isTruthy(process.env.BENEFIT_GATEWAY_ENABLED)) return null;
  const tranportalId = process.env.BENEFIT_GATEWAY_TRANPORTAL_ID?.trim();
  const tranportalPassword = process.env.BENEFIT_GATEWAY_TRANPORTAL_PASSWORD?.trim();
  const resourceKey = process.env.BENEFIT_GATEWAY_RESOURCE_KEY?.trim();
  if (!tranportalId || !tranportalPassword || !resourceKey) return null;

  const mode = process.env.BENEFIT_GATEWAY_MODE?.trim().toLowerCase() ?? "";
  const environment = ["live", "prod", "production"].includes(mode) ? "live" : "test";
  return {
    tranportalId,
    tranportalPassword,
    resourceKey,
    environment,
    endpoint: process.env.BENEFIT_GATEWAY_ENDPOINT?.trim() || ENDPOINTS[environment],
    merchantNotification: isTruthy(process.env.BENEFIT_GATEWAY_MERCHANT_NOTIFICATION),
  };
}

export function isBenefitConfigured() {
  return getBenefitConfig() !== null;
}

/** Mirrors java.net.URLEncoder, which is what the gateway expects. */
function javaUrlEncode(value: string) {
  return encodeURIComponent(value)
    .replace(/[!'()~]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
    .replace(/%20/g, "+");
}

function javaUrlDecode(value: string) {
  return decodeURIComponent(value.replace(/\+/g, " "));
}

function cipherName(key: Buffer) {
  if (![16, 24, 32].includes(key.length)) {
    throw new Error("BENEFIT_GATEWAY_RESOURCE_KEY must be 16, 24 or 32 characters long.");
  }
  return `aes-${key.length * 8}-cbc`;
}

export function benefitEncrypt(plainText: string, resourceKey: string) {
  const key = Buffer.from(resourceKey, "utf8");
  const cipher = crypto.createCipheriv(cipherName(key), key, Buffer.from(AES_IV, "utf8"));
  const encrypted = Buffer.concat([cipher.update(javaUrlEncode(plainText), "utf8"), cipher.final()]);
  return encrypted.toString("hex").toUpperCase();
}

export function benefitDecrypt(encryptedHex: string, resourceKey: string) {
  const key = Buffer.from(resourceKey, "utf8");
  const decipher = crypto.createDecipheriv(cipherName(key), key, Buffer.from(AES_IV, "utf8"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(encryptedHex.trim(), "hex")),
    decipher.final(),
  ]).toString("utf8");
  return javaUrlDecode(decrypted);
}

/** Converts the app's stored amount (hundredths) to a BHD string with 3 decimals. */
export function toBenefitAmount(amountInHundredths: number) {
  const fils = Math.round(amountInHundredths * 10);
  return (fils / 1000).toFixed(3);
}

/** BENEFIT requires a numeric, unique merchant track id. */
export function generateBenefitTrackId() {
  const random = crypto.randomInt(0, 10_000).toString().padStart(4, "0");
  return `${Date.now()}${random}`;
}

export type BenefitInitInput = {
  trackId: string;
  amountInHundredths: number;
  responseUrl: string;
  errorUrl: string;
  udf2?: string;
  udf3?: string;
  udf4?: string;
  udf5?: string;
};

export type BenefitInitResult =
  | { ok: true; paymentId: string; paymentUrl: string }
  | { ok: false; error: string; errorText: string };

export async function startBenefitPayment(input: BenefitInitInput): Promise<BenefitInitResult> {
  const config = getBenefitConfig();
  if (!config) {
    return { ok: false, error: "NOT_CONFIGURED", errorText: "BENEFIT payments are not configured." };
  }

  const plain = JSON.stringify([
    {
      amt: toBenefitAmount(input.amountInHundredths),
      action: "1",
      password: config.tranportalPassword,
      id: config.tranportalId,
      currencycode: BHD_CURRENCY_CODE,
      cardType: "D",
      trackId: input.trackId,
      udf1: "",
      udf2: input.udf2 ?? "",
      udf3: input.udf3 ?? "",
      udf4: input.udf4 ?? "",
      udf5: input.udf5 ?? "",
      responseURL: input.responseUrl,
      errorURL: input.errorUrl,
    },
  ]);

  const body = JSON.stringify([
    { id: config.tranportalId, trandata: benefitEncrypt(plain, config.resourceKey) },
  ]);

  const response = await benefitFetch(config.endpoint, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json" },
    body,
  });

  const text = response.text;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    console.error("[benefit] Unexpected init response:", response.status, text.slice(0, 500));
    return { ok: false, error: "BAD_RESPONSE", errorText: "The payment gateway did not respond correctly." };
  }

  const first = (Array.isArray(parsed) ? parsed[0] : parsed) as
    | { status?: string | number; result?: string | null; error?: string | null; errorText?: string | null }
    | undefined;

  if (String(first?.status) === "1" && typeof first?.result === "string") {
    const result = first.result.trim();
    if (/^https?:\/\//i.test(result)) {
      const paymentId = new URL(result).searchParams.get("PaymentID") ?? new URL(result).searchParams.get("paymentid") ?? "";
      return { ok: true, paymentId, paymentUrl: result };
    }
    const separator = result.indexOf(":");
    const paymentId = result.slice(0, separator).trim();
    const pageUrl = result.slice(separator + 1).trim();
    if (separator > 0 && paymentId && pageUrl) {
      const joiner = pageUrl.includes("?") ? "&" : "?";
      return { ok: true, paymentId, paymentUrl: `${pageUrl}${joiner}PaymentID=${encodeURIComponent(paymentId)}` };
    }
  }

  console.error("[benefit] Payment init rejected:", { httpStatus: response.status, error: first?.error, errorText: first?.errorText, raw: text.slice(0, 500) });
  return {
    ok: false,
    error: first?.error ?? "INIT_FAILED",
    errorText: first?.errorText ?? "The payment could not be started.",
  };
}

export type BenefitPaymentResult = {
  result: string;
  paymentId: string;
  trackId: string;
  amt: string;
  transId: string;
  ref: string;
  authRespCode: string;
  authCode: string;
  raw: Record<string, unknown>;
};

/** Decrypts the `trandata` BENEFIT sends to the response URL. */
export function parseBenefitTrandata(trandata: string): BenefitPaymentResult {
  const config = getBenefitConfig();
  if (!config) throw new Error("BENEFIT payments are not configured.");

  const parsed = JSON.parse(benefitDecrypt(trandata, config.resourceKey)) as unknown;
  const raw = ((Array.isArray(parsed) ? parsed[0] : parsed) ?? {}) as Record<string, unknown>;
  const pick = (...keys: string[]) => {
    for (const key of keys) {
      const value = raw[key];
      if (value !== undefined && value !== null && String(value) !== "") return String(value);
    }
    return "";
  };

  return {
    result: pick("result").toUpperCase(),
    paymentId: pick("paymentId", "paymentid"),
    trackId: pick("trackId", "trackid"),
    amt: pick("amt"),
    transId: pick("transId", "tranid", "tranId"),
    ref: pick("ref"),
    authRespCode: pick("authRespCode"),
    authCode: pick("authCode", "auth"),
    raw,
  };
}

const DECLINE_MESSAGES: Record<string, string> = {
  "05": "The bank declined the card.",
  "14": "The card number is not valid.",
  "33": "The card has expired.",
  "36": "The card is restricted.",
  "38": "Too many wrong PIN attempts.",
  "51": "Insufficient funds.",
  "54": "The card has expired.",
  "55": "The PIN was incorrect.",
  "61": "The amount exceeds the card's limit.",
  "62": "The card is restricted.",
  "65": "The card's daily usage limit was reached.",
  "75": "Too many wrong PIN attempts.",
  "76": "This account cannot be used for online payments.",
  "78": "Please contact your bank.",
  "91": "Your bank is not available right now. Please try again later.",
};

export function describeBenefitFailure(result: string, authRespCode?: string) {
  if (result === "DENIED BY RISK") return "The payment was blocked by the bank's security checks.";
  if (result === "CANCELED" || result === "CANCELLED") return "The payment was cancelled.";
  if (authRespCode && DECLINE_MESSAGES[authRespCode]) return DECLINE_MESSAGES[authRespCode];
  return "The payment was not completed.";
}
