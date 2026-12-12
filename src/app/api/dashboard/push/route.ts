export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { ensureAppUserForAuthUser } from "@/server/auth/app-user";
import { createEventNotifications } from "@/server/actions/createEventNotifications";
import { sendExpoPush } from "@/server/services/expo-push";

/** Phones that have not checked in for 90 days are treated as gone. */
const freshSince = () => new Date(Date.now() - 90 * 86400000).toISOString();
const PLATFORM_COMPANY_SLUG = "iticket";

type Caller = { companyId: string; platform: boolean };

/** Full-access dashboard users only. "Everyone" sends are kept to the iTicket company itself. */
async function caller(): Promise<Caller | Response> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Please sign in again." }, { status: 401 });
  const dbUser = await ensureAppUserForAuthUser(supabase, user);
  if (!dbUser?.companyId || dbUser.dashboardAccess !== "full")
    return Response.json({ error: "Full dashboard access is required to send notifications." }, { status: 403 });
  const admin = createSupabaseAdminClient();
  const { data: company } = await admin.from("companies").select("slug").eq("id", dbUser.companyId).maybeSingle();
  return { companyId: dbUser.companyId, platform: company?.slug === PLATFORM_COMPANY_SLUG };
}

async function countPhones(newEventsOnly: boolean) {
  const admin = createSupabaseAdminClient();
  let query = admin
    .from("notification_devices")
    .select("id", { count: "exact", head: true })
    .eq("enabled", true)
    .gt("updated_at", freshSince());
  if (newEventsOnly) query = query.eq("new_events", true);
  const { count, error } = await query;
  if (error) throw new Error("Could not count app phones.");
  return count ?? 0;
}

export async function GET() {
  try {
    const who = await caller();
    if (who instanceof Response) return who;
    const [phones, newEventPhones] = await Promise.all([countPhones(false), countPhones(true)]);
    return Response.json({ canSendToEveryone: who.platform, phones, newEventPhones });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

const schema = z
  .object({
    audience: z.enum(["everyone", "event"]),
    eventId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(100),
    body: z.string().trim().min(1).max(500),
    /** Optional event page to open when the notification is tapped ("everyone" sends). */
    linkEventId: z.string().uuid().optional().or(z.literal("")),
  })
  .strict();

export async function POST(request: NextRequest) {
  try {
    const who = await caller();
    if (who instanceof Response) return who;
    const parsed = schema.safeParse(await request.json());
    if (!parsed.success)
      return Response.json({ error: parsed.error.issues[0]?.message ?? "Please check the form." }, { status: 400 });
    const input = parsed.data;
    const admin = createSupabaseAdminClient();

    if (input.audience === "event") {
      if (!input.eventId) return Response.json({ error: "Choose an event." }, { status: 400 });
      const { data: event, error } = await admin
        .from("events")
        .select("id,status")
        .eq("id", input.eventId)
        .eq("company_id", who.companyId)
        .is("deleted_at", null)
        .maybeSingle();
      if (error) throw new Error("Could not load the event.");
      if (!event) return Response.json({ error: "Event not found." }, { status: 404 });
      if (event.status !== "published")
        return Response.json({ error: "Publish the event first. Notifications only go out for published events." }, { status: 400 });
      const result = await createEventNotifications({
        eventId: input.eventId,
        title: input.title,
        body: input.body,
        type: "event_update",
      });
      if (!result) return Response.json({ error: "The notification could not be sent. Please try again." }, { status: 503 });
      return Response.json({ success: true, sent: result.pushAccepted, failed: result.pushFailed, people: result.stored });
    }

    if (!who.platform)
      return Response.json({ error: "Only the iTicket team can send to everyone." }, { status: 403 });
    let url = "/";
    if (input.linkEventId) {
      const { data: linked } = await admin
        .from("events")
        .select("slug,status,companies(slug)")
        .eq("id", input.linkEventId)
        .is("deleted_at", null)
        .maybeSingle();
      const company = Array.isArray(linked?.companies) ? linked?.companies[0] : linked?.companies;
      if (!linked || linked.status !== "published" || !linked.slug || !company?.slug)
        return Response.json({ error: "The event to open must be published." }, { status: 400 });
      url = `/e/${encodeURIComponent(company.slug)}/${encodeURIComponent(linked.slug)}`;
    }
    const fresh = freshSince();
    const tokens: string[] = [];
    for (let page = 0; ; page++) {
      const { data, error } = await admin
        .from("notification_devices")
        .select("token")
        .eq("enabled", true)
        .gt("updated_at", fresh)
        .order("id")
        .range(page * 1000, page * 1000 + 999);
      if (error) throw new Error("Could not load app phones.");
      tokens.push(...(data ?? []).map((row) => row.token as string));
      if (!data || data.length < 1000) break;
    }
    if (tokens.length === 0)
      return Response.json({ success: true, sent: 0, failed: 0, people: 0 });
    const result = await sendExpoPush(
      [...new Set(tokens)].map((to) => ({
        to,
        title: input.title,
        body: input.body,
        data: { type: "announcement", url },
      })),
    );
    if (result.invalidTokens.length)
      await admin.from("notification_devices").update({ enabled: false }).in("token", result.invalidTokens);
    return Response.json({ success: true, sent: result.accepted, failed: result.failed, people: tokens.length });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}
