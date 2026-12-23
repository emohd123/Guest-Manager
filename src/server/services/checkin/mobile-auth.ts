import { NextRequest } from "next/server";
import { and, eq, isNull } from "drizzle-orm";
import { createClient } from "@supabase/supabase-js";
import { getDb } from "@/server/db";
import { devices } from "@/server/db/schema";
import { verifyDeviceToken, type DeviceTokenClaims } from "./crypto";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { loadStaffAccess, staffCanUseEvent, type StaffAccess } from "@/server/auth/staff-access";

type Db = ReturnType<typeof getDb>;

export type StaffAuth = StaffAccess & { kind: "staff" };

export type DeviceAuth = {
  kind: "device";
  claims: DeviceTokenClaims;
};

export type MobileAuth = StaffAuth | DeviceAuth;

export function getBearerToken(request: NextRequest) {
  const header = request.headers.get("authorization") ?? "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  return header.slice(7).trim();
}

export async function validateDeviceToken(db: Db, token: string) {
  const claims = verifyDeviceToken(token);
  if (!claims) return null;

  const [device] = await db
    .select({ id: devices.id })
    .from(devices)
    .where(
      and(
        eq(devices.id, claims.sub),
        eq(devices.eventId, claims.eventId),
        eq(devices.companyId, claims.companyId),
        isNull(devices.archivedAt)
      )
    )
    .limit(1);

  return device ? claims : null;
}

/** Signed-in accounts with dashboard access. Check `staffCanUseEvent` before showing an event. */
export async function validateStaffToken(token: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon) return null;

  const supabase = createClient(url, anon);
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return null;

  return loadStaffAccess(data.user.id);
}

export async function authenticateMobileRequest(db: Db, request: NextRequest, eventId: string): Promise<MobileAuth> {
  const token = getBearerToken(request);
  if (!token) throw new Error("Missing bearer token");

  const deviceClaims = await validateDeviceToken(db, token);
  if (deviceClaims) {
    return { kind: "device", claims: deviceClaims };
  }

  const staff = await validateStaffToken(token);
  if (staff && (await staffCanUseEvent(staff, eventId))) {
    return { kind: "staff", ...staff };
  }

  throw new Error("Invalid authentication token");
}

/** Serverless-safe authentication for the critical scan endpoint. */
export async function authenticateMobileScanRequest(request: NextRequest, eventId: string): Promise<MobileAuth> {
  const token = getBearerToken(request);
  if (!token) throw new Error("Missing bearer token");
  const supabase = createSupabaseAdminClient();

  const claims = verifyDeviceToken(token);
  if (claims) {
    const { data: device, error } = await supabase
      .from("devices")
      .select("id")
      .eq("id", claims.sub)
      .eq("event_id", claims.eventId)
      .eq("company_id", claims.companyId)
      .is("archived_at", null)
      .maybeSingle();
    if (!error && device) return { kind: "device", claims };
  }

  const { data: authData, error: authError } = await supabase.auth.getUser(token);
  if (!authError && authData.user) {
    const staff = await loadStaffAccess(authData.user.id);
    if (staff && (await staffCanUseEvent(staff, eventId))) return { kind: "staff", ...staff };
  }

  throw new Error("Invalid authentication token");
}

