export const dynamic = "force-dynamic";

import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { areaOf } from "@/lib/problem-text";
import { clientIp, withinLimit } from "@/server/rate-limit";
import { monitoringOn, recordProblem } from "@/server/monitor/problems";

const text = (max: number) => z.string().trim().transform((value) => value.slice(0, max));
const schema = z.object({
  source: z.enum(["website", "app"]),
  /** crash: the screen broke. server: our server answered with a fault. error: something else in the code. */
  kind: z.enum(["crash", "server", "error"]),
  title: text(300).pipe(z.string().min(1)),
  detail: text(4000).optional(),
  page: text(200).optional(),
  version: text(60).optional(),
  device: text(120).optional(),
});

/** Problems seen on a visitor's screen, in the browser or the app. Open to everyone, so it is limited and trusted little. */
export async function POST(request: NextRequest) {
  const done = new NextResponse(null, { status: 204 });
  if (!monitoringOn()) return done;
  if (Number(request.headers.get("content-length") ?? 0) > 20_000) return done;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Not a problem report" }, { status: 400 });
  // Many phones share one internet address in Bahrain, so the limit is generous.
  if (!(await withinLimit("monitor-report", clientIp(request), 60, 600)) || !(await withinLimit("monitor-report-all", "all", 1000, 3600))) return done;
  const { source, kind, title, detail, page, version, device } = parsed.data;
  const area = areaOf(page ?? "");
  after(() => recordProblem({
    source, area, title, detail,
    context: { page: page?.split("?")[0], version, device },
    // One odd phone isn't worth an email. A broken screen or a server fault hits more people soon.
    level: kind === "error" ? "minor" : kind === "crash" && area === "payment" ? "urgent" : "normal",
  }));
  return done;
}
