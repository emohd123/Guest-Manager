import { ticketExpiry } from "@/lib/timezones";
import crypto from "crypto";
import type { NextRequest } from "next/server";
import { and, eq, inArray, lt, sql } from "drizzle-orm";
import { createClient } from "@/lib/supabase/server";
import { getDb } from "@/server/db";
import { events, guests, reservedSeats, tickets, ticketTransfers, ticketTypes, orders } from "@/server/db/schema";
import { generateAndSendTicket } from "@/server/actions/generateAndSendTicket";
import { getAppUrl } from "@/lib/app-urls";
import { sendTransferAcceptedEmail, sendTransferDeclinedEmail, sendTransferRequestEmail } from "@/lib/transfer-emails";
import { receiveEmailOf } from "@/server/services/receive-email";

/** A transfer request stays open this long, or until the event ends if sooner. */
const TRANSFER_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export class TransferError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export type TransferUser = {
  id: string;
  email: string;
  name: string;
  emailConfirmed: boolean;
  /** Confirmed "Email for receiving tickets" (for Apple Hide My Email accounts). */
  receiveEmail: string | null;
};

/** Emails that tickets can be sent to for this person. */
export function receivingEmails(user: Pick<TransferUser, "email" | "receiveEmail">) {
  return [user.email, user.receiveEmail].filter((value): value is string => Boolean(value));
}

/** The signed-in customer from the website cookie or the app's Bearer token. */
export async function getTransferUser(request: NextRequest): Promise<TransferUser> {
  const supabase = await createClient();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: { user } } = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();
  if (!user?.email) throw new TransferError("Sign in to manage your tickets.", 401);
  const metadata = (user.user_metadata ?? {}) as Record<string, unknown>;
  const name = [metadata.name, metadata.full_name, [metadata.first_name, metadata.last_name].filter(Boolean).join(" ")]
    .find((value): value is string => typeof value === "string" && value.trim().length > 0)?.trim();
  return { id: user.id, email: user.email.toLowerCase(), name: name || user.email.split("@")[0], emailConfirmed: Boolean(user.email_confirmed_at), receiveEmail: receiveEmailOf(user) };
}

/** Event settings: organizers can switch transfers off per event (on by default). */
export function transfersEnabled(settings: unknown) {
  const value = settings && typeof settings === "object" ? (settings as Record<string, any>).ticketTransfers : null;
  return !(value && typeof value === "object" && value.enabled === false);
}

function eventEnd(event: { startsAt: Date; endsAt: Date | null }) {
  return new Date(ticketExpiry(event.startsAt, event.endsAt) ?? event.startsAt);
}

function formatEventDate(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Bahrain",
    weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit",
  }).format(date);
}

function ticketLabel(metadata: unknown, typeName: string | null) {
  const meta = metadata && typeof metadata === "object" ? (metadata as Record<string, any>) : {};
  return (typeof meta.ticketTypeName === "string" && meta.ticketTypeName.trim()) || typeName || "Ticket";
}

/** Mark open requests whose time ran out as expired. */
async function expireStale(ticketId?: string) {
  const db = getDb();
  const now = new Date();
  await db
    .update(ticketTransfers)
    .set({ status: "expired", updatedAt: now })
    .where(and(eq(ticketTransfers.status, "pending"), lt(ticketTransfers.expiresAt, now), ...(ticketId ? [eq(ticketTransfers.ticketId, ticketId)] : [])));
}

