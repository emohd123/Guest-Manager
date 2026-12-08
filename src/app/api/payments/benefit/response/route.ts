export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { decryptBenefitPayload, isCaptured } from "@/lib/benefit-gateway";
import { cancelBenefitOrder, completeBenefitOrder } from "@/server/services/benefit-orders";

async function readTransactionData(request: NextRequest) {
  const fromUrl = request.nextUrl.searchParams.get("trandata");
  if (fromUrl) return fromUrl;
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/x-www-form-urlencoded")) return (await request.formData()).get("trandata")?.toString() ?? "";
  if (type.includes("application/json")) {
    const body = await request.json() as { trandata?: unknown };
    return typeof body.trandata === "string" ? body.trandata : "";
  }
  return "";
}

async function handle(request: NextRequest) {
  const origin = request.nextUrl.origin;
  try {
    const trandata = await readTransactionData(request);
    if (!trandata) throw new Error("Missing payment result.");
    const result = decryptBenefitPayload(trandata);
    const orderId = typeof result.udf1 === "string" ? result.udf1 : "";
    if (!orderId) throw new Error("Missing order reference.");
    if (isCaptured(result)) {
      await completeBenefitOrder({ orderId, gatewayResult: result, appBaseUrl: origin });
      // BENEFIT expects exactly REDIRECT=<URL> as acknowledgement when
      // server notifications are enabled. It then returns the buyer there.
      return new NextResponse(`REDIRECT=${origin}/api/payments/benefit/complete?order=${encodeURIComponent(orderId)}&state=success`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
    }
    await cancelBenefitOrder(orderId, String(result.result ?? "Payment failed"));
    return new NextResponse(`REDIRECT=${origin}/api/payments/benefit/complete?order=${encodeURIComponent(orderId)}&state=cancelled`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  } catch (error) {
    console.error("[benefit] payment response failed:", error);
    return new NextResponse(`REDIRECT=${origin}/api/payments/benefit/complete?state=error`, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
  }
}

export const GET = handle;
export const POST = handle;
