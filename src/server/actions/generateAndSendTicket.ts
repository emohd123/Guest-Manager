// generateAndSendTicket.ts
// A server utility called after ticket creation:
// 1. Generates a PDF ticket via @react-pdf/renderer
// 2. Sends the ticket email with the PDF attached via Resend
// The PDF is never kept in the public storage folder, where others could open it.

import { createTicketQrPayload } from "@/lib/ticket-qr";
import { eventLocalTime, ticketExpiry } from "@/lib/timezones";
import { renderToBuffer } from "@react-pdf/renderer";
import { sendEmail } from "@/lib/send-email";
import { supportReplyTo } from "@/lib/support-email";
import type { DocumentProps } from "@react-pdf/renderer";
import React, { type ReactElement } from "react";
import { format } from "date-fns";
import { Resend } from "resend";
import { render } from "@react-email/components";
import { nanoid } from "nanoid";
import { generateQRCodeDataUri, generateAndUploadQRCode } from "@/server/utils/qrcode";
import { TicketPDFDocument } from "@/lib/pdf/TicketPDF";
import { loadTicketPicture } from "@/lib/pdf/ticket-picture";
import { AgendaPDFDocument } from "@/lib/pdf/AgendaPDF";
import TicketEmail from "@/emails/TicketEmail";
import { getDb } from "@/server/db";
import { events, tickets, sentEmails } from "@/server/db/schema";
import { eq } from "drizzle-orm";

export interface TicketEmailPayload {
  ticketId: string;
  toEmail: string;
  attendeeName: string;
  ticketTypeName: string;
  orderNumber: string;
  barcode: string;
  eventName: string;
  eventStartsAt: Date;
  eventEndsAt?: Date;
  eventLocation?: string;
  appBaseUrl: string;
  // From event.settings
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  eventSettings?: any;
  /** Unique visitor code for this event (shown on ticket when showVisitorCode is enabled) */
  visitorCode?: string;
}

/** The event's cover picture, looked up here so every kind of ticket email gets it. */
async function eventCoverUrl(ticketId: string): Promise<string | null> {
  try {
    const [row] = await getDb()
      .select({ cover: events.coverImageUrl })
      .from(tickets)
      .innerJoin(events, eq(events.id, tickets.eventId))
      .where(eq(tickets.id, ticketId))
      .limit(1);
    return row?.cover ?? null;
  } catch (error) {
    console.error("[generateAndSendTicket] Could not look up the event picture:", error);
    return null;
  }
}

