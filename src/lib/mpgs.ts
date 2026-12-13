import crypto from "crypto";
import { toBenefitAmount } from "@/lib/benefit";

/**
 * Mastercard Gateway (MPGS) Hosted Checkout, used for Visa / Mastercard via
 * eazyPay (Bahrain).
 *
 * Flow:
 *  1. We create a checkout session (INITIATE_CHECKOUT) server to server.
 *  2. /checkout/card-pay loads the gateway's checkout.min.js and redirects the
 *     customer to the hosted payment page.
 *  3. The gateway sends the customer back to our returnUrl with a
 *     `resultIndicator`; we compare it with the session's `successIndicator`
 *     and confirm the payment with RETRIEVE ORDER before issuing tickets.
 *
 * Environment variables:
 *  - MPGS_MERCHANT_ID          merchant id from the gateway (e.g. eazyPay)
 *  - MPGS_API_PASSWORD         Integration API password (Admin > Integration Settings)
 * Optional:
 *  - MPGS_GATEWAY_URL          default https://eazypay.gateway.mastercard.com
 *  - MPGS_API_VERSION          default 100
 *  - MPGS_MERCHANT_NAME        shown on the payment page, default "iTicket"
 */

const DEFAULT_GATEWAY_URL = "https://eazypay.gateway.mastercard.com";

export type MpgsConfig = {
  merchantId: string;
  apiPassword: string;
  gatewayUrl: string;
  apiVersion: string;
  merchantName: string;
};

export function getMpgsConfig(): MpgsConfig | null {
  const merchantId = process.env.MPGS_MERCHANT_ID?.trim();
  const apiPassword = process.env.MPGS_API_PASSWORD?.trim();
  if (!merchantId || !apiPassword) return null;
  return {
    merchantId,
    apiPassword,
    gatewayUrl: (process.env.MPGS_GATEWAY_URL?.trim() || DEFAULT_GATEWAY_URL).replace(/\/+$/, ""),
    apiVersion: process.env.MPGS_API_VERSION?.trim() || "100",
    merchantName: (process.env.MPGS_MERCHANT_NAME?.trim() || "iTicket").slice(0, 40),
  };
}

export function isMpgsConfigured() {
  return getMpgsConfig() !== null;
}

/** Public: the gateway origin the browser loads checkout.min.js from. */
export function getMpgsGatewayUrl() {
  return getMpgsConfig()?.gatewayUrl ?? null;
}

/** Converts the app's stored amount (hundredths) to a BHD string with 3 decimals. */
export function toMpgsAmount(amountInHundredths: number) {
  return toBenefitAmount(amountInHundredths);
}

/** Unique gateway order id: letters and digits only, well under 40 characters. */
export function generateMpgsOrderId() {
  const random = crypto.randomInt(0, 10_000).toString().padStart(4, "0");
  return `IT${Date.now()}${random}`;
}

export function isValidMpgsOrderId(value: string) {
  return /^[A-Za-z0-9_-]{1,40}$/.test(value);
}

function apiBase(config: MpgsConfig) {
  return `${config.gatewayUrl}/api/rest/version/${encodeURIComponent(config.apiVersion)}/merchant/${encodeURIComponent(config.merchantId)}`;
}

function authHeader(config: MpgsConfig) {
  const token = Buffer.from(`merchant.${config.merchantId}:${config.apiPassword}`, "utf8").toString("base64");
  return `Basic ${token}`;
}

type MpgsError = { cause?: string; explanation?: string; field?: string; validationType?: string };

