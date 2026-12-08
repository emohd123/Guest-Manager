export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { failMpgsOrder } from "@/server/payments/mpgs-orders";
import type { PaymentOutcome } from "@/server/payments/fulfil-order";
import { benefitResultUrl, getParam, readBenefitParams } from "../../benefit/params";

/** Mastercard Gateway "cancelUrl": the customer cancelled on the hosted payment page. */
async function handle(request: NextRequest) {
  const params = await readBenefitParams(request);
  const mpgsOrderId = getParam(params, "order");
  const reason = "The payment was cancelled. No money was taken.";
  let outcome: PaymentOutcome = { status: "failed", message: reason };
  try {
    if (mpgsOrderId) outcome = await failMpgsOrder(mpgsOrderId, reason);
  } catch (error) {
    console.error("[mpgs] Could not record cancelled payment:", error);
  }
  return NextResponse.redirect(benefitResultUrl(request.nextUrl.origin, outcome, "card"), 303);
}

export const GET = handle;
export const POST = handle;
