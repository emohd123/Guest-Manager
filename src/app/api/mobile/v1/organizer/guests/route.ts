import { randomBytes } from "crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { getDb } from "@/server/db";
import { events, guests, tickets, ticketTypes } from "@/server/db/schema";

export const dynamic = "force-dynamic";
const inputSchema = z.object({ eventId: z.string().uuid(), name: z.string().trim().min(1).max(255), email: z.string().trim().email().max(255).transform(v => v.toLowerCase()), phone: z.string().trim().min(1).max(50) });

export async function POST(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const auth = await createClient();
  const { data: { user }, error: authError } = await auth.auth.getUser(token);
  if (authError || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid event, name, email and mobile number." }, { status: 400 });
  const admin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await admin.from("users").select("company_id,customer_company_id,dashboard_access").eq("id", user.id).maybeSingle();
  if (profileError) return NextResponse.json({ error: "Unable to verify access." }, { status: 500 });
  if (!profile?.company_id || !profile.customer_company_id || profile.dashboard_access !== "limited") return NextResponse.json({ error: "Organiser access required." }, { status: 403 });
  const { eventId, name, email, phone } = parsed.data;
  try {
    const result = await getDb().transaction(async tx => {
      // Serialize issuance for the same event; this avoids duplicate tickets on retries.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${eventId}, 0))`);
      const [event] = await tx.select({ id: events.id, status: events.status }).from(events).where(and(eq(events.id, eventId), eq(events.companyId, profile.company_id), eq(events.customerCompanyId, profile.customer_company_id), isNull(events.deletedAt))).limit(1);
      if (!event) return "forbidden" as const;
      if (event.status === "cancelled" || event.status === "completed") return "closed" as const;
      const existing = await tx.select({ id: tickets.id }).from(tickets).where(and(eq(tickets.eventId, eventId), eq(tickets.companyId, profile.company_id), sql`lower(${tickets.attendeeEmail}) = ${email}`, eq(tickets.status, "valid"))).limit(1);
      if (existing.length) return "duplicate" as const;
      let [type] = await tx.select({ id: ticketTypes.id }).from(ticketTypes).where(and(eq(ticketTypes.eventId, eventId), eq(ticketTypes.companyId, profile.company_id), eq(ticketTypes.name, "Organiser Guest Pass"), eq(ticketTypes.status, "archived"))).limit(1);
      if (!type) [type] = await tx.insert(ticketTypes).values({ eventId, companyId: profile.company_id, name: "Organiser Guest Pass", description: "Complimentary organiser-issued admission", price: 0, currency: "BHD", status: "archived" }).returning({ id: ticketTypes.id });
      const [guest] = await tx.insert(guests).values({ eventId, companyId: profile.company_id, firstName: name, email, phone, status: "confirmed", rsvpStatus: "accepted", source: "organizer" }).returning({ id: guests.id });
      await tx.insert(tickets).values({ eventId, companyId: profile.company_id, ticketTypeId: type.id, guestId: guest.id, barcode: `TKT-${randomBytes(16).toString("hex").toUpperCase()}`, barcodeType: "qr", status: "valid", attendeeName: name, attendeeEmail: email, metadata: { complimentary: true, issuedBy: user.id } });
      return "created" as const;
    });
    if (result === "forbidden") return NextResponse.json({ error: "You cannot access this event." }, { status: 403 });
    if (result === "closed") return NextResponse.json({ error: "This event is closed." }, { status: 409 });
    if (result === "duplicate") return NextResponse.json({ error: "A valid ticket already exists for this email and event." }, { status: 409 });
    return NextResponse.json({ success: true }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to issue the ticket. Please try again." }, { status: 500 });
  }
}