async function callGateway(config: MpgsConfig, path: string, init: { method: "GET" | "POST" | "PUT"; body?: unknown }) {
  const response = await fetch(`${apiBase(config)}${path}`, {
    method: init.method,
    headers: {
      authorization: authHeader(config),
      accept: "application/json",
      ...(init.body ? { "content-type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
  });
  const text = await response.text();
  let json: Record<string, unknown> = {};
  try {
    json = JSON.parse(text) as Record<string, unknown>;
  } catch {
    // non-JSON reply, handled by the caller through `json` being empty
  }
  return { httpStatus: response.status, json, text };
}

export type MpgsInitInput = {
  orderId: string;
  amountInHundredths: number;
  currency: string;
  description: string;
  returnUrl: string;
  cancelUrl: string;
};

export type MpgsInitResult =
  | { ok: true; sessionId: string; successIndicator: string }
  | { ok: false; error: string; errorText: string };

export async function initiateMpgsCheckout(input: MpgsInitInput): Promise<MpgsInitResult> {
  const config = getMpgsConfig();
  if (!config) return { ok: false, error: "NOT_CONFIGURED", errorText: "Card payments are not configured." };

  let reply: Awaited<ReturnType<typeof callGateway>>;
  try {
    reply = await callGateway(config, "/session", {
      method: "POST",
      body: {
        apiOperation: "INITIATE_CHECKOUT",
        checkoutMode: "WEBSITE",
        interaction: {
          operation: "PURCHASE",
          merchant: { name: config.merchantName },
          returnUrl: input.returnUrl,
          cancelUrl: input.cancelUrl,
          displayControl: { billingAddress: "HIDE", shipping: "HIDE" },
        },
        order: {
          id: input.orderId,
          amount: toMpgsAmount(input.amountInHundredths),
          currency: input.currency.toUpperCase(),
          description: input.description.slice(0, 127) || "Tickets",
        },
      },
    });
  } catch (error) {
    console.error("[mpgs] Initiate checkout request failed:", error);
    return { ok: false, error: "NETWORK", errorText: "The card payment gateway could not be reached." };
  }

  const session = reply.json.session as { id?: string } | undefined;
  const successIndicator = reply.json.successIndicator;
  if (reply.json.result === "SUCCESS" && session?.id && typeof successIndicator === "string") {
    return { ok: true, sessionId: session.id, successIndicator };
  }

  const error = (reply.json.error ?? {}) as MpgsError;
  console.error("[mpgs] Initiate checkout rejected:", {
    httpStatus: reply.httpStatus,
    result: reply.json.result,
    cause: error.cause,
    explanation: error.explanation,
    field: error.field,
    validationType: error.validationType,
    raw: Object.keys(reply.json).length ? undefined : reply.text.slice(0, 300),
  });
  return {
    ok: false,
    error: error.cause ?? "INIT_FAILED",
    errorText: error.explanation ?? "The card payment could not be started.",
  };
}

export type MpgsOrderStatus = {
  ok: boolean;
  httpStatus: number;
  result: string;
  status: string;
  amount: string;
  currency: string;
  totalCapturedAmount: string;
  gatewayCode: string;
  acquirerCode: string;
  transactionId: string;
  receipt: string;
  authorizationCode: string;
  errorCause?: string;
  errorExplanation?: string;
};

function str(value: unknown) {
  return value === undefined || value === null ? "" : String(value);
}

export async function retrieveMpgsOrder(orderId: string): Promise<MpgsOrderStatus> {
  const config = getMpgsConfig();
  if (!config) throw new Error("Card payments are not configured.");

  const reply = await callGateway(config, `/order/${encodeURIComponent(orderId)}`, { method: "GET" });
  const json = reply.json;
  const transactions = Array.isArray(json.transaction) ? (json.transaction as Array<Record<string, unknown>>) : [];
  const latest = transactions[transactions.length - 1] ?? {};
  const response = (latest.response ?? {}) as Record<string, unknown>;
  const transaction = (latest.transaction ?? {}) as Record<string, unknown>;
  const error = (json.error ?? {}) as MpgsError;

  return {
    ok: reply.httpStatus >= 200 && reply.httpStatus < 300 && !json.error,
    httpStatus: reply.httpStatus,
    result: str(json.result).toUpperCase(),
    status: str(json.status).toUpperCase(),
    amount: str(json.amount),
    currency: str(json.currency).toUpperCase(),
    totalCapturedAmount: str(json.totalCapturedAmount),
    gatewayCode: str(response.gatewayCode).toUpperCase(),
    acquirerCode: str(response.acquirerCode),
    transactionId: str(transaction.id),
    receipt: str(transaction.receipt),
    authorizationCode: str(transaction.authorizationCode),
    errorCause: error.cause,
    errorExplanation: error.explanation,
  };
}

const GATEWAY_CODE_MESSAGES: Record<string, string> = {
  DECLINED: "The bank declined the card.",
  INSUFFICIENT_FUNDS: "Insufficient funds.",
  EXPIRED_CARD: "The card has expired.",
  DECLINED_DO_NOT_CONTACT: "The bank declined the card.",
  DECLINED_INVALID_PIN: "The PIN was incorrect.",
  DECLINED_PIN_REQUIRED: "The bank requires a PIN for this card.",
  AUTHENTICATION_FAILED: "Card verification (3-D Secure) failed.",
  AUTHENTICATION_IN_PROGRESS: "Card verification was not completed.",
  BLOCKED: "The payment was blocked by the gateway's security checks.",
  CANCELLED: "The payment was cancelled.",
  TIMED_OUT: "The bank did not respond in time. Please try again.",
  ACQUIRER_SYSTEM_ERROR: "The bank is not available right now. Please try again later.",
  SYSTEM_ERROR: "The payment gateway had a problem. Please try again later.",
  REFERRED: "Please contact your bank.",
  NOT_SUPPORTED: "This card is not supported.",
};

export function describeMpgsFailure(gatewayCode: string) {
  return GATEWAY_CODE_MESSAGES[gatewayCode] ?? "The payment was not completed.";
}

/* ------------------------------------------------------------------ */
/* Refunds (REFUND operation on a captured order)                       */
/* ------------------------------------------------------------------ */

export type MpgsRefundResult =
  | { ok: true; transactionId: string; gatewayCode: string; amount: string }
  | { ok: false; code: string; message: string; notEnabled?: boolean };

export async function refundMpgsOrder(input: { orderId: string; amountInHundredths: number; currency: string }): Promise<MpgsRefundResult> {
  const config = getMpgsConfig();
  if (!config) return { ok: false, code: "NOT_CONFIGURED", message: "Card payments are not set up on this website, so the refund cannot be sent." };
  if (!isValidMpgsOrderId(input.orderId)) return { ok: false, code: "NO_REFERENCE", message: "This order has no card payment reference, so the bank cannot refund it." };

  const transactionId = `RF${Date.now()}${crypto.randomInt(0, 1000).toString().padStart(3, "0")}`;
  let reply: Awaited<ReturnType<typeof callGateway>>;
  try {
    reply = await callGateway(config, `/order/${encodeURIComponent(input.orderId)}/transaction/${transactionId}`, {
      method: "PUT",
      body: {
        apiOperation: "REFUND",
        transaction: { amount: toMpgsAmount(input.amountInHundredths), currency: input.currency.toUpperCase() },
      },
    });
  } catch (error) {
    console.error("[mpgs] Refund request failed:", error);
    return { ok: false, code: "NETWORK", message: "The card payment gateway could not be reached. Please try again in a few minutes." };
  }

  const response = (reply.json.response ?? {}) as Record<string, unknown>;
  const gatewayCode = str(response.gatewayCode).toUpperCase();
  const result = str(reply.json.result).toUpperCase();
  if (result === "SUCCESS" && gatewayCode === "APPROVED") {
    return { ok: true, transactionId, gatewayCode, amount: toMpgsAmount(input.amountInHundredths) };
  }

  const error = (reply.json.error ?? {}) as MpgsError;
  const explanation = error.explanation ?? "";
  console.error("[mpgs] Refund rejected:", { httpStatus: reply.httpStatus, result, gatewayCode, cause: error.cause, explanation, field: error.field });
  const notEnabled = /not permitted|not allowed|not enabled|privilege|not supported/i.test(explanation) || reply.httpStatus === 403;
  let message: string;
  if (notEnabled) {
    message = "Refunds are not switched on for your Visa/Mastercard account yet. Ask eazyPay to enable refunds for your merchant and API user.";
  } else if (/exceed|greater than|refundable/i.test(explanation)) {
    message = "The refund is more than the amount that was paid (it may already have been refunded).";
  } else if (gatewayCode) {
    message = `The bank did not accept the refund (${describeMpgsFailure(gatewayCode).replace(/\.$/, "")}).`;
  } else {
    message = explanation ? `The bank did not accept the refund (${explanation}).` : "The bank did not accept the refund.";
  }
  return { ok: false, code: gatewayCode || error.cause || "REFUND_FAILED", message, notEnabled };
}
