/** The password rule set in Supabase, in words people can follow. Keep both in step. */
export const PASSWORD_HINT = "At least 8 characters, with a capital letter, a small letter, a number and a symbol (like ! or @).";

/** What to tell someone whose new password was refused, or null when the password was not the reason. */
export function passwordProblem(error: { message?: string; code?: string } | null | undefined): string | null {
  const text = (error?.message ?? "").toLowerCase();
  if (text.includes("easy to guess")) return "This password is too easy to guess. Please choose a different one.";
  if (error?.code === "weak_password" || text.startsWith("password should")) {
    return `Please choose a stronger password. ${PASSWORD_HINT}`;
  }
  return null;
}