/** Returns whether the email was accepted for sending. */
export async function generateAndSendTicket(payload: TicketEmailPayload): Promise<boolean> {
  const {
    ticketId,
    toEmail,
    attendeeName,
    ticketTypeName,
    orderNumber,
    barcode,
    eventName,
    eventStartsAt,
    eventEndsAt,
    eventLocation: givenLocation,
    appBaseUrl,
    eventSettings,
    visitorCode,
  } = payload;

  const settings = eventSettings ?? {};
  // The venue staff typed on the Design page, unless the caller gives another one.
  const page = settings.publicPage ?? {};
  const eventLocation = givenLocation ?? ([page.venueName, page.locationText].filter((part) => typeof part === "string" && part.trim()).join(", ") || undefined);
  const ticketDesign = settings.ticketDesign ?? {};
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const emailDesigns = settings.emailDesigns ?? {} as any;
  const ticketSentEmail = emailDesigns.ticket_sent ?? {};
  const agendaSettings = settings.agenda ?? { items: [], attachToEmail: false };

  const formattedDate = format(eventLocalTime(eventStartsAt), "MMM d, yyyy");
  const formattedTime = format(eventLocalTime(eventStartsAt), "h:mm a");
  const formattedDateTime = format(eventLocalTime(eventStartsAt), "MMM d, yyyy • h:mm a");

  const ticketQrValue = createTicketQrPayload(barcode, ticketExpiry(eventStartsAt, eventEndsAt));

  // App download URL for QR code (shown next to visitor code on ticket)
  const appDownloadUrl = process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "http://localhost:8081";

  // 1. Generate QR codes — ticket barcode + app download link
  const [qrCodePublicUrl, qrCodeDataUri, appDownloadQrUri] = await Promise.all([
    generateAndUploadQRCode(barcode, ticketQrValue),
    generateQRCodeDataUri(ticketQrValue),
    ticketDesign.showVisitorCode !== false && visitorCode
      ? generateQRCodeDataUri(appDownloadUrl)
      : Promise.resolve(undefined),
  ]);

  // 2. Generate PDF
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let pdfBuffer: any = null;

  try {
    // The same picture as the ticket download: the ticket's own design first, then the event cover.
    const picture = await loadTicketPicture(
      [ticketDesign.backgroundImageUrl, await eventCoverUrl(ticketId), page.coverImage, page.heroImage],
      appBaseUrl,
    );
    const element = React.createElement(TicketPDFDocument, {
      data: {
        eventName,
        ticketType: ticketTypeName,
        venue: eventLocation,
        startDate: formattedDateTime,
        attendeeName,
        orderNumber,
        qrCodeDataUri,
        visitorCode: ticketDesign.showVisitorCode !== false ? visitorCode : undefined,
        appDownloadQrUri: appDownloadQrUri ?? undefined,
        design: {
          backgroundImageUrl: picture,
          labelColor: ticketDesign.labelColor ?? "#2563EB",
          textColor: ticketDesign.textColor ?? "#111111",
          visibleFields: ticketDesign.visibleFields,
          showVisitorCode: ticketDesign.showVisitorCode ?? true,
        },
      },
    }) as ReactElement<DocumentProps>;
    pdfBuffer = await renderToBuffer(element);
  } catch (pdfErr) {
    console.error("[generateAndSendTicket] PDF render failed:", pdfErr);
    // Continue without PDF — still send email
  }

  // 3. Optionally generate/fetch agenda PDF
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let agendaBuffer: any = null;
  if (agendaSettings.attachToEmail) {
    const agendaMode = agendaSettings.mode ?? "design";

    if (agendaMode === "upload" && agendaSettings.uploadedPdfUrl) {
      // Fetch the already-uploaded PDF and attach it as buffer
      try {
        const res = await fetch(agendaSettings.uploadedPdfUrl);
        if (res.ok) {
          const arrayBuffer = await res.arrayBuffer();
          agendaBuffer = Buffer.from(arrayBuffer);
          console.log("[generateAndSendTicket] Agenda fetched from uploaded URL");
        } else {
          console.error("[generateAndSendTicket] Failed to fetch uploaded agenda PDF:", res.status);
        }
      } catch (fetchErr) {
        console.error("[generateAndSendTicket] Agenda fetch exception:", fetchErr);
      }
    } else if (agendaMode === "design" && agendaSettings.items?.length > 0) {
      // Generate agenda PDF from the designed schedule
      try {
        const agendaElement = React.createElement(AgendaPDFDocument, {
          title: agendaSettings.agendaTitle,
          eventName,
          items: agendaSettings.items,
        }) as ReactElement<DocumentProps>;
        agendaBuffer = await renderToBuffer(agendaElement);
        console.log("[generateAndSendTicket] Agenda PDF generated from schedule");
      } catch (agendaErr) {
        console.error("[generateAndSendTicket] Agenda PDF render failed:", agendaErr);
      }
    }
  }

  // 4. Send ticket email
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    console.error("[generateAndSendTicket] RESEND_API_KEY is not set, so no ticket email was sent");
    return false;
  }

  const resend = new Resend(resendApiKey);
  const senderName = ticketSentEmail.senderName ?? "iTicket";
  const configuredFrom = process.env.RESEND_FROM_EMAIL?.trim();
  const fromEmail =
    configuredFrom && configuredFrom !== "noreply@yourdomain.com"
      ? configuredFrom
      : "onboarding@resend.dev";
  const ticketUrl = `${appBaseUrl}/api/tickets/${ticketId}/pdf`;

  const emailHtml = TicketEmail({
    eventName,
    attendeeName,
    ticketName: ticketTypeName,
    orderNumber,
    qrCodeDataUri: qrCodePublicUrl,
    eventDate: formattedDate,
    eventTime: formattedTime,
    eventLocation,
    ticketUrl,
    headerImageUrl: ticketSentEmail.headerImageUrl,
    labelColor: ticketDesign.labelColor ?? "#2563EB",
    senderName,
    customBodyHtml: ticketSentEmail.bodyHtml,
    visibleFields: ticketDesign.visibleFields ?? {
      eventName: true,
      ticketType: true,
      venue: true,
      startDate: true,
      attendeeName: true,
      barcode: true,
    },
  });

  const emailHtmlRaw = await render(emailHtml);

  const sendOptions: Parameters<typeof resend.emails.send>[0] = {
    from: `${senderName} <${fromEmail}>`,
    to: [toEmail],
    subject: `Your ticket for ${eventName}`,
    html: emailHtmlRaw,
    attachments: [
      ...(pdfBuffer
        ? [
            {
              filename: `ticket-${orderNumber}.pdf`,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              content: (pdfBuffer as any).toString("base64") as string,
            },
          ]
        : []),
      ...(agendaBuffer
        ? [
            {
              filename: `agenda-${eventName.replace(/[^a-z0-9]/gi, "-").toLowerCase()}.pdf`,
              // eslint-disable-next-line @typescript-eslint/no-explicit-any
              content: (agendaBuffer as any).toString("base64") as string,
            },
          ]
        : []),
    ],
  };

  // Organizer's own reply-to if they set one, otherwise iTicket support.
  sendOptions.replyTo = ticketSentEmail.replyTo || supportReplyTo();

  let refused: string | null = null;
  try {
    const data = await sendEmail(resend, sendOptions);
    refused = data.error?.message ?? null;
    
    // Log the sent email to the database
    try {
      const db = getDb();
      const ticketResult = await db.select({ eventId: tickets.eventId }).from(tickets).where(eq(tickets.id, ticketId)).limit(1);
      const eventId = ticketResult[0]?.eventId;

      if (eventId) {
        await db.insert(sentEmails).values({
          id: nanoid(),
          eventId,
          emailAddress: toEmail,
          subject: sendOptions.subject as string,
          type: "Ticket sent",
          state: refused ? "Failed" : "Sending",
          status: "Unopened",
          resendId: data.data?.id,
          reason: refused,
        });
      }
    } catch (logErr) {
      console.error("[generateAndSendTicket] Failed to log email to db:", logErr);
    }
    return !refused;
  } catch (emailErr) {
    console.error("[generateAndSendTicket] Email send failed:", emailErr);
    return false;
  }
}
