import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeRedirect } from "@/server/auth/after-sign-in";
import {
  GOOGLE_FLOW_COOKIE,
  createGoogleFlow,
  getGoogleWebClient,
  googleAuthorizeUrl,
  googleRedirectUri,
} from "@/lib/google-web-signin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const redirectTo = sanitizeRedirect(searchParams.get("redirectTo")) ?? "/account";
  const locale = searchParams.get("locale") === "ar" ? "ar" : "en";
  const client = getGoogleWebClient();

  if (!client) {
    // Not set up yet: keep using the Supabase-hosted Google sign-in.
    const supabase = await createClient();
    const { data, error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: `${origin}/auth/callback?redirectTo=${encodeURIComponent(redirectTo)}` },
    });
    if (error || !data?.url) {
      return NextResponse.redirect(`${origin}/account/login?error=auth_callback_error`);
    }
    return NextResponse.redirect(data.url);
  }

  const flow = createGoogleFlow();
  const response = NextResponse.redirect(
    googleAuthorizeUrl({
      clientId: client.clientId,
      redirectUri: googleRedirectUri(origin),
      state: flow.state,
      hashedNonce: flow.hashedNonce,
      locale,
    })
  );
  response.cookies.set(GOOGLE_FLOW_COOKIE, JSON.stringify({ state: flow.state, nonce: flow.rawNonce, redirectTo }), {
    httpOnly: true,
    secure: origin.startsWith("https://"),
    sameSite: "lax",
    path: "/auth/google",
    maxAge: 600,
  });
  return response;
}
