export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getBenefitConfig, parseBenefitTrandata } from "@/lib/benefit";
import { completeBenefitPayment, failBenefitOrder, type BenefitOutcome } from "@/server/payments/benefit-orders";
import { benefitDoneUrl, benefitResultUrl, getParam, readBenefitParams } from "../params";

/**
 * BENEFIT "responseURL". The gateway sends the encrypted result here.
 * - Merchant Notification ON: this is a server-to-server call and BENEFIT
 *   expects a plain-text body "REDIRECT=<url>" telling it where to send the
 *   customer next.
 * - Merchant Notification OFF: the customer's browser lands here, so we
 *   redirect it to the result page ourselves.
 */
async function handle(request: NextRequest) {
  const origin = request.nextUrl.origin;
  const config = getBenefitConfig();
  const params = await readBenefitParams(request);
  const trandata = getParam(params, "trandata");
  let outcome: BenefitOutcome;

  if (!config) {
    outcome = { status: "failed", message: "BENEFIT payments are not available right now." };
  } else if (!trandata) {
    const trackId = getParam(params, "trackid");
    const paymentId = getParam(params, "paymentid");
    const reason = "The payment was not completed. No money was taken.";
    const detail = [getParam(params, "Error"), getParam(params, "ErrorText")].filter(Boolean).join(" ");
    console.warn("[benefit] Response URL without trandata:", { method: request.method, keys: [...new Set([...params.keys()])], trackId, paymentId, detail });
    outcome = trackId || paymentId ? await failBenefitOrder(trackId, reason, detail, paymentId) : { status: "failed", message: reason };
  } else {
    try {
      const payment = parseBenefitTrandata(trandata);
      outcome = await completeBenefitPayment(payment, process.env.NEXT_PUBLIC_APP_URL ?? origin);
    } catch (error) {
      console.error("[benefit] Could not process gateway response:", error);
      outcome = { status: "failed", message: "We could not confirm the payment. If money was taken, please contact us." };
    }
  }

  if (config?.merchantNotification && request.method === "POST") {
    return new NextResponse(`REDIRECT=${benefitDoneUrl(origin, outcome)}`, {
      status: 200,
      headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" },
    });
  }
  return NextResponse.redirect(benefitResultUrl(origin, outcome), 303);
}

export const POST = handle;
export const GET = handle;
