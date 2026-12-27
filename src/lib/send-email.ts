import type { CreateEmailOptions, CreateEmailResponse, Resend } from "resend";

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Sends one email. Resend doesn't throw when it refuses an email (daily limit reached, wrong address): it returns the
 * reason, which is easy to miss. This tries again when Resend is only busy, and reports a refusal, so no email is lost
 * without anyone knowing.
 */
export async function sendEmail(resend: Resend, options: CreateEmailOptions): Promise<CreateEmailResponse> {
  let result = await resend.emails.send(options);
  for (let attempt = 1; attempt <= 3 && result.error?.name === "rate_limit_exceeded"; attempt += 1) {
    await wait(attempt * 700 + Math.random() * 500);
    result = await resend.emails.send(options);
  }
  if (result.error) console.error("[email] Resend refused an email:", `${result.error.name}: ${result.error.message}`);
  return result;
}
