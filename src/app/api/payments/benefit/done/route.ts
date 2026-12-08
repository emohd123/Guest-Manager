export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";

/**
 * Landing route for the customer after a BENEFIT merchant notification.
 * BENEFIT forwards the browser here with a form POST (carrying trandata); the
 * result was already recorded server to server, so the body is ignored and
 * the browser is sent on to the result page with a GET.
 */
function handle(request: NextRequest) {
  const url = new URL("/checkout/benefit-result", request.nextUrl.origin);
  for (const key of ["status", "message", "order", "company", "event", "via"]) {
    const value = request.nextUrl.searchParams.get(key);
    if (value) url.searchParams.set(key, value);
  }
  if (!url.searchParams.has("status")) url.searchParams.set("status", "failed");
  return NextResponse.redirect(url, 303);
}

export const GET = handle;
export const POST = handle;
