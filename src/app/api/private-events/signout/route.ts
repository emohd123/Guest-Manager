import { NextRequest, NextResponse } from "next/server";
import { privateEventAccessCookie } from "@/server/services/private-event-access";
import { clearNotificationIdentity } from "@/server/services/notification-devices";

export async function POST(request: NextRequest) {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) return NextResponse.json({ error: "Invalid origin." }, { status: 403 });
  try { await clearNotificationIdentity(request, "conference"); }
  catch { return NextResponse.json({ error: "Could not disconnect conference alerts. Please retry." }, { status: 503 }); }
  const response = NextResponse.json({ success: true });
  response.cookies.set(privateEventAccessCookie.name, "", { ...privateEventAccessCookie.options, maxAge: 0 });
  return response;
}