export async function createTransfer(user: TransferUser, ticketId: string, rawEmail: string) {
  const toEmail = rawEmail.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(toEmail) || toEmail.length > 255) throw new TransferError("Enter a valid email address.");
  if (receivingEmails(user).includes(toEmail)) throw new TransferError("This ticket is already in your account. Enter the other person's email.");

  const db = getDb();
  await expireStale(ticketId);

  const [row] = await db
    .select({ ticket: tickets, event: events, typeName: ticketTypes.name })
    .from(tickets)
    .innerJoin(events, eq(events.id, tickets.eventId))
    .leftJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    .where(eq(tickets.id, ticketId))
    .limit(1);
  if (!row || row.ticket.attendeeEmail?.toLowerCase() !== user.email) throw new TransferError("Ticket not found.", 404);
  const { ticket, event } = row;
  if (ticket.status !== "valid") throw new TransferError("Only valid tickets can be transferred.");
  if (ticket.checkedIn) throw new TransferError("This ticket was already checked in, so it can't be transferred.");
  const end = eventEnd(event);
  if (end.getTime() <= Date.now()) throw new TransferError("This event has ended, so the ticket can't be transferred.");
  if (!transfersEnabled(event.settings)) throw new TransferError("The organizer has turned off ticket transfers for this event.");

  const expiresAt = new Date(Math.min(Date.now() + TRANSFER_TTL_MS, end.getTime()));
  let transfer;
  try {
    [transfer] = await db
      .insert(ticketTransfers)
      .values({
        companyId: ticket.companyId,
        eventId: ticket.eventId,
        orderId: ticket.orderId,
        ticketId: ticket.id,
        fromEmail: user.email,
        fromName: ticket.attendeeName || user.name,
        toEmail,
        expiresAt,
      })
      .returning();
  } catch (error) {
    const code = (error as { code?: string; cause?: { code?: string } })?.code ?? (error as { cause?: { code?: string } })?.cause?.code;
    if (code === "23505") throw new TransferError("This ticket already has a transfer waiting. Cancel it first to send it to someone else.", 409);
    throw error;
  }

  await sendTransferRequestEmail({
    to: toEmail,
    fromName: transfer.fromName || user.email,
    eventTitle: event.title,
    eventDate: formatEventDate(event.startsAt),
    ticketLabel: ticketLabel(ticket.metadata, row.typeName),
    expiresAt: formatEventDate(expiresAt),
    link: `${getAppUrl()}/account/tickets`,
  }).catch((error) => console.error("[ticket-transfer] request email failed", error));

  return transfer;
}

async function loadPending(transferId: string) {
  const db = getDb();
  await expireStale();
  const [transfer] = await db.select().from(ticketTransfers).where(eq(ticketTransfers.id, transferId)).limit(1);
  if (!transfer) throw new TransferError("Transfer not found.", 404);
  if (transfer.status === "expired") throw new TransferError("This transfer request has expired.", 410);
  if (transfer.status !== "pending") throw new TransferError(`This transfer was already ${transfer.status}.`, 409);
  return transfer;
}

export async function cancelTransfer(user: TransferUser, transferId: string) {
  const transfer = await loadPending(transferId);
  if (transfer.fromEmail.toLowerCase() !== user.email) throw new TransferError("Transfer not found.", 404);
  const db = getDb();
  const now = new Date();
  await db
    .update(ticketTransfers)
    .set({ status: "cancelled", respondedAt: now, updatedAt: now })
    .where(and(eq(ticketTransfers.id, transferId), eq(ticketTransfers.status, "pending")));
  return { status: "cancelled" as const };
}

export async function declineTransfer(user: TransferUser, transferId: string) {
  const transfer = await loadPending(transferId);
  if (!receivingEmails(user).includes(transfer.toEmail.toLowerCase())) throw new TransferError("Transfer not found.", 404);
  const db = getDb();
  const now = new Date();
  const updated = await db
    .update(ticketTransfers)
    .set({ status: "declined", respondedAt: now, updatedAt: now })
    .where(and(eq(ticketTransfers.id, transferId), eq(ticketTransfers.status, "pending")))
    .returning({ id: ticketTransfers.id });
  if (updated[0]) {
    const [event] = await db.select({ title: events.title }).from(events).where(eq(events.id, transfer.eventId)).limit(1);
    await sendTransferDeclinedEmail({
      to: transfer.fromEmail,
      toEmail: transfer.toEmail,
      eventTitle: event?.title ?? "your event",
      link: `${getAppUrl()}/account/tickets`,
    }).catch((error) => console.error("[ticket-transfer] declined email failed", error));
  }
  return { status: "declined" as const };
}

/**
 * Accept: in one database transaction, void the sender's ticket and issue a
 * new ticket (new number and QR) to the receiver. The sender's old QR stops
 * working at once because the scanner refuses voided tickets.
 */
