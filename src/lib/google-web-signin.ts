import { createHash, randomBytes } from "node:crypto";

/**
 * "Sign in with Google" that runs on iTicket's own address.
 *
 * Google's account chooser says "to continue to <address it returns to>". With
 * Supabase's hosted flow that address is <project>.supabase.co. Here Google
 * returns to www.iticket.info/auth/google/callback instead; the server swaps
 * the Google code for an ID token and hands it to Supabase (signInWithIdToken),
 * so the session is the same kind of Supabase session as before.
 *
 * Needs GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET (the same Web
 * client that the Supabase Google provider uses). Without them the start route
 * falls back to the old Supabase-hosted flow.
 */
export const GOOGLE_FLOW_COOKIE = "itk_google_flow";

export function getGoogleWebClient() {
  const clientId = process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

export function googleRedirectUri(origin: string) {
  return `${origin}/auth/google/callback`;
}

export function createGoogleFlow() {
  const state = randomBytes(24).toString("base64url");
  const rawNonce = randomBytes(24).toString("base64url");
  // Google puts this value in the ID token; Supabase checks sha256(rawNonce) against it.
  const hashedNonce = createHash("sha256").update(rawNonce).digest("hex");
  return { state, rawNonce, hashedNonce };
}

export function googleAuthorizeUrl(params: { clientId: string; redirectUri: string; state: string; hashedNonce: string; locale?: string }) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", params.clientId);
  url.searchParams.set("redirect_uri", params.redirectUri);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", params.state);
  url.searchParams.set("nonce", params.hashedNonce);
  url.searchParams.set("prompt", "select_account");
  if (params.locale === "ar") url.searchParams.set("hl", "ar");
  return url.toString();
}

export async function exchangeGoogleCode(params: { code: string; clientId: string; clientSecret: string; redirectUri: string }) {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: params.code,
      client_id: params.clientId,
      client_secret: params.clientSecret,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });
  const data = (await response.json().catch(() => ({}))) as { id_token?: string; error?: string; error_description?: string };
  if (!response.ok || !data.id_token) {
    throw new Error(data.error_description || data.error || `Google token exchange failed (${response.status})`);
  }
  return data.id_token;
}
