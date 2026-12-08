export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { getDb } from "@/server/db";
import { orders } from "@/server/db/schema";

function eventPath(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return "/";
  const benefit = (metadata as Record<string, unknown>).benefit;
  if (!benefit || typeof benefit !== "object") return "/";
  const path = (benefit as Record<string, unknown>).eventPath;
  return typeof path === "string" && path.startsWith("/e/") && !path.startsWith("//") ? path : "/";
}

export async function GET(request: NextRequest) {
  const orderId = request.nextUrl.searchParams.get("order");
  let state = request.nextUrl.searchParams.get("state") === "success" ? "success" : "cancelled";
  let destination = "/";
  if (orderId) {
    const rows = await getDb().select({ metadata: orders.metadata, status: orders.status }).from(orders).where(eq(orders.id, orderId)).limit(1).catch(() => []);
    if (rows[0]) {
      destination = eventPath(rows[0].metadata);
      // A URL alone must not tell the buyer their purchase succeeded.
      if (rows[0].status !== "completed") state = state === "success" ? "pending" : "cancelled";
    }
  }
  const url = new URL(destination, request.url);
  url.searchParams.set("benefit", state);
  return NextResponse.redirect(url);
}
