export const dynamic = "force-dynamic";

import { NextRequest } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { ensureAppUserForAuthUser } from "@/server/auth/app-user";
import { createEventNotifications } from "@/server/actions/createEventNotifications";
import { pushTextFor, sendExpoPush } from "@/server/services/expo-push";

/** Phones that have not checked in for 90 days are treated as gone. */
const freshSince = () => new Date(Date.now() - 90 * 86400000).toISOString();
const PLATFORM_COMPANY_SLUG = "iticket";

/** Only pictures stored in our own Supabase storage bucket can be attached. */
function isOwnStorageUrl(value: string) {
  try {
    const url = new URL(value);
    const base = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "");
    return url.protocol === "https:" && url.host === base.host && url.pathname.startsWith("/storage/v1/object/public/events/");
  } catch {
    return false;
  }
}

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
    audience: z.enum(["everyone", "event", "test"]),
    /** Test send: emails or mobile numbers, separated by commas or new lines. */
    testRecipients: z.string().max(2000).optional(),
    eventId: z.string().uuid().optional(),
    title: z.string().trim().min(1).max(100),
    body: z.string().trim().min(1).max(500),
    /** Arabic versions for phones whose app is in Arabic (optional; English is used otherwise). */
    titleAr: z.string().trim().max(100).optional().or(z.literal("")),
    bodyAr: z.string().trim().max(500).optional().or(z.literal("")),
    /** Optional event page to open when the notification is tapped ("everyone" sends). */
    linkEventId: z.string().uuid().optional().or(z.literal("")),
    /** Optional picture, uploaded to this site's own storage first. */
    imageUrl: z.string().url().max(1000).optional().or(z.literal("")),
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
    const image = input.imageUrl || undefined;
    if (image && !isOwnStorageUrl(image))
      return Response.json({ error: "Upload the picture with the Upload picture button." }, { status: 400 });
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
        titleAr: input.titleAr || null,
        bodyAr: input.bodyAr || null,
        type: "event_update",
        image,
      });
      if (!result) return Response.json({ error: "The notification could not be sent. Please try again." }, { status: 503 });
      return Response.json({ success: true, sent: result.pushAccepted, failed: result.pushFailed, people: result.stored });
    }

    if (!who.platform)
      return Response.json({ error: input.audience === "test" ? "Only the iTicket team can send test notifications." : "Only the iTicket team can send to everyone." }, { status: 403 });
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
    if (input.audience === "test") {
      const entries = (input.testRecipients ?? "")
        .split(/[\n,;]+/)
        .map((item) => item.trim())
        .filter(Boolean);
      if (!entries.length) return Response.json({ error: "Type at least one email or mobile number." }, { status: 400 });
      if (entries.length > 10) return Response.json({ error: "Test with up to 10 accounts at a time." }, { status: 400 });
      const { userIds, emails, unknown } = await findTestAccounts(entries);
      const devices = await testDevices(userIds, emails);
      if (!devices.size)
        return Response.json({ success: true, sent: 0, failed: 0, people: 0, unknown, noPhone: entries.filter((entry) => !unknown.includes(entry)) });
      const result = await sendExpoPush(
        [...devices].map(([to, locale]) => ({ to, ...pushTextFor(locale, input), image, data: { type: "announcement", url } })),
      );
      if (result.invalidTokens.length)
        await admin.from("notification_devices").update({ enabled: false }).in("token", result.invalidTokens);
      return Response.json({ success: true, sent: result.accepted, failed: result.failed, people: devices.size, unknown });
    }
    const fresh = freshSince();
    const tokens = new Map<string, string | null>();
    for (let page = 0; ; page++) {
      const { data, error } = await admin
        .from("notification_devices")
        .select("token,locale")
        .eq("enabled", true)
        .gt("updated_at", fresh)
        .order("id")
        .range(page * 1000, page * 1000 + 999);
      if (error) throw new Error("Could not load app phones.");
      for (const row of data ?? []) tokens.set(row.token as string, (row.locale as string | null) ?? null);
      if (!data || data.length < 1000) break;
    }
    if (tokens.size === 0)
      return Response.json({ success: true, sent: 0, failed: 0, people: 0 });
    const result = await sendExpoPush(
      [...tokens].map(([to, locale]) => ({
        to,
        ...pushTextFor(locale, input),
        image,
        data: { type: "announcement", url },
      })),
    );
    if (result.invalidTokens.length)
      await admin.from("notification_devices").update({ enabled: false }).in("token", result.invalidTokens);
    return Response.json({ success: true, sent: result.accepted, failed: result.failed, people: tokens.size });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "Failed" }, { status: 500 });
  }
}

const digits = (value: string) => value.replace(/\D/g, "");
/** Same number when the last 8 digits match (Bahrain numbers, with or without +973). */
const sameMobile = (a: string, b: string) => {
  const x = digits(a);
  const y = digits(b);
  return x.length >= 8 && y.length >= 8 && x.slice(-8) === y.slice(-8);
};

/** Turns typed emails / mobile numbers into account ids and emails. */
async function findTestAccounts(entries: string[]) {
  const admin = createSupabaseAdminClient();
  const emails = new Set<string>();
  const userIds = new Set<string>();
  const unknown: string[] = [];
  const mobiles = entries.filter((entry) => !entry.includes("@"));
  for (const entry of entries) if (entry.includes("@")) emails.add(entry.toLowerCase());
  if (mobiles.length) {
    const found = new Set<string>();
    for (let page = 1; page <= 20; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) throw new Error("Could not look up accounts by mobile number.");
      for (const user of data.users) {
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const numbers = [meta.mobile, meta.phone, user.phone].filter((value): value is string => typeof value === "string" && !!value);
        for (const mobile of mobiles)
          if (numbers.some((number) => sameMobile(number, mobile))) {
            found.add(mobile);
            userIds.add(user.id);
            if (user.email) emails.add(user.email.toLowerCase());
          }
      }
      if (data.users.length < 1000) break;
    }
    unknown.push(...mobiles.filter((mobile) => !found.has(mobile)));
  }
  return { userIds: [...userIds], emails: [...emails], unknown };
}

async function testDevices(userIds: string[], emails: string[]) {
  const admin = createSupabaseAdminClient();
  const tokens = new Map<string, string | null>();
  const fresh = freshSince();
  if (emails.length) {
    const { data, error } = await admin.from("notification_devices").select("token,locale").eq("enabled", true).gt("updated_at", fresh).in("recipient_email", emails);
    if (error) throw new Error("Could not load test phones.");
    for (const row of data ?? []) tokens.set(row.token as string, (row.locale as string | null) ?? null);
  }
  if (userIds.length) {
    const { data, error } = await admin.from("notification_devices").select("token,locale").eq("enabled", true).gt("updated_at", fresh).in("user_id", userIds);
    if (error) throw new Error("Could not load test phones.");
    for (const row of data ?? []) tokens.set(row.token as string, (row.locale as string | null) ?? null);
  }
  return tokens;
}
