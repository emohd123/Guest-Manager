import { NextResponse } from "next/server";
import { getDb } from "@/server/db";
import { sentEmails } from "@/server/db/schema";
import { eq, sql } from "drizzle-orm";
import { Resend } from "resend";

export async function POST(req: Request) {
  try {
    // Only Resend knows this secret. Without it anyone could send false "delivered" or "bounced" news.
    const secret = process.env.RESEND_WEBHOOK_SECRET?.trim();
    if (!secret) return NextResponse.json({ error: "Webhook is not configured" }, { status: 503 });
    const body = await req.text();
    let payload: { type?: string; data?: { email_id?: string; reason?: string } };
    try {
      payload = new Resend(process.env.RESEND_API_KEY || "not-needed-to-verify").webhooks.verify({
        payload: body,
        headers: {
          id: req.headers.get("svix-id") ?? "",
          timestamp: req.headers.get("svix-timestamp") ?? "",
          signature: req.headers.get("svix-signature") ?? "",
        },
        webhookSecret: secret,
      }) as typeof payload;
    } catch {
      return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
    }

    const { type, data } = payload;
    const resendId = data?.email_id;

    if (!resendId) {
      return NextResponse.json({ error: "No email ID" }, { status: 400 });
    }

    const db = getDb();

    switch (type) {
      case "email.delivered":
        await db.update(sentEmails)
          .set({ state: "Delivered", updatedAt: new Date() })
          .where(eq(sentEmails.resendId, resendId));
        break;
      case "email.bounced":
        await db.update(sentEmails)
          .set({ 
            state: "Bounced", 
            reason: data.reason || "Bounced",
            updatedAt: new Date() 
          })
          .where(eq(sentEmails.resendId, resendId));
        break;
      case "email.opened":
        await db.update(sentEmails)
          .set({ 
            status: "Opened",
            openCount: sql`${sentEmails.openCount} + 1`,
            updatedAt: new Date() 
          })
          .where(eq(sentEmails.resendId, resendId));
        break;
      case "email.clicked":
        await db.update(sentEmails)
          .set({ 
            status: "Clicked",
            clickCount: sql`${sentEmails.clickCount} + 1`,
            updatedAt: new Date() 
          })
          .where(eq(sentEmails.resendId, resendId));
        break;
      case "email.complained":
        await db.update(sentEmails)
          .set({ 
            state: "Spam Complaint",
            updatedAt: new Date() 
          })
          .where(eq(sentEmails.resendId, resendId));
        break;
    }

    return NextResponse.json({ received: true }, { status: 200 });

  } catch (err: any) {
    console.error("Resend webhook error:", err.message);
    return NextResponse.json({ error: "Webhook Error" }, { status: 400 });
  }
}
