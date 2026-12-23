export const dynamic = "force-dynamic";

import { withinLimit } from "@/server/rate-limit";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import {
  isRateLimited,
  registerAttempt,
} from "@/server/services/checkin/rate-limit";
import {
  createPrivateEventAccess,
  conferenceHasEnded,
  privateEventAccessCookie,
} from "@/server/services/private-event-access";
import { getEventExperience } from "@/server/services/event-app";
import { isAssignedConferenceSpeaker } from "@/lib/conference-speaker";

const bodySchema = z.object({
  username: z.string().trim().min(2).max(120),
  eventCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9-]{4,10}$/),
  role: z.enum(["attendee", "speaker"]).optional().default("attendee"),
  // The browser can send the selected conference id as an extra safeguard.
  // Native clients only know the code, so the code itself is the authority.
  eventId: z.string().uuid().optional(),
});

function getRequestIp(request: NextRequest) {
  return (
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    request.headers.get("x-real-ip") ??
    "unknown"
  );
}

function normalizeUsername(value: string) {
  return value.trim().replace(/\s+/g, " ").toLocaleLowerCase();
}

type ConferenceCredential = {
  id: string;
  event_id: string;
  first_name: string | null;
  last_name: string | null;
  custom_data: {
    accessUsername?: string;
    accessCode?: string;
    conferenceRole?: "guest" | "speaker" | "staff";
  } | null;
};

function credentialMatches(
  guest: ConferenceCredential,
  username: string,
  code: string,
) {
  const fullName = `${guest.first_name ?? ""} ${guest.last_name ?? ""}`.trim();
  const metadata = guest.custom_data ?? {};
  return (
    metadata.accessCode?.toUpperCase() === code &&
    [metadata.accessUsername, fullName].some(
      (value) =>
        value && normalizeUsername(value) === normalizeUsername(username),
    )
  );
}

