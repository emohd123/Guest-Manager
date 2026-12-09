import { createHmac, randomBytes, randomUUID, timingSafeEqual } from "crypto";
import type { NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type GuestListRow = {
  id: string;
  host_id: string;
  share_code: string;
  title: string;
  description: string;
  benefit: string;
  venue: string;
  image_url: string | null;
  starts_at: string | null;
  closes_at: string;
  max_guests: number;
  max_per_person: number;
  audience: "mixed" | "female";
  status: "open" | "closed";
  created_at: string;
  updated_at: string;
};

export const GUEST_LIST_COLUMNS = "id,host_id,share_code,title,description,benefit,venue,image_url,starts_at,closes_at,max_guests,max_per_person,audience,status,created_at,updated_at";

export type GuestListViewer = { userId: string; email: string; name: string; isAdmin: boolean; canHost: boolean };

export const GUEST_LIST_FIELD_KEYS = ["title", "description", "benefit", "venue", "startsAt", "closesAt", "maxGuests", "maxPerPerson", "audience"] as const;

/** Signed-in user from the website cookie or the app's Bearer token, plus their guest list rights. */
export async function getGuestListViewer(request: NextRequest): Promise<GuestListViewer | null> {
  const supabase = await createClient();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: { user } } = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();
  if (!user?.id) return null;
  const admin = createSupabaseAdminClient();
  const [{ data: profile }, { data: host }] = await Promise.all([
    admin.from("users").select("id,company_id,role,dashboard_access,name").eq("id", user.id).maybeSingle(),
    admin.from("guest_list_hosts").select("user_id").eq("user_id", user.id).maybeSingle(),
  ]);
  const access = profile?.dashboard_access ?? (profile?.company_id && (profile.role === "owner" || profile.role === "admin") ? "full" : "none");
  const isAdmin = Boolean(profile?.company_id) && access === "full";
  return {
    userId: user.id,
    email: user.email ?? "",
    name: profile?.name ?? (user.user_metadata?.name as string | undefined) ?? user.email ?? "",
    isAdmin,
    canHost: isAdmin || Boolean(host),
  };
}

export function newShareCode() {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = randomBytes(8);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** Digits-only key used to stop the same phone signing up twice. 8-digit numbers are treated as Bahrain (+973). */
export function phoneKey(phone: string) {
  let digits = phone.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.length === 8) digits = `973${digits}`;
  return digits;
}

export function isValidPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^[+\d\s()-]+$/.test(phone.trim());
}

export function listState(row: Pick<GuestListRow, "status" | "closes_at" | "max_guests">, count: number) {
  if (row.status === "closed") return "closed" as const;
  if (Date.parse(row.closes_at) <= Date.now()) return "closed" as const;
  if (count >= row.max_guests) return "full" as const;
  return "open" as const;
}

export async function countEntries(listIds: string[]) {
  const counts = new Map<string, number>();
  if (listIds.length === 0) return counts;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("guest_list_entries").select("guest_list_id").in("guest_list_id", listIds);
  for (const row of data ?? []) counts.set(row.guest_list_id, (counts.get(row.guest_list_id) ?? 0) + 1);
  return counts;
}

export function publicGuestList(row: GuestListRow, count: number) {
  return {
    code: row.share_code,
    title: row.title,
    description: row.description,
    benefit: row.benefit,
    venue: row.venue,
    imageUrl: row.image_url,
    startsAt: row.starts_at,
    closesAt: row.closes_at,
    maxGuests: row.max_guests,
    maxPerPerson: row.max_per_person,
    audience: row.audience ?? "mixed",
    spotsLeft: Math.max(0, row.max_guests - count),
    state: listState(row, count),
  };
}

export function hostGuestList(row: GuestListRow, count: number) {
  return { id: row.id, ...publicGuestList(row, count), status: row.status, guestCount: count, createdAt: row.created_at };
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export async function uploadGuestListImage(listId: string, file: File) {
  const ext = IMAGE_TYPES[file.type];
  if (!ext) throw new Error("The picture must be a JPG, PNG or WEBP image.");
  if (file.size > 8 * 1024 * 1024) throw new Error("The picture must be 8 MB or smaller.");
  const admin = createSupabaseAdminClient();
  const path = `guest-lists/${listId}/${randomUUID()}.${ext}`;
  const { error } = await admin.storage.from("events").upload(path, await file.arrayBuffer(), { contentType: file.type, upsert: false });
  if (error) throw new Error(error.message);
  return admin.storage.from("events").getPublicUrl(path).data.publicUrl;
}

type FieldInput = { title?: unknown; description?: unknown; benefit?: unknown; venue?: unknown; startsAt?: unknown; closesAt?: unknown; maxGuests?: unknown; maxPerPerson?: unknown; audience?: unknown };

/** Validates host form fields. `partial` allows leaving fields out when editing. */
export function readGuestListFields(input: FieldInput, partial = false) {
  const out: Record<string, unknown> = {};
  const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : undefined);
  const title = text(input.title, 160);
  if (title !== undefined) out.title = title;
  if (!partial && !title) throw new Error("Please add an event name.");
  if (title === "") throw new Error("Please add an event name.");
  const description = text(input.description, 4000); if (description !== undefined) out.description = description;
  const benefit = text(input.benefit, 240); if (benefit !== undefined) out.benefit = benefit;
  const venue = text(input.venue, 160); if (venue !== undefined) out.venue = venue;
  if (input.startsAt !== undefined) {
    const value = text(input.startsAt, 40);
    if (value) { const date = new Date(value); if (Number.isNaN(date.getTime())) throw new Error("The event date is not valid."); out.starts_at = date.toISOString(); }
    else out.starts_at = null;
  }
  if (input.closesAt !== undefined || !partial) {
    const date = new Date(text(input.closesAt, 40) ?? "");
    if (Number.isNaN(date.getTime())) throw new Error("Please choose when the guest list closes.");
    out.closes_at = date.toISOString();
  }
  if (input.maxGuests !== undefined || !partial) {
    const max = Number(input.maxGuests);
    if (!Number.isInteger(max) || max < 1 || max > 10000) throw new Error("The max number of guests must be between 1 and 10,000.");
    out.max_guests = max;
  }
  if (input.maxPerPerson !== undefined || !partial) {
    const per = input.maxPerPerson === undefined || input.maxPerPerson === "" ? 5 : Number(input.maxPerPerson);
    if (!Number.isInteger(per) || per < 1 || per > 50) throw new Error("Names per person must be between 1 and 50.");
    out.max_per_person = per;
  }
  if (input.audience !== undefined || !partial) {
    const audience = input.audience === undefined || input.audience === "" ? "mixed" : input.audience;
    if (audience !== "mixed" && audience !== "female") throw new Error("Choose Mixed or Ladies only.");
    out.audience = audience;
  }
  return out;
}

export function csvCell(value: string) {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function exportSecret() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("Server is not configured.");
  return `guest-list-export:${key}`;
}

/** Short-lived download token so the app can open the CSV in the phone's browser without a website session. */
export function signExportToken(listId: string, ttlSeconds = 300) {
  const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
  const sig = createHmac("sha256", exportSecret()).update(`${listId}.${exp}`).digest("base64url");
  return `${exp}.${sig}`;
}

export function verifyExportToken(listId: string, token: string) {
  const [expText, sig] = token.split(".");
  const exp = Number(expText);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000 || !sig) return false;
  const expected = createHmac("sha256", exportSecret()).update(`${listId}.${exp}`).digest("base64url");
  const a = Buffer.from(sig); const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
