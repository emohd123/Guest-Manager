export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { isMpgsConfigured } from "@/lib/mpgs";
import { completeMpgsPayment } from "@/server/payments/mpgs-orders";
import type { PaymentOutcome } from "@/server/payments/fulfil-order";
import { benefitResultUrl, getParam, readBenefitParams } from "../../benefit/params";

/**
 * Mastercard Gateway "returnUrl". The customer's browser lands here after the
 * hosted payment page with `resultIndicator`; `order` is our own query param.
 */
async function handle(request: NextRequest) {
  const params = await readBenefitParams(request);
  const mpgsOrderId = getParam(params, "order");
  const resultIndicator = getParam(params, "resultIndicator");
  let outcome: PaymentOutcome;

  if (!isMpgsConfigured()) {
    outcome = { status: "failed", message: "Card payments are not available right now." };
  } else if (!mpgsOrderId) {
    outcome = { status: "not_found", message: "We could not find this order." };
  } else {
    try {
      outcome = await completeMpgsPayment(mpgsOrderId, resultIndicator, process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin);
    } catch (error) {
      console.error("[mpgs] Could not process gateway return:", error);
      outcome = { status: "failed", message: "We could not confirm the payment. If money was taken, please contact us." };
    }
  }

  return NextResponse.redirect(benefitResultUrl(request.nextUrl.origin, outcome, "card"), 303);
}

export const GET = handle;
export const POST = handle;
