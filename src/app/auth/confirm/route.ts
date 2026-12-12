import { NextResponse } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";

/**
 * Email links (reset password, confirm sign-up) land here when the Supabase
 * email templates use {{ .TokenHash }}. Unlike the ?code= flow, this works even
 * when the email is opened in a different browser or app than the one that
 * asked for it (for example Gmail on a phone vs the iTicket Android app).
 */
export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const fallback = type === "recovery" ? "/account/reset-password" : "/account";
  const next = sanitizeRedirect(searchParams.get("next") ?? searchParams.get("redirectTo")) ?? fallback;

  if (tokenHash && type) {
    const supabase = await createClient();
    const { error } = await supabase.auth.verifyOtp({ type, token_hash: tokenHash });
    if (!error) {
      const target = type === "recovery" && !next.startsWith("/account/reset-password") ? fallback : next;
      return NextResponse.redirect(`${origin}${target}`);
    }
  }

  if (type === "recovery") {
    return NextResponse.redirect(`${origin}/account/reset-password?expired=1`);
  }
  return NextResponse.redirect(`${origin}/account/login?error=auth_callback_error`);
}

function sanitizeRedirect(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  return value;
}
