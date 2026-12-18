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
  venue_instagram: string;
  venue_map_url: string;
  by_name: string;
  image_url: string | null;
  video_url: string | null;
  starts_at: string | null;
  closes_at: string;
  max_guests: number | null;
  max_female: number | null;
  max_male: number | null;
  max_per_person: number;
  audience: "mixed" | "female";
  status: "open" | "closed";
  access_mode: "open" | "code";
  access_code: string;
  created_at: string;
  updated_at: string;
};

export const GUEST_LIST_COLUMNS = "id,host_id,share_code,title,description,benefit,venue,venue_instagram,venue_map_url,by_name,image_url,video_url,starts_at,closes_at,max_guests,max_female,max_male,max_per_person,audience,status,access_mode,access_code,created_at,updated_at";

export type GuestListViewer = { userId: string; email: string; name: string; isAdmin: boolean; canHost: boolean };

export const GUEST_LIST_FIELD_KEYS = ["title", "description", "benefit", "venue", "venueInstagram", "venueMapUrl", "byName", "startsAt", "closesAt", "maxGuests", "maxFemale", "maxMale", "maxPerPerson", "audience", "accessMode", "accessCode"] as const;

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

/** Short access code like "VIP7K2" that a host can give to their customers. */
export function newAccessCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join("");
}

export function normalizeAccessCode(value: unknown) {
  return typeof value === "string" ? value.trim().toUpperCase().replace(/\s+/g, "").slice(0, 32) : "";
}

