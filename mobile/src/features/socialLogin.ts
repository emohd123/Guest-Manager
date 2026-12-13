import "fast-text-encoding";
import * as ExpoCrypto from "expo-crypto";
import { createClient } from "@supabase/supabase-js";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
import * as AppleAuthentication from "expo-apple-authentication";
import { Platform } from "react-native";
import { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } from "@react-native-google-signin/google-signin";
import { secureGet, secureSet, secureDelete } from "../storage/secureStorage";
import type { VisitorSession } from "../types";

WebBrowser.maybeCompleteAuthSession();
// Supabase's PKCE implementation otherwise falls back to plain PKCE or
// non-cryptographic randomness on runtimes without WebCrypto.
function ensureSecurePkce() {
  const existing = globalThis.crypto as Crypto | undefined;
  if (typeof existing?.getRandomValues === "function" && typeof existing?.subtle?.digest === "function" && typeof TextEncoder !== "undefined") return;
  if (typeof TextEncoder === "undefined") throw new Error("Secure sign-in is unavailable on this device.");
  const secureCrypto = {
    getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
      if (!array) throw new Error("Invalid random buffer.");
      ExpoCrypto.getRandomValues(array as Uint8Array);
      return array;
    },
    subtle: { digest: async (algorithm: AlgorithmIdentifier, data: BufferSource) => {
      const name = typeof algorithm === "string" ? algorithm : algorithm.name;
      if (name !== "SHA-256") throw new Error("Unsupported digest.");
      return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
    } },
  };
  Object.defineProperty(globalThis, "crypto", { configurable: true, value: secureCrypto });
}
// The Google OAuth web client configured on the Supabase project's Google provider.
// Native sign-in requests an ID token for this audience, which Supabase verifies.
const DEFAULT_GOOGLE_WEB_CLIENT_ID = "117605366538-p70j6d82lauual41q6fj23g3u0vt76d5.apps.googleusercontent.com";
type SignInExtra = { appVariant?: string; supabaseUrl?: string; supabasePublishableKey?: string; googleWebClientId?: string };

function supabaseConfig() {
  const extra = Constants.expoConfig?.extra as SignInExtra | undefined;
  if (!extra?.supabaseUrl || !extra.supabasePublishableKey) throw new Error("Sign-in is not configured in this app build.");
  const endpoint = new URL(extra.supabaseUrl);
  const allowedHosts = ["zworeyksseoicmpthycv.supabase.co", "qrjnbfvmjryzwlujiekt.supabase.co"];
  if (endpoint.protocol !== "https:" || !allowedHosts.includes(endpoint.hostname) || endpoint.port || endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) throw new Error("Invalid sign-in configuration.");
  if (!extra.supabasePublishableKey.startsWith("sb_publishable_")) throw new Error("Invalid sign-in configuration.");
  return { extra, url: extra.supabaseUrl, key: extra.supabasePublishableKey };
}
function toVisitorSession(session: { access_token: string; refresh_token: string; expires_at?: number }, user: { id: string; email?: string; user_metadata?: Record<string, any> }): VisitorSession {
  const email = user.email as string;
  return { token: session.access_token, refreshToken: session.refresh_token, expiresAt: session.expires_at, userId: user.id, email, name: user.user_metadata?.name || user.user_metadata?.full_name || email.split("@")[0] };
}

/**
 * Android's own Google account sheet, which names the app ("to continue to iTicket")
 * instead of the Supabase address. Returns null when native sign-in is unavailable
 * (no Play services, or the app's signing key is not registered with Google yet),
 * so the caller can fall back to the browser flow.
 */
async function nativeGoogleLogin(): Promise<VisitorSession | "cancelled" | null> {
  if (Platform.OS !== "android") return null;
  const { extra, url, key } = supabaseConfig();
  try {
    GoogleSignin.configure({ webClientId: extra.googleWebClientId || DEFAULT_GOOGLE_WEB_CLIENT_ID, offlineAccess: false });
    await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: false });
    const response = await GoogleSignin.signIn();
    if (!isSuccessResponse(response)) return "cancelled";
    const idToken = response.data.idToken;
    if (!idToken) return null;
    const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
    const { data, error } = await client.auth.signInWithIdToken({ provider: "google", token: idToken });
    if (error || !data.session || !data.user?.email) throw new Error(error?.message || "Unable to complete sign-in.");
    return toVisitorSession(data.session, data.user);
  } catch (cause) {
    if (isErrorWithCode(cause)) {
      if (cause.code === statusCodes.SIGN_IN_CANCELLED) return "cancelled";
      if (cause.code === statusCodes.IN_PROGRESS) throw new Error("Sign-in is already in progress.");
      // PLAY_SERVICES_NOT_AVAILABLE, DEVELOPER_ERROR (key not registered) and similar: use the browser.
      return null;
    }
    // Supabase rejected the token: report it rather than silently switching flows.
    throw cause instanceof Error ? cause : new Error("Unable to complete sign-in.");
  } finally {
    // The app keeps its own session; don't leave Google remembering a default account.
    await GoogleSignin.signOut().catch(() => undefined);
  }
}

