export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { getBenefitConfig, parseBenefitTrandata } from "@/lib/benefit";
import { completeBenefitPayment, failBenefitOrder, type BenefitOutcome } from "@/server/payments/benefit-orders";
import { benefitResultUrl, getParam, readBenefitParams } from "../params";

/**
 * BENEFIT "errorURL". Receives either the encrypted `trandata` (with the real
 * result, e.g. NOT CAPTURED for a declined card) or plain paymentid, Error,
 * ErrorText, trackid and amt. The track id can be missing, so the payment id
 * is used to find the order too.
 */
async function handle(request: NextRequest) {
  const params = await readBenefitParams(request);
  const trackId = getParam(params, "trackid");
  const paymentId = getParam(params, "paymentid");
  const errorCode = getParam(params, "Error");
  const errorText = getParam(params, "ErrorText");
  const trandata = getParam(params, "trandata");
  console.warn("[benefit] Error URL:", { method: request.method, keys: [...new Set([...params.keys()])], trackId, paymentId, errorCode, errorText, hasTrandata: Boolean(trandata) });

  const reason = "The payment was not completed. No money was taken.";
  let outcome: BenefitOutcome = { status: "failed", message: reason };
  try {
    const config = getBenefitConfig();
    if (trandata && config) {
      const payment = parseBenefitTrandata(trandata);
      outcome = await completeBenefitPayment(payment, process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin);
    } else if (trackId || paymentId) {
      outcome = await failBenefitOrder(trackId, reason, [errorCode, errorText].filter(Boolean).join(" "), paymentId);
    }
  } catch (error) {
    console.error("[benefit] Could not record failed payment:", error);
  }
  return NextResponse.redirect(benefitResultUrl(request.nextUrl.origin, outcome), 303);
}

export const POST = handle;
export const GET = handle;