export async function POST(request: NextRequest) {
  const ip = getRequestIp(request);

  try {
    const input = bodySchema.parse(await request.json());
    const eventCode = input.eventCode.toUpperCase();
    const rateLimitKey = `private-event:${ip}:${eventCode}`;

    if (isRateLimited(rateLimitKey) || !(await withinLimit("private-event", `${ip}|${eventCode}`, 20, 600)) || !(await withinLimit("private-event-ip", ip, 200, 600))) {
      return NextResponse.json(
        { error: "Too many attempts. Please try again shortly." },
        { status: 429 },
      );
    }

    const supabase = createSupabaseAdminClient();
    let credentialGuest: ConferenceCredential | null = null;

    if (!input.eventId) {
      const { data: credentialCandidates, error: credentialLookupError } =
        await supabase
          .from("guests")
          .select("id,event_id,first_name,last_name,custom_data")
          .eq("custom_data->>accessCode", eventCode)
          .limit(10);
      if (credentialLookupError) throw new Error(credentialLookupError.message);
      credentialGuest =
        ((credentialCandidates ?? []) as ConferenceCredential[]).find((guest) =>
          credentialMatches(guest, input.username, eventCode),
        ) ?? null;
    }

    const credentialEventId = input.eventId ?? credentialGuest?.event_id;
    const eventLookup = supabase
      .from("events")
      .select("id,company_id,slug,settings,ends_at,visitor_code")
      .eq("event_type", "conference")
      .eq("status", "published")
      .is("deleted_at", null);
    const { data: event, error: eventError } = credentialEventId
      ? await eventLookup.eq("id", credentialEventId).maybeSingle()
      : await eventLookup.eq("visitor_code", eventCode).maybeSingle();

    if (eventError) throw new Error(eventError.message);

    const publicPageEnabled =
      event?.settings && typeof event.settings === "object"
        ? (event.settings as { publicPage?: { enabled?: boolean } }).publicPage
            ?.enabled !== false
        : true;

    if (
      !event ||
      (input.eventId && event.id !== input.eventId) ||
      !publicPageEnabled
    ) {
      registerAttempt(rateLimitKey, false);
      return NextResponse.json(
        { error: "The username or event code is not valid." },
        { status: 401 },
      );
    }

    if (conferenceHasEnded(event.ends_at)) {
      return NextResponse.json(
        { error: "This conference has ended. Please contact the organiser." },
        { status: 410 },
      );
    }

    if (!credentialGuest) {
      const { data: credentialCandidates, error: credentialLookupError } =
        await supabase
          .from("guests")
          .select("id,event_id,first_name,last_name,custom_data")
          .eq("event_id", event.id);
      if (credentialLookupError) throw new Error(credentialLookupError.message);
      credentialGuest =
        ((credentialCandidates ?? []) as ConferenceCredential[]).find((guest) =>
          credentialMatches(guest, input.username, eventCode),
        ) ?? null;
    }

    if (credentialGuest?.custom_data?.conferenceRole === "speaker") {
      const speakerName =
        `${credentialGuest.first_name ?? ""} ${credentialGuest.last_name ?? ""}`.trim() ||
        input.username.trim();
      const access = createPrivateEventAccess(
        {
          eventId: event.id,
          guestId: credentialGuest.id,
          username:
            credentialGuest.custom_data.accessUsername ?? input.username.trim(),
          role: "speaker",
          speakerName,
        },
        event.ends_at,
      );
      const response = NextResponse.json({
        portalUrl: `/private-event/speaker-portal/${event.id}`,
        accessToken: access.token,
        expiresAt: new Date(access.maxAge * 1000 + Date.now()).toISOString(),
        eventId: event.id,
        username:
          credentialGuest.custom_data.accessUsername ?? input.username.trim(),
        role: "speaker",
        guestId: credentialGuest.id,
      });
      response.cookies.set(privateEventAccessCookie.name, access.token, {
        ...privateEventAccessCookie.options,
        maxAge: access.maxAge,
      });
      registerAttempt(rateLimitKey, true);
      return response;
    }

    if (input.role === "speaker") {
      const experience = await getEventExperience(event.id);
      const speakerSessions = experience.sessions.filter(
        (session) =>
          isAssignedConferenceSpeaker(session.speaker, input.username) &&
          session.speakerAccessCode === eventCode,
      );
      if (speakerSessions.length === 0) {
        registerAttempt(rateLimitKey, false);
        return NextResponse.json(
          { error: "The speaker name or access code is not valid." },
          { status: 401 },
        );
      }
      const speakerName = speakerSessions[0].speaker ?? input.username.trim();
      const access = createPrivateEventAccess(
        {
          eventId: event.id,
          guestId: speakerSessions[0].id,
          username: input.username.trim(),
          role: "speaker",
          speakerName,
        },
        event.ends_at,
      );
      const response = NextResponse.json({
        portalUrl: `/private-event/speaker-portal/${event.id}`,
        accessToken: access.token,
        expiresAt: new Date(access.maxAge * 1000 + Date.now()).toISOString(),
        eventId: event.id,
        username: input.username.trim(),
        role: "speaker",
        guestId: speakerSessions[0].id,
      });
      response.cookies.set(privateEventAccessCookie.name, access.token, {
        ...privateEventAccessCookie.options,
        maxAge: access.maxAge,
      });
      registerAttempt(rateLimitKey, true);
      return response;
    }

    if (credentialGuest) {
      const accessUsername =
        credentialGuest.custom_data?.accessUsername ?? input.username.trim();
      const access = createPrivateEventAccess(
        {
          eventId: event.id,
          guestId: credentialGuest.id,
          username: accessUsername,
          role: "attendee",
        },
        event.ends_at,
      );
      const response = NextResponse.json({
        portalUrl: `/private-event/portal/${event.id}`,
        accessToken: access.token,
        expiresAt: new Date(access.maxAge * 1000 + Date.now()).toISOString(),
        eventId: event.id,
        guestId: credentialGuest.id,
        username: accessUsername,
        role: credentialGuest.custom_data?.conferenceRole ?? "guest",
      });
      response.cookies.set(privateEventAccessCookie.name, access.token, {
        ...privateEventAccessCookie.options,
        maxAge: access.maxAge,
      });
      registerAttempt(rateLimitKey, true);
      return response;
    }

    if (event.visitor_code?.toUpperCase() !== eventCode) {
      registerAttempt(rateLimitKey, false);
      return NextResponse.json(
        { error: "The username or event code is not valid." },
        { status: 401 },
      );
    }

    const { data: guests, error: guestError } = await supabase
      .from("guests")
      .select("id,first_name,last_name")
      .eq("event_id", event.id);

    if (guestError) throw new Error(guestError.message);

    const enteredUsername = normalizeUsername(input.username);
    const matchingGuest = (guests ?? []).find(
      (guest) =>
        normalizeUsername(
          `${guest.first_name ?? ""} ${guest.last_name ?? ""}`,
        ) === enteredUsername,
    );

    if (!matchingGuest) {
      registerAttempt(rateLimitKey, false);
      return NextResponse.json(
        { error: "The username or event code is not valid." },
        { status: 401 },
      );
    }

    const access = createPrivateEventAccess(
      {
        eventId: event.id,
        guestId: matchingGuest.id,
        username: input.username.trim(),
      },
      event.ends_at,
    );
    // The browser keeps this in an HttpOnly cookie. The native app must retain
    // the same short-lived, event-scoped token in its platform secure storage.
    const response = NextResponse.json({
      portalUrl: `/private-event/portal/${event.id}`,
      accessToken: access.token,
      expiresAt: new Date(access.maxAge * 1000 + Date.now()).toISOString(),
      eventId: event.id,
      guestId: matchingGuest.id,
      username: input.username.trim(),
    });
    response.cookies.set(privateEventAccessCookie.name, access.token, {
      ...privateEventAccessCookie.options,
      maxAge: access.maxAge,
    });
    registerAttempt(rateLimitKey, true);
    return response;
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Enter your username and a valid event code." },
        { status: 400 },
      );
    }
    return NextResponse.json(
      { error: "We could not verify the event code. Please try again." },
      { status: 500 },
    );
  }
}