export async function acceptTransfer(user: TransferUser, transferId: string) {
  const pending = await loadPending(transferId);
  if (!receivingEmails(user).includes(pending.toEmail.toLowerCase())) throw new TransferError("Transfer not found.", 404);
  // Only someone who proved they own this email address can take the ticket.
  if (!user.emailConfirmed) throw new TransferError("Confirm your email address first, then accept the ticket.", 403);

  const db = getDb();
  const now = new Date();
  const barcode = `TKT-${crypto.randomBytes(6).toString("hex").toUpperCase()}`;

  const result = await db.transaction(async (tx) => {
    const [transfer] = await tx
      .select()
      .from(ticketTransfers)
      .where(and(eq(ticketTransfers.id, transferId), eq(ticketTransfers.status, "pending")))
      .for("update")
      .limit(1);
    if (!transfer) throw new TransferError("This transfer was already answered.", 409);
    if (transfer.expiresAt.getTime() <= now.getTime()) throw new TransferError("This transfer request has expired.", 410);

    const [old] = await tx.select().from(tickets).where(eq(tickets.id, transfer.ticketId)).for("update").limit(1);
    if (!old || old.status !== "valid" || old.checkedIn || old.attendeeEmail?.toLowerCase() !== transfer.fromEmail.toLowerCase()) {
      await tx.update(ticketTransfers).set({ status: "cancelled", respondedAt: now, updatedAt: now }).where(eq(ticketTransfers.id, transfer.id));
      return { error: "This ticket can no longer be transferred (it was used or cancelled)." } as const;
    }
    const [event] = await tx.select().from(events).where(eq(events.id, old.eventId)).limit(1);
    if (!event || eventEnd(event).getTime() <= now.getTime()) {
      await tx.update(ticketTransfers).set({ status: "expired", updatedAt: now }).where(eq(ticketTransfers.id, transfer.id));
      return { error: "This event has ended." } as const;
    }

    const oldMeta = old.metadata && typeof old.metadata === "object" ? (old.metadata as Record<string, unknown>) : {};
    const { transferredTo: _a, transferredAt: _b, transferId: _c, ...carried } = oldMeta as Record<string, unknown>;
    void _a; void _b; void _c;

    // The receiver takes over the guest-list entry, so the organizer's guest
    // count stays the same and the guest list shows the new name.
    const [firstName, ...rest] = user.name.trim().split(/\s+/);
    if (old.guestId) {
      await tx
        .update(guests)
        .set({ firstName: firstName || "Guest", lastName: rest.join(" "), email: transfer.toEmail.toLowerCase(), updatedAt: now })
        .where(eq(guests.id, old.guestId));
    }

    const [created] = await tx
      .insert(tickets)
      .values({
        companyId: old.companyId,
        eventId: old.eventId,
        ticketTypeId: old.ticketTypeId,
        orderId: old.orderId,
        guestId: old.guestId,
        seatId: old.seatId,
        contactId: null,
        barcode,
        barcodeType: old.barcodeType,
        status: "valid",
        attendeeName: user.name,
        attendeeEmail: user.email,
        metadata: {
          ...carried,
          transferredFrom: { email: transfer.fromEmail, name: transfer.fromName, ticketId: old.id, transferId: transfer.id, at: now.toISOString() },
        },
      })
      .returning();

    await tx
      .update(tickets)
      .set({
        status: "voided",
        updatedAt: now,
        metadata: { ...oldMeta, transferredTo: { email: transfer.toEmail.toLowerCase(), name: user.name }, transferredAt: now.toISOString(), transferId: transfer.id, newTicketId: created.id },
      })
      .where(eq(tickets.id, old.id));

    // Reserved-seating venues: the seat now belongs to the new ticket.
    await tx.update(reservedSeats).set({ soldTicketId: created.id }).where(eq(reservedSeats.soldTicketId, old.id));

    await tx
      .update(ticketTransfers)
      .set({ status: "accepted", newTicketId: created.id, toName: user.name, respondedAt: now, updatedAt: now })
      .where(eq(ticketTransfers.id, transfer.id));

    const [order] = old.orderId
      ? await tx.select({ orderNumber: orders.orderNumber }).from(orders).where(eq(orders.id, old.orderId)).limit(1)
      : [];
    const [type] = await tx.select({ name: ticketTypes.name }).from(ticketTypes).where(eq(ticketTypes.id, old.ticketTypeId)).limit(1);
    return { ticket: created, event, transfer, orderNumber: order?.orderNumber ?? "-", typeName: type?.name ?? null } as const;
  });

  if ("error" in result) throw new TransferError(result.error ?? "This ticket can no longer be transferred.", 409);

  const label = ticketLabel(result.ticket.metadata, result.typeName);
  await Promise.allSettled([
    generateAndSendTicket({
      ticketId: result.ticket.id,
      // The address the sender typed: for Apple Hide My Email accounts that
      // is their confirmed real email.
      toEmail: result.transfer.toEmail.toLowerCase(),
      attendeeName: user.name,
      ticketTypeName: label,
      orderNumber: result.orderNumber,
      barcode,
      eventName: result.event.title,
      eventStartsAt: result.event.startsAt,
      eventEndsAt: result.event.endsAt ?? undefined,
      appBaseUrl: getAppUrl(),
      eventSettings: result.event.settings,
      visitorCode: result.event.visitorCode ?? undefined,
    }),
    sendTransferAcceptedEmail({
      to: result.transfer.fromEmail,
      toName: user.name,
      toEmail: result.transfer.toEmail.toLowerCase(),
      eventTitle: result.event.title,
      link: `${getAppUrl()}/account/tickets`,
    }),
  ]).then((outcomes) => outcomes.forEach((outcome) => {
    if (outcome.status === "rejected") console.error("[ticket-transfer] accept email failed", outcome.reason);
  }));

  return { status: "accepted" as const, ticketId: result.ticket.id };
}

