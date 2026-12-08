export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { isBenefitConfigured } from "@/lib/benefit";
import { isMpgsConfigured } from "@/lib/mpgs";

/** Lets checkout know which payment options (BENEFIT, Visa / Mastercard, Stripe card) to offer. */
export async function GET() {
  return NextResponse.json({
    enabled: isBenefitConfigured(),
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
    mpgsEnabled: isMpgsConfigured(),
  });
}
