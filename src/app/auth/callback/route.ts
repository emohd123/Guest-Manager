import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolvePostSignInTarget, sanitizeRedirect } from "@/server/auth/after-sign-in";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const redirectTo = sanitizeRedirect(searchParams.get("redirectTo")) ?? "/account";

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const target = await resolvePostSignInTarget(supabase, redirectTo);
      return NextResponse.redirect(`${origin}${target}`);
    }
  }

  // A reset link that was already used, expired, or opened in another browser
  // lands on the reset page, which explains it and offers a new link.
  if (redirectTo.startsWith("/account/reset-password")) {
    return NextResponse.redirect(`${origin}/account/reset-password?expired=1`);
  }
  return NextResponse.redirect(`${origin}/account/login?error=auth_callback_error`);
}
