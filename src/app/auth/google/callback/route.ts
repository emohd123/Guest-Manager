import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolvePostSignInTarget, sanitizeRedirect } from "@/server/auth/after-sign-in";
import { GOOGLE_FLOW_COOKIE, exchangeGoogleCode, getGoogleWebClient, googleRedirectUri } from "@/lib/google-web-signin";

export const dynamic = "force-dynamic";

type StoredFlow = { state?: string; nonce?: string; redirectTo?: string };

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const cookieStore = await cookies();
  let flow: StoredFlow = {};
  try {
    flow = JSON.parse(cookieStore.get(GOOGLE_FLOW_COOKIE)?.value ?? "{}") as StoredFlow;
  } catch {
    flow = {};
  }
  cookieStore.delete({ name: GOOGLE_FLOW_COOKIE, path: "/auth/google" });

  const redirectTo = sanitizeRedirect(flow.redirectTo) ?? "/account";
  const loginUrl = (error?: string) => {
    const url = new URL("/account/login", origin);
    const locale = new URL(redirectTo, origin).searchParams.get("locale");
    if (locale) url.searchParams.set("locale", locale);
    if (redirectTo !== "/account" && !redirectTo.startsWith("/account?")) url.searchParams.set("redirectTo", redirectTo);
    if (error) url.searchParams.set("error", error);
    return url.toString();
  };

  // The person closed Google or picked "Cancel": back to sign-in, no error.
  if (searchParams.get("error")) return NextResponse.redirect(loginUrl());

  const code = searchParams.get("code");
  const state = searchParams.get("state");
  const client = getGoogleWebClient();
  if (!code || !state || !flow.state || state !== flow.state || !flow.nonce || !client) {
    return NextResponse.redirect(loginUrl("auth_callback_error"));
  }

  try {
    const idToken = await exchangeGoogleCode({
      code,
      clientId: client.clientId,
      clientSecret: client.clientSecret,
      redirectUri: googleRedirectUri(origin),
    });
    const supabase = await createClient();
    const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: idToken, nonce: flow.nonce });
    if (error) throw error;
    const target = await resolvePostSignInTarget(supabase, redirectTo);
    return NextResponse.redirect(`${origin}${target}`);
  } catch (error) {
    console.error("[google-web-signin]", error instanceof Error ? error.message : error);
    return NextResponse.redirect(loginUrl("auth_callback_error"));
  }
}
