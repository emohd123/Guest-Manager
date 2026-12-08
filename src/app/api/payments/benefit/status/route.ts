export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { isBenefitConfigured } from "@/lib/benefit";

/** Lets checkout know which payment options (BENEFIT, Stripe card) to offer. */
export async function GET() {
  return NextResponse.json({
    enabled: isBenefitConfigured(),
    stripeEnabled: Boolean(process.env.STRIPE_SECRET_KEY?.trim()),
  });
}