/** True when the list is open to everyone, or the given code matches the host's code. */
export function accessCodeMatches(row: Pick<GuestListRow, "access_mode" | "access_code">, code: unknown) {
  if (row.access_mode !== "code") return true;
  const given = Buffer.from(normalizeAccessCode(code));
  const expected = Buffer.from(normalizeAccessCode(row.access_code));
  return given.length > 0 && given.length === expected.length && timingSafeEqual(given, expected);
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

export type GuestCounts = { total: number; female: number; male: number };
type LimitRow = Pick<GuestListRow, "max_guests" | "max_female" | "max_male" | "audience">;

const leftOf = (max: number | null | undefined, used: number) => (max === null || max === undefined ? null : Math.max(0, max - used));

/** Spots left overall and per gender; null means unlimited. */
export function spotsLeft(row: LimitRow, counts: GuestCounts) {
  const total = leftOf(row.max_guests, counts.total);
  const cap = (value: number | null) => (value === null ? total : total === null ? value : Math.min(value, total));
  const female = cap(leftOf(row.max_female, counts.female));
  const male = row.audience === "female" ? 0 : cap(leftOf(row.max_male, counts.male));
  const any = female === null || male === null ? total : Math.min(total ?? Infinity, female + male);
  return { total: any, female, male };
}

export function listState(row: Pick<GuestListRow, "status" | "closes_at"> & Partial<LimitRow>, counts: GuestCounts | null) {
  if (row.status === "closed") return "closed" as const;
  if (Date.parse(row.closes_at) <= Date.now()) return "closed" as const;
  if (counts && spotsLeft({ max_guests: row.max_guests ?? null, max_female: row.max_female ?? null, max_male: row.max_male ?? null, audience: row.audience ?? "mixed" }, counts).total === 0) return "full" as const;
  return "open" as const;
}

export async function countEntries(listIds: string[]) {
  const counts = new Map<string, GuestCounts>();
  if (listIds.length === 0) return counts;
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("guest_list_entries").select("guest_list_id,gender").in("guest_list_id", listIds);
  for (const row of data ?? []) {
    const current = counts.get(row.guest_list_id) ?? { total: 0, female: 0, male: 0 };
    current.total += 1;
    if (row.gender === "female") current.female += 1;
    if (row.gender === "male") current.male += 1;
    counts.set(row.guest_list_id, current);
  }
  return counts;
}

/** What older apps see as "spots left" when a list has no overall limit. */
export const UNLIMITED_SPOTS = 999;

export const NO_GUESTS: GuestCounts = { total: 0, female: 0, male: 0 };

export function publicGuestList(row: GuestListRow, counts: GuestCounts) {
  const left = spotsLeft(row, counts);
  return {
    accessMode: row.access_mode ?? "open",
    locked: false,
    code: row.share_code,
    title: row.title,
    description: row.description,
    benefit: row.benefit,
    venue: row.venue,
    venueInstagram: row.venue_instagram ?? "",
    venueMapUrl: row.venue_map_url ?? "",
    byName: row.by_name ?? "",
    imageUrl: row.image_url,
    videoUrl: row.video_url ?? null,
    startsAt: row.starts_at,
    closesAt: row.closes_at,
    maxGuests: row.max_guests,
    maxFemale: row.max_female,
    maxMale: row.audience === "female" ? 0 : row.max_male,
    maxPerPerson: row.max_per_person,
    audience: row.audience ?? "mixed",
    // Older app versions do math with spotsLeft, so it is always a number;
    // spotsUnlimited tells newer clients there is no overall limit.
    spotsLeft: left.total ?? UNLIMITED_SPOTS,
    spotsUnlimited: left.total === null,
    femaleLeft: left.female,
    maleLeft: left.male,
    state: listState(row, counts),
  };
}

/**
 * What visitors without the access code see: the picture, name and dates only.
 * Number fields stay numbers so older app versions don't break.
 */
export function lockedGuestList(row: GuestListRow, counts: GuestCounts) {
  const state = listState(row, counts);
  return {
    accessMode: "code" as const,
    locked: true,
    code: row.share_code,
    title: row.title,
    description: "",
    benefit: "",
    venue: "",
    venueInstagram: "",
    venueMapUrl: "",
    // Shown on the card even when locked, like the name and dates.
    byName: row.by_name ?? "",
    imageUrl: row.image_url,
    // The video is part of the details, so it stays hidden until the code is entered.
    videoUrl: null,
    startsAt: row.starts_at,
    closesAt: row.closes_at,
    maxGuests: null,
    maxFemale: null,
    maxMale: null,
    maxPerPerson: 1,
    audience: row.audience ?? "mixed",
    spotsLeft: UNLIMITED_SPOTS,
    spotsUnlimited: true,
    femaleLeft: null,
    maleLeft: null,
    state,
  };
}

/** Public view: full details when the list is open or the code is right, otherwise the locked teaser. */
export function visitorGuestList(row: GuestListRow, counts: GuestCounts, unlocked: boolean) {
  return unlocked || row.access_mode !== "code" ? publicGuestList(row, counts) : lockedGuestList(row, counts);
}

export function hostGuestList(row: GuestListRow, counts: GuestCounts) {
  return { id: row.id, ...publicGuestList(row, counts), accessCode: row.access_code ?? "", status: row.status, guestCount: counts.total, femaleCount: counts.female, maleCount: counts.male, createdAt: row.created_at };
}

export const VIDEO_TYPES: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/x-m4v": "m4v" };
/** Supabase's free plan allows files up to 50 MB. */
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024;

/** Storage path for a new guest list video. Videos go straight from the phone or browser to storage (too big for the API). */
export function newGuestListVideoPath(listId: string, type: string, size: number) {
  const ext = VIDEO_TYPES[type.toLowerCase()];
  if (!ext) throw new Error("The video must be an MP4, MOV or WEBM file.");
  if (!Number.isFinite(size) || size <= 0) throw new Error("The video file is empty.");
  if (size > VIDEO_MAX_BYTES) throw new Error("The video must be 50 MB or smaller. Try a shorter clip.");
  return `guest-lists/${listId}/video-${randomUUID()}.${ext}`;
}

/** True when the path is a video this list's upload link created. */
export function isGuestListVideoPath(listId: string, path: string) {
  return new RegExp(`^guest-lists/${listId}/video-[0-9a-f-]{36}\\.(mp4|mov|webm|m4v)$`, "i").test(path);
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

type FieldInput = { title?: unknown; description?: unknown; benefit?: unknown; venue?: unknown; venueInstagram?: unknown; venueMapUrl?: unknown; byName?: unknown; startsAt?: unknown; closesAt?: unknown; maxGuests?: unknown; maxFemale?: unknown; maxMale?: unknown; maxPerPerson?: unknown; audience?: unknown; accessMode?: unknown; accessCode?: unknown };

/** "@club", "club" or an instagram.com link -> https://www.instagram.com/club/ ("" clears it). */
export function normalizeInstagram(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  let handle = raw;
  const link = raw.match(/^(?:https?:\/\/)?(?:www\.|m\.)?(?:instagram\.com|instagr\.am)\/([^/?#\s]+)/i);
  if (link) handle = link[1];
  handle = handle.replace(/^@/, "");
  if (!/^[A-Za-z0-9._]{1,30}$/.test(handle)) throw new Error("Please enter the place's Instagram name (like @placename) or its Instagram link.");
  return `https://www.instagram.com/${handle}/`;
}

const GOOGLE = "google\\.(?:com|co)(?:\\.[a-z]{2})?|google\\.[a-z]{2}";
const MAP_HOSTS = new RegExp(`^(?:maps\\.app\\.goo\\.gl|goo\\.gl|maps\\.(?:${GOOGLE})|(?:www\\.)?(?:${GOOGLE}))$`, "i");

/** Only Google Maps links are accepted, so guests are never sent somewhere unexpected. */
export function normalizeMapUrl(value: string) {
  const raw = value.trim();
  if (!raw) return "";
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch { throw new Error("Please paste the Google Maps link of the place."); }
  const host = url.hostname.toLowerCase();
  const googleSite = /^(?:www\.)?google\./.test(host);
  if (!MAP_HOSTS.test(host) || (googleSite && !url.pathname.startsWith("/maps")) || (host === "goo.gl" && !url.pathname.startsWith("/maps"))) {
    throw new Error("Please paste the Google Maps link of the place (from Share > Copy link in Google Maps).");
  }
  url.protocol = "https:";
  return url.toString();
}

/** "" or "unlimited" -> null (no limit), otherwise a whole number 0..10000. */
function readLimit(value: unknown, label: string) {
  if (value === null || value === "" || value === "unlimited") return null;
  const max = Number(value);
  if (!Number.isInteger(max) || max < 0 || max > 10000) throw new Error(`${label} must be between 0 and 10,000, or Unlimited.`);
  return max;
}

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
  const instagram = text(input.venueInstagram, 300); if (instagram !== undefined) out.venue_instagram = normalizeInstagram(instagram);
  const mapUrl = text(input.venueMapUrl, 600); if (mapUrl !== undefined) out.venue_map_url = normalizeMapUrl(mapUrl);
  const byName = text(input.byName, 80); if (byName !== undefined) out.by_name = byName;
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
  const audience = input.audience === undefined ? undefined : input.audience === "" ? "mixed" : input.audience;
  if (input.maxFemale !== undefined || input.maxMale !== undefined) {
    // New form: a limit for ladies and one for men, each can be Unlimited.
    const female = readLimit(input.maxFemale, "The number of ladies");
    const male = audience === "female" ? 0 : readLimit(input.maxMale, "The number of men");
    if (female === 0 && (male === 0 || audience === "female")) throw new Error("Please allow at least 1 guest.");
    out.max_female = female;
    out.max_male = male;
    out.max_guests = female === null || male === null ? null : female + male;
  } else if (!partial) {
    // Older app versions send one total.
    const max = readLimit(input.maxGuests, "The max number of guests");
    if (max === 0) throw new Error("Please allow at least 1 guest.");
    out.max_guests = max;
    out.max_female = null;
    out.max_male = audience === "female" ? 0 : null;
  }
  if (input.maxPerPerson !== undefined || !partial) {
    const per = input.maxPerPerson === undefined || input.maxPerPerson === "" ? 5 : Number(input.maxPerPerson);
    if (!Number.isInteger(per) || per < 1 || per > 50) throw new Error("Names per person must be between 1 and 50.");
    out.max_per_person = per;
  }
  if (audience !== undefined || !partial) {
    const value = audience ?? "mixed";
    if (value !== "mixed" && value !== "female") throw new Error("Choose Mixed or Ladies only.");
    out.audience = value;
  }
  if (input.accessMode !== undefined || input.accessCode !== undefined || !partial) {
    const mode = input.accessMode === "code" ? "code" : input.accessMode === undefined && partial ? undefined : "open";
    const code = normalizeAccessCode(input.accessCode);
    if (mode !== undefined) out.access_mode = mode;
    if (mode === "code" || (mode === undefined && input.accessCode !== undefined)) {
      if (!/^[A-Z0-9-]{3,20}$/.test(code)) throw new Error("The access code must be 3 to 20 letters or numbers.");
      out.access_code = code;
    } else if (mode === "open") out.access_code = "";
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
