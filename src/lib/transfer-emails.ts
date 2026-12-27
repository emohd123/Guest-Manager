import { Resend } from "resend";
import { sendEmail } from "@/lib/send-email";
import { getAppUrl } from "@/lib/app-urls";
import { SUPPORT_EMAIL, supportReplyTo } from "@/lib/support-email";

export function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char] ?? char);
}

export function client() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.RESEND_FROM_EMAIL?.trim();
  if (!apiKey || !from) throw new Error("Resend is not configured");
  // Always show "iTicket" as the sender name.
  return { resend: new Resend(apiKey), from: from.includes("<") ? from : `iTicket <${from}>` };
}

/** Hosted on the live site so every mail app can load it. */
const LOGO_URL = "https://www.iticket.info/iticket-mark.png";

/** One simple branded email: logo, heading, a few lines, one button. */
export function layout({ heading, lines, button }: { heading: string; lines: string[]; button?: { label: string; href: string } }) {
  const appUrl = getAppUrl();
  return `<!DOCTYPE html>
<html><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" /></head>
<body style="margin:0;padding:0;background:#f9fafb;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f9fafb;padding:40px 20px;"><tr><td align="center">
    <table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;overflow:hidden;box-shadow:0 1px 3px rgba(0,0,0,.1);">
      <tr><td style="background:#0f172a;padding:28px 40px;text-align:center;">
        <a href="${appUrl}" style="text-decoration:none;"><img src="${LOGO_URL}" width="56" height="56" alt="iTicket" style="display:block;margin:0 auto 6px;border:0;width:56px;height:56px;" /><span style="display:block;margin:0 0 18px;color:#fff;font-size:20px;font-weight:900;letter-spacing:-.3px;">iTicket</span></a>
        <h1 style="margin:0;color:#fff;font-size:22px;font-weight:800;">${heading}</h1>
      </td></tr>
      <tr><td style="padding:32px 40px;color:#374151;font-size:15px;line-height:1.6;">
        ${lines.map((line) => `<p style="margin:0 0 14px;">${line}</p>`).join("")}
        ${button ? `<p style="margin:24px 0 0;text-align:center;"><a href="${button.href}" style="display:inline-block;background:#0891b2;color:#fff;text-decoration:none;font-weight:800;padding:12px 28px;border-radius:999px;">${button.label}</a></p>` : ""}
      </td></tr>
      <tr><td style="padding:20px 40px;border-top:1px solid #f0f0f0;text-align:center;font-size:13px;color:#9ca3af;">
        Need help? Email <a href="mailto:${SUPPORT_EMAIL}" style="color:#377DFF;text-decoration:none;">${SUPPORT_EMAIL}</a> or just reply to this email.<br />
        Powered by <a href="${appUrl}" style="color:#377DFF;text-decoration:none;">iTicket</a>
      </td></tr>
    </table>
  </td></tr></table>
</body></html>`;
}

export async function sendTransferRequestEmail(data: { to: string; fromName: string; eventTitle: string; eventDate: string; ticketLabel: string; expiresAt: string; link: string }) {
  const { resend, from } = client();
  const sender = escapeHtml(data.fromName);
  const event = escapeHtml(data.eventTitle);
  const html = layout({
    heading: "You've been sent a ticket",
    lines: [
      `<strong>${sender}</strong> wants to send you a ticket for <strong>${event}</strong>.`,
      `${escapeHtml(data.ticketLabel)} · ${escapeHtml(data.eventDate)}`,
      `Open My Tickets on iTicket to accept it. If you don't have an account yet, create one with this email address (${escapeHtml(data.to)}) and the ticket will be waiting for you.`,
      `<span style="color:#6b7280;font-size:13px;">This request expires on ${escapeHtml(data.expiresAt)}.</span>`,
    ],
    button: { label: "View ticket request", href: data.link },
  });
  return sendEmail(resend, {
    from,
    replyTo: supportReplyTo(),
    to: data.to,
    subject: `${data.fromName} sent you a ticket for ${data.eventTitle}`,
    html,
    text: `${data.fromName} wants to send you a ticket for ${data.eventTitle} (${data.ticketLabel}, ${data.eventDate}).\n\nOpen My Tickets on iTicket to accept it: ${data.link}\nIf you don't have an account yet, create one with ${data.to}.\n\nThis request expires on ${data.expiresAt}.`,
  });
}

export async function sendTransferAcceptedEmail(data: { to: string; toName: string; toEmail: string; eventTitle: string; link: string }) {
  const { resend, from } = client();
  const html = layout({
    heading: "Your ticket was transferred",
    lines: [
      `<strong>${escapeHtml(data.toName)}</strong> (${escapeHtml(data.toEmail)}) accepted your ticket for <strong>${escapeHtml(data.eventTitle)}</strong>.`,
      "They now have a new ticket with its own QR code. Your old QR code no longer works at the door.",
    ],
    button: { label: "My tickets", href: data.link },
  });
  return sendEmail(resend, {
    from,
    replyTo: supportReplyTo(),
    to: data.to,
    subject: `Ticket transferred: ${data.eventTitle}`,
    html,
    text: `${data.toName} (${data.toEmail}) accepted your ticket for ${data.eventTitle}. They now have a new ticket with its own QR code. Your old QR code no longer works at the door.`,
  });
}

export async function sendTransferDeclinedEmail(data: { to: string; toEmail: string; eventTitle: string; link: string }) {
  const { resend, from } = client();
  const html = layout({
    heading: "Ticket transfer declined",
    lines: [
      `${escapeHtml(data.toEmail)} declined the ticket you sent for <strong>${escapeHtml(data.eventTitle)}</strong>.`,
      "The ticket is still yours and your QR code still works.",
    ],
    button: { label: "My tickets", href: data.link },
  });
  return sendEmail(resend, {
    from,
    replyTo: supportReplyTo(),
    to: data.to,
    subject: `Ticket transfer declined: ${data.eventTitle}`,
    html,
    text: `${data.toEmail} declined the ticket you sent for ${data.eventTitle}. The ticket is still yours and your QR code still works.`,
  });
}

/** 6-digit code to confirm an "Email for receiving tickets". */
export async function sendReceiveEmailCode(data: { to: string; code: string }) {
  const { resend, from } = client();
  const html = layout({
    heading: "Confirm your email",
    lines: [
      "Use this code in iTicket to receive tickets at this email:",
      `<span style="display:inline-block;font-size:32px;font-weight:800;letter-spacing:8px;color:#0f172a;">${escapeHtml(data.code)}</span>`,
      `<span style="color:#6b7280;font-size:13px;">The code works for 15 minutes. If you didn't ask for it, you can ignore this email.</span>`,
    ],
  });
  const result = await sendEmail(resend, {
    from,
    replyTo: supportReplyTo(),
    to: data.to,
    subject: `Your iTicket code: ${data.code}`,
    html,
    text: `Your iTicket code is ${data.code}. Use it in iTicket to receive tickets at this email. It works for 15 minutes. If you didn't ask for it, ignore this email.`,
  });
  if (result.error) throw new Error(result.error.message);
  return result;
}
