export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { sendContactMessage } from "@/lib/contact-email";

const schema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().email().max(200),
  phone: z.string().trim().max(40).optional().default(""),
  company: z.string().trim().max(160).optional().default(""),
  message: z.string().trim().min(5).max(5000),
  service: z.string().trim().max(80).optional().default(""),
  website: z.string().optional().default(""), // hidden field: bots fill it, people don't
});

// Small per-server limit so the form can't be used to flood the inbox.
const recent = new Map<string, number[]>();
function tooMany(ip: string) {
  const now = Date.now();
  const list = (recent.get(ip) ?? []).filter((time) => now - time < 10 * 60 * 1000);
  list.push(now);
  recent.set(ip, list);
  if (recent.size > 5000) recent.clear();
  return list.length > 5;
}

/** Contact form: emails the message to the iTicket inbox with Reply-To set to the sender. */
export async function POST(request: NextRequest) {
  const parsed = schema.safeParse(await request.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ error: "Please fill in your name, a valid email and your message." }, { status: 400 });
  }
  const data = parsed.data;
  if (data.website) return NextResponse.json({ ok: true });

  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (tooMany(ip)) {
    return NextResponse.json({ error: "You've sent several messages already. Please try again in a few minutes." }, { status: 429 });
  }

  try {
    await sendContactMessage({ name: data.name, email: data.email, phone: data.phone || undefined, company: data.company || undefined, service: data.service || undefined, message: data.message });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[contact] send failed", error);
    return NextResponse.json({ error: "We couldn't send your message right now. Please email or call us instead." }, { status: 502 });
  }
}
