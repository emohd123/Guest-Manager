import { sendEmail } from "@/lib/send-email";
import { client, escapeHtml, layout } from "@/lib/transfer-emails";

/** Where contact form messages go. Set CONTACT_INBOX_EMAIL in Vercel to change it (comma-separate for several). */
export function contactInbox() {
  const raw = process.env.CONTACT_INBOX_EMAIL?.trim() || "kelany@iticket.info";
  return raw.split(",").map((value) => value.trim()).filter(Boolean);
}

export async function sendContactMessage(data: { name: string; email: string; phone?: string; company?: string; service?: string; message: string }) {
  const { resend, from } = client();
  const rows: Array<[string, string]> = [
    ["Name", data.name],
    ["Email", data.email],
    ...(data.phone ? ([["Phone", data.phone]] as Array<[string, string]>) : []),
    ...(data.company ? ([["Company", data.company]] as Array<[string, string]>) : []),
    ...(data.service ? ([["Service", data.service]] as Array<[string, string]>) : []),
  ];
  const html = layout({
    heading: data.service ? `New ${data.service} request` : "New message from the website",
    lines: [
      rows.map(([label, value]) => `<strong>${label}:</strong> ${escapeHtml(value)}`).join("<br />"),
      `<span style="display:block;padding:16px;border-radius:12px;background:#f1f5f9;color:#0f172a;white-space:pre-wrap;">${escapeHtml(data.message)}</span>`,
      `<span style="color:#6b7280;font-size:13px;">Press Reply in your email app to answer ${escapeHtml(data.name)} directly.</span>`,
    ],
    button: { label: `Reply to ${data.name}`, href: `mailto:${encodeURIComponent(data.email)}?subject=${encodeURIComponent("Re: your message to iTicket")}` },
  });
  const result = await sendEmail(resend, {
    from,
    to: contactInbox(),
    replyTo: data.email,
    subject: `${data.service ? `${data.service} request` : "Website message"} from ${data.name}${data.company ? ` (${data.company})` : ""}`,
    html,
    text: `${rows.map(([label, value]) => `${label}: ${value}`).join("\n")}\n\n${data.message}\n\nReply to this email to answer ${data.name}.`,
  });
  if (result.error) throw new Error(result.error.message);
  return result;
}