/** Open requests sent to this email (to show in the receiver's My Tickets). */
export async function incomingTransfers(emails: string[]) {
  const wanted = [...new Set(emails.map((value) => value.toLowerCase()))];
  const db = getDb();
  const rows = await db
    .select({
      id: ticketTransfers.id,
      fromName: ticketTransfers.fromName,
      fromEmail: ticketTransfers.fromEmail,
      expiresAt: ticketTransfers.expiresAt,
      createdAt: ticketTransfers.createdAt,
      ticketMetadata: tickets.metadata,
      typeName: ticketTypes.name,
      eventId: events.id,
      eventTitle: events.title,
      eventStartsAt: events.startsAt,
      eventCover: events.coverImageUrl,
      eventSettings: events.settings,
    })
    .from(ticketTransfers)
    .innerJoin(tickets, eq(tickets.id, ticketTransfers.ticketId))
    .innerJoin(events, eq(events.id, ticketTransfers.eventId))
    .leftJoin(ticketTypes, eq(ticketTypes.id, tickets.ticketTypeId))
    .where(and(
      inArray(sql`lower(${ticketTransfers.toEmail})`, wanted),
      eq(ticketTransfers.status, "pending"),
      sql`${ticketTransfers.expiresAt} > now()`,
    ))
    .orderBy(ticketTransfers.createdAt)
    .limit(50);

  return rows.map((row) => {
    const page = row.eventSettings && typeof row.eventSettings === "object" ? ((row.eventSettings as Record<string, any>).publicPage ?? {}) : {};
    const meta = row.ticketMetadata && typeof row.ticketMetadata === "object" ? (row.ticketMetadata as Record<string, any>) : {};
    return {
      id: row.id,
      from_name: row.fromName,
      from_email: row.fromEmail,
      expires_at: row.expiresAt.toISOString(),
      created_at: row.createdAt.toISOString(),
      ticket_label: ticketLabel(meta, row.typeName),
      seat: meta.seat ?? null,
      event: {
        id: row.eventId,
        title: row.eventTitle,
        starts_at: row.eventStartsAt.toISOString(),
        cover_image_url: row.eventCover || page.coverImage || page.heroImage || null,
        venue_name: page.venueName || page.locationText || null,
      },
    };
  });
}

/** Open requests this person sent, keyed by ticket id (to show "waiting" on their ticket). */
export async function outgoingTransfers(email: string) {
  const db = getDb();
  const rows = await db
    .select({ id: ticketTransfers.id, ticketId: ticketTransfers.ticketId, toEmail: ticketTransfers.toEmail, expiresAt: ticketTransfers.expiresAt })
    .from(ticketTransfers)
    .where(and(
      sql`lower(${ticketTransfers.fromEmail}) = ${email.toLowerCase()}`,
      eq(ticketTransfers.status, "pending"),
      sql`${ticketTransfers.expiresAt} > now()`,
    ))
    .limit(100);
  return new Map(rows.map((row) => [row.ticketId, { id: row.id, to_email: row.toEmail, expires_at: row.expiresAt.toISOString() }]));
}
