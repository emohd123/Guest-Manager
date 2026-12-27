export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextResponse } from "next/server";
import { runChecks } from "@/server/monitor/checks";
import { monitoringOn } from "@/server/monitor/problems";

/**
 * Read every 5 minutes by the outside watcher, which looks for one line per service, such as "resend: fine".
 * Public, so it says only which services are fine, never why. The reasons go to Sentry.
 */
export async function GET() {
  if (!monitoringOn()) return NextResponse.json({ status: "not watched" }, { headers: { "cache-control": "no-store" } });
  const { checkedAt, services } = await runChecks();
  const lines = Object.entries(services).map(([name, state]) => `${name}: ${state}`);
  return new NextResponse(`checked: ${checkedAt}\n${lines.join("\n")}\n`, {
    // The watcher has one line per service but they all read this address, so Vercel answers most of them itself.
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=0, s-maxage=120" },
  });
}
