export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

// The gateway sends browser errors here. We intentionally do not trust error
// query parameters as payment proof; only the encrypted response endpoint can
// complete an order.
export async function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/api/payments/benefit/complete?state=cancelled", request.url));
}

export async function POST(request: NextRequest) {
  return GET(request);
}
