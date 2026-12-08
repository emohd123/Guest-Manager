export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { failBenefitOrder, type BenefitOutcome } from "@/server/payments/benefit-orders";
import { benefitResultUrl, getParam, readBenefitParams } from "../params";

/** BENEFIT "errorURL": receives paymentid, Error, ErrorText, trackid and amt in plain text. */
async function handle(request: NextRequest) {
  const params = await readBenefitParams(request);
  const trackId = getParam(params, "trackid");
  const errorCode = getParam(params, "Error");
  const errorText = getParam(params, "ErrorText");
  if (errorCode || errorText) console.warn("[benefit] Gateway error:", { trackId, errorCode, errorText });

  const reason = "The payment was not completed. No money was taken.";
  let outcome: BenefitOutcome = { status: "failed", message: reason };
  try {
    if (trackId) outcome = await failBenefitOrder(trackId, reason, [errorCode, errorText].filter(Boolean).join(" "));
  } catch (error) {
    console.error("[benefit] Could not record failed payment:", error);
  }
  return NextResponse.redirect(benefitResultUrl(request.nextUrl.origin, outcome), 303);
}

export const POST = handle;
export const GET = handle;
