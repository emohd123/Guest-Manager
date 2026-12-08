import "fast-text-encoding";
import * as ExpoCrypto from "expo-crypto";
import { createClient } from "@supabase/supabase-js";
import Constants from "expo-constants";
import * as WebBrowser from "expo-web-browser";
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
export async function socialLogin(provider: "google" | "facebook"): Promise<VisitorSession> {
  ensureSecurePkce();
  const extra = Constants.expoConfig?.extra as { appVariant?: string; supabaseUrl?: string; supabasePublishableKey?: string } | undefined;
  if (!extra?.supabaseUrl || !extra.supabasePublishableKey) throw new Error("Sign-in is not configured in this app build.");
  const endpoint = new URL(extra.supabaseUrl);
  const allowedHosts = ["zworeyksseoicmpthycv.supabase.co", "qrjnbfvmjryzwlujiekt.supabase.co"];
  if (endpoint.protocol !== "https:" || !allowedHosts.includes(endpoint.hostname) || endpoint.port || endpoint.username || endpoint.password || endpoint.pathname !== "/" || endpoint.search || endpoint.hash) throw new Error("Invalid sign-in configuration.");
  if (!extra.supabasePublishableKey.startsWith("sb_publishable_")) throw new Error("Invalid sign-in configuration.");
  const scheme = extra.appVariant === "nativeTest" ? "iticket-test" : "eventshub";
  const redirect = `${scheme}://auth`;
  const client = createClient(extra.supabaseUrl, extra.supabasePublishableKey, { auth: { flowType: "pkce", detectSessionInUrl: false, autoRefreshToken: false, persistSession: true, storageKey: "iticket-oauth", storage: { getItem: secureGet, setItem: secureSet, removeItem: secureDelete } } });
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
  return { token: data.session.access_token, refreshToken: data.session.refresh_token, expiresAt: data.session.expires_at, userId: data.user.id, email: data.user.email, name: data.user.user_metadata?.name || data.user.user_metadata?.full_name || data.user.email.split("@")[0] };
}
