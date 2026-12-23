import crypto from "crypto";
import type { User } from "@supabase/supabase-js";
import { matchEmail } from "@/server/email-match";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { sendReceiveEmailCode } from "@/lib/transfer-emails";

/**
 * "Email for receiving tickets": people who signed in with Apple's Hide My
 * Email have a private relay address, so a friend sending them a ticket uses
 * their real email instead. They add that email here and confirm it with a
 * 6-digit code; ticket transfers sent to it then reach this account.
 *
 * Stored in the auth user's app_metadata, which only the server can change
 * (user_metadata can be edited by the user, so it can't hold a verified email).
 */

const CODE_TTL_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;
const RESEND_AFTER_MS = 45 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class ReceiveEmailError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

type Pending = { email: string; codeHash: string; expiresAt: string; attempts: number; sentAt: string };

export function isPrivateRelayEmail(email: string | null | undefined) {
  return Boolean(email && /@privaterelay\.appleid\.com$/i.test(email.trim()));
}

/** The confirmed extra email on this account, if any (lower case). */
export function receiveEmailOf(user: Pick<User, "app_metadata"> | null | undefined): string | null {
  const value = (user?.app_metadata as Record<string, unknown> | undefined)?.transferEmail;
  return typeof value === "string" && EMAIL_PATTERN.test(value) ? value.toLowerCase() : null;
}

function hashCode(userId: string, code: string) {
  return crypto.createHash("sha256").update(`${userId}:${code}`).digest("hex");
}

async function updateAppMetadata(user: User, patch: Record<string, unknown>) {
  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.updateUserById(user.id, { app_metadata: { ...(user.app_metadata ?? {}), ...patch } });
  if (error) throw new ReceiveEmailError("Could not save. Please try again.", 500);
}

/** Step 1: email a 6-digit code to the address the person typed. */
export async function startReceiveEmail(user: User, rawEmail: string) {
  const email = rawEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 255) throw new ReceiveEmailError("Enter a valid email address.");
  if (isPrivateRelayEmail(email)) throw new ReceiveEmailError("Enter your real email address, not the private Apple one.");
  if (email === user.email?.toLowerCase()) throw new ReceiveEmailError("Tickets sent to this email already reach your account.");

  const admin = createSupabaseAdminClient();
  const { data: owners } = await matchEmail(admin.from("users").select("id").neq("id", user.id), "email", email).limit(1);
  const owner = owners?.[0];
  if (owner) throw new ReceiveEmailError("This email already has its own iTicket account. Sign in with it to see tickets sent to it.", 409);

  const previous = (user.app_metadata as Record<string, unknown> | undefined)?.transferEmailPending as Pending | undefined;
  if (previous?.email === email && previous.sentAt && Date.now() - Date.parse(previous.sentAt) < RESEND_AFTER_MS) {
    throw new ReceiveEmailError("We just sent a code. Please wait a moment before asking for another.", 429);
  }

  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  const pending: Pending = {
    email,
    codeHash: hashCode(user.id, code),
    expiresAt: new Date(Date.now() + CODE_TTL_MS).toISOString(),
    attempts: 0,
    sentAt: new Date().toISOString(),
  };
  await updateAppMetadata(user, { transferEmailPending: pending });
  try {
    await sendReceiveEmailCode({ to: email, code });
  } catch (error) {
    console.error("[receive-email] code email failed", error);
    // Nothing was sent, so don't make the person wait before trying again.
    await updateAppMetadata(user, { transferEmailPending: null }).catch(() => undefined);
    throw new ReceiveEmailError("We couldn't send the code to that email. Check it and try again.", 502);
  }
  return { email };
}

/** Step 2: check the code and save the email. */
export async function confirmReceiveEmail(user: User, rawCode: string) {
  const code = rawCode.replace(/\D/g, "");
  const pending = (user.app_metadata as Record<string, unknown> | undefined)?.transferEmailPending as Pending | undefined;
  if (!pending) throw new ReceiveEmailError("Ask for a new code first.");
  if (Date.parse(pending.expiresAt) < Date.now()) throw new ReceiveEmailError("This code has expired. Ask for a new one.", 410);
  if (pending.attempts >= MAX_ATTEMPTS) throw new ReceiveEmailError("Too many wrong codes. Ask for a new one.", 429);
  const expected = Buffer.from(pending.codeHash, "hex");
  const given = Buffer.from(hashCode(user.id, code), "hex");
  if (code.length !== 6 || !crypto.timingSafeEqual(expected, given)) {
    await updateAppMetadata(user, { transferEmailPending: { ...pending, attempts: pending.attempts + 1 } });
    throw new ReceiveEmailError("That code isn't right. Check the email and try again.");
  }
  await updateAppMetadata(user, { transferEmail: pending.email, transferEmailVerifiedAt: new Date().toISOString(), transferEmailPending: null });
  return { receiveEmail: pending.email };
}

export async function removeReceiveEmail(user: User) {
  await updateAppMetadata(user, { transferEmail: null, transferEmailVerifiedAt: null, transferEmailPending: null });
  return { receiveEmail: null };
}
