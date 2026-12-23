/** Loads the sign-in library only when a page really needs it, so visitors who aren't signed in never download it. */
export async function loadSupabase() {
  const { createClient } = await import("./client");
  return createClient();
}

/** True when this browser holds a sign-in. The library keeps it in cookies named sb-…-auth-token (or .0, .1 when long). */
export function hasSignInCookie() {
  return /(?:^|;\s*)sb-[^=;]*-auth-token(?:\.\d+)?=/.test(document.cookie);
}
