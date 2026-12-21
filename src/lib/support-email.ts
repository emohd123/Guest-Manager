/** The address people should write to for help. Replies to every iTicket email go here. */
export const SUPPORT_EMAIL = "support@iticket.info";

/** Reply-To for emails the website sends. Override with SUPPORT_EMAIL in Vercel if needed. */
export function supportReplyTo() {
  return process.env.SUPPORT_EMAIL?.trim() || SUPPORT_EMAIL;
}
