/**
 * Only same-site paths are allowed as a place to return to after sign-in.
 * Refuses "javascript:" and other addresses, "//other-site", and the backslash
 * and control-character spellings that browsers read as "//".
 */
export function sanitizeRedirect(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\\\u0000-\u001f\u007f]/.test(value)) return null;
  return value;
}