export type SocialProvider = "google" | "facebook" | "apple";

/** Sign in with Apple is offered on iPhone/iPad only (Apple requires it there next to Google/Facebook). */
export async function appleSignInAvailable() {
  if (Platform.OS !== "ios") return false;
  return AppleAuthentication.isAvailableAsync().catch(() => false);
}

/**
 * Native Sign in with Apple. Apple signs an ID token for the app's bundle ID,
 * which Supabase verifies (the Apple provider must list the bundle ID as a client ID).
 * Apple only shares the person's name the first time, so it is saved to the profile then.
 */
async function appleLogin(): Promise<VisitorSession> {
  const { url, key } = supabaseConfig();
  const rawNonce = ExpoCrypto.randomUUID() + ExpoCrypto.randomUUID();
  const hashedNonce = await ExpoCrypto.digestStringAsync(ExpoCrypto.CryptoDigestAlgorithm.SHA256, rawNonce);
  let credential: AppleAuthentication.AppleAuthenticationCredential;
  try {
    credential = await AppleAuthentication.signInAsync({
      requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      nonce: hashedNonce,
    });
  } catch (cause) {
    if ((cause as { code?: string })?.code === "ERR_REQUEST_CANCELED") throw new Error("Sign-in was cancelled.");
    throw new Error("Unable to sign in with Apple.");
  }
  if (!credential.identityToken) throw new Error("Unable to sign in with Apple.");
  const client = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
  const { data, error } = await client.auth.signInWithIdToken({ provider: "apple", token: credential.identityToken, nonce: rawNonce });
  if (error || !data.session || !data.user?.email) throw new Error(error?.message || "Unable to complete sign-in.");
  const fullName = [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(" ").trim();
  if (fullName && !data.user.user_metadata?.full_name && !data.user.user_metadata?.name) {
    const updated = await client.auth.updateUser({ data: { full_name: fullName, name: fullName } }).catch(() => null);
    if (updated?.data.user) return toVisitorSession(data.session, updated.data.user);
  }
  return toVisitorSession(data.session, data.user);
}

export async function socialLogin(provider: SocialProvider): Promise<VisitorSession> {
  if (provider === "apple") return appleLogin();
  if (provider === "google") {
    const native = await nativeGoogleLogin();
    if (native === "cancelled") throw new Error("Sign-in was cancelled.");
    if (native) return native;
  }
  return browserLogin(provider);
}

async function browserLogin(provider: "google" | "facebook"): Promise<VisitorSession> {
  ensureSecurePkce();
  const { extra } = supabaseConfig();
  const scheme = extra.appVariant === "nativeTest" ? "iticket-test" : "eventshub";
  const redirect = `${scheme}://auth`;
  const client = createClient(extra.supabaseUrl as string, extra.supabasePublishableKey as string, { auth: { flowType: "pkce", detectSessionInUrl: false, autoRefreshToken: false, persistSession: true, storageKey: "iticket-oauth", storage: { getItem: secureGet, setItem: secureSet, removeItem: secureDelete } } });
  const started = await client.auth.signInWithOAuth({ provider, options: { redirectTo: redirect, skipBrowserRedirect: true } });
  if (started.error || !started.data.url) throw new Error(started.error?.message || "Unable to start sign-in.");
  const result = await WebBrowser.openAuthSessionAsync(started.data.url, redirect);
  if (result.type !== "success") throw new Error("Sign-in was cancelled.");
  const callback = new URL(result.url);
  if (callback.protocol !== `${scheme}:` || callback.hostname !== "auth") throw new Error("Invalid sign-in response.");
  const code = callback.searchParams.get("code");
  if (!code) throw new Error("Sign-in was not completed.");
  const { data, error } = await client.auth.exchangeCodeForSession(code);
  if (error || !data.session || !data.user?.email) throw new Error(error?.message || "Unable to complete sign-in.");
  // The app keeps its own securely stored session; avoid a second persistent copy.
  await secureDelete("iticket-oauth");
  return toVisitorSession(data.session, data.user);
}
