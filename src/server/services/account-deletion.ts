import { eq, sql } from "drizzle-orm";
import { getDb } from "@/server/db";
import { users, visitorNotifications } from "@/server/db/schema";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

export type AccountDeletionResult =
  | { ok: true }
  | { ok: false; status: number; code: "organizer_account" | "delete_failed"; error: string };

/**
 * Deletes a buyer (visitor) account: the Supabase auth user plus the data that
 * hangs off it (cascades remove notification devices, guest-list hosts/members
 * and private-event grants). Order and ticket records are kept for accounting.
 *
 * Organizer/staff accounts (anyone with a public.users row) are refused here:
 * they own company data and must be closed through support.
 */
export async function deleteBuyerAccount(user: { id: string; email?: string | null }): Promise<AccountDeletionResult> {
  const db = getDb();
  const [profile] = await db.select({ id: users.id }).from(users).where(eq(users.id, user.id)).limit(1);
  if (profile) {
    return {
      ok: false,
      status: 409,
      code: "organizer_account",
      error: "This is an organizer account. Please contact support@iticket.info to close it.",
    };
  }

  try {
    if (user.email) {
      await db
        .delete(visitorNotifications)
        .where(sql`lower(${visitorNotifications.recipientEmail}) = lower(${user.email})`);
    }
    const admin = createSupabaseAdminClient();
    const { error } = await admin.auth.admin.deleteUser(user.id);
    if (error) throw error;
    return { ok: true };
  } catch (error) {
    console.error("[account-deletion] failed", error);
    return { ok: false, status: 503, code: "delete_failed", error: "Could not delete the account right now. Please try again or email support@iticket.info." };
  }
}
