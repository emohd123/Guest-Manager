export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { isBenefitConfigured } from "@/lib/benefit";

/** Lets checkout know whether to offer the BENEFIT option. */
export async function GET() {
  return NextResponse.json({ enabled: isBenefitConfigured() });
}
