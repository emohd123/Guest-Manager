export const dynamic = "force-dynamic";

import { readCoverVideo } from "@/lib/cover-video";
import { EVENT_TIME_ZONE, toUtcIso } from "@/lib/timezones";
import { NextResponse } from "next/server";
import { jsonError } from "../../utils";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { cardPriceRange, readSeatMapPrices } from "@/server/event-card-prices";
import { getLocalizedText } from "@/lib/marketplace";

type EventRow = {
  id: string;
  company_id: string;
  category_id: string | null;
  venue_id: string | null;
  title: string;
  slug: string;
  short_description: string | null;
  description: string | null;
  cover_image_url: string | null;
  starts_at: string;
  ends_at: string | null;
  timezone: string | null;
  registration_enabled: boolean | null;
  max_capacity: number | null;
  settings: unknown;
  metadata: unknown;
};

type CompanyRow = {
  id: string;
  name: string;
  slug: string;
};

type CategoryRow = {
  id: string;
  name: string;
  slug: string | null;
};

type VenueRow = {
  id: string;
  name: string;
};

type TicketTypeRow = {
  id: string;
  event_id: string;
  name: string;
  description: string | null;
  price: number | null;
  currency: string | null;
  quantity_total: number | null;
  quantity_sold: number | null;
  min_per_order: number | null;
  max_per_order: number | null;
  status: string | null;
};

function isPublicPageEnabled(settings: unknown) {
  if (!settings || typeof settings !== "object") return true;
  const publicPage = (settings as { publicPage?: { enabled?: boolean } }).publicPage;
  return publicPage?.enabled !== false;
}

function isShownInApp(settings: unknown) {
  if (!settings || typeof settings !== "object") return true;
  const publicPage = (settings as { publicPage?: { showInApp?: boolean } }).publicPage;
  return publicPage?.showInApp !== false;
}


type SessionRow = { id: string; event_id: string; title: string | null; starts_at: string | null; ends_at: string | null; location: string | null; sort_order: number | null };

function stringList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()) : [];
}

/** FAQ from the Design page. In Arabic, only the questions that have an Arabic question and answer. */
function faqList(value: unknown, arabic: boolean) {
  if (!Array.isArray(value)) return [];
  return (value as Record<string, unknown>[])
    .map((item) => ({
      question: arabicText(arabic ? item.questionAr : item.question),
      answer: arabicText(arabic ? item.answerAr : item.answer),
    }))
    .filter((item) => item.question && item.answer);
}

function sponsorList(value: unknown) {
  if (!Array.isArray(value)) return [];
  return (value as Record<string, unknown>[])
    .map((sponsor) => {
      const url = arabicText(sponsor.ctaUrl);
      return {
        id: arabicText(sponsor.id),
        name: arabicText(sponsor.company) || arabicText(sponsor.name),
        kind: arabicText(sponsor.kind) || "sponsor",
        headline: arabicText(sponsor.headline) || null,
        imageUrl: arabicText(sponsor.profileImageUrl) || null,
        url: /^https?:\/\//i.test(url) ? url : null,
      };
    })
    .filter((sponsor) => sponsor.id && sponsor.name);
}

/** Naive UTC timestamp from the database, as an ISO string. */
function utcIso(value: string | null) {
  if (!value) return null;
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** UTC time of a wall-clock "HH:mm" on the event's local day, in the event's time zone. */
function agendaStartsAt(eventStart: string, time: string, timeZone: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  const start = utcIso(eventStart);
  if (!match || !start) return null;
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(start)).map((part) => [part.type, part.value]));
    const offset = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute) - new Date(start).setUTCSeconds(0, 0);
    let utc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, Number(match[1]), Number(match[2])) - offset;
    if (Number(match[1]) * 60 + Number(match[2]) < +parts.hour * 60 + +parts.minute - 6 * 60) utc += 24 * 60 * 60 * 1000;
    return new Date(utc).toISOString();
  } catch {
    return null;
  }
}

/** Schedule from the Design page Agenda tab (same as the website), or the event sessions when there is no agenda. */
function buildSchedule(settings: Record<string, any>, sessions: SessionRow[], event: { starts_at: string; timezone: string | null }) {
  const agenda = Array.isArray(settings.agenda?.items) ? (settings.agenda.items as Record<string, unknown>[]) : [];
  const agendaItems = agenda
    .map((item, index) => ({
      id: arabicText(item.id) || `agenda-${index}`,
      title: arabicText(item.title),
      titleAr: arabicText(item.titleAr) || null,
      description: arabicText(item.description) || null,
      descriptionAr: arabicText(item.descriptionAr) || null,
      startsAt: agendaStartsAt(event.starts_at, arabicText(item.time), EVENT_TIME_ZONE),
      endsAt: null as string | null,
      location: arabicText(item.location) || null,
    }))
    .filter((item) => item.title);
  if (agendaItems.length) return agendaItems;
  return [...sessions]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.starts_at ?? "").localeCompare(String(b.starts_at ?? "")))
    .filter((session) => session.title?.trim())
    .map((session) => ({
      id: session.id,
      title: session.title!.trim(),
      titleAr: null,
      description: null,
      descriptionAr: null,
      startsAt: utcIso(session.starts_at),
      endsAt: utcIso(session.ends_at),
      location: session.location?.trim() || null,
    }));
}

/** Arabic text saved in the Design page Arabic section (settings.publicPage.ar). */
function arabicText(value: unknown) {
  return typeof value === "string" && value.trim() ? value.trim() : "";
}

// Public list, the same for everyone: let Vercel's edge serve it for 30 seconds
// and keep serving the last copy while it refreshes, so the app's home screen
// does not wait on the database. Ticket counts are re-checked at checkout.
const CACHE_HEADERS = { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=300" };

export async function GET() {
  try {
    const supabase = createSupabaseAdminClient();
    const now = new Date().toISOString();

    const { data: eventsData, error: eventsError } = await supabase
      .from("events")
      .select(
        "id,company_id,category_id,venue_id,title,slug,short_description,description,cover_image_url,starts_at,ends_at,timezone,registration_enabled,max_capacity,settings,metadata"
      )
      .eq("status", "published")
      .neq("event_type", "conference")
      .is("deleted_at", null)
      .or(`ends_at.gte.${now},and(ends_at.is.null,starts_at.gte.${now})`)
      .order("starts_at", { ascending: true })
      .limit(100);

    if (eventsError) {
      return jsonError(eventsError.message, 500, "fetch_failed");
    }

    const eventRows = ((eventsData ?? []) as EventRow[]).filter(
      (event) => isPublicPageEnabled(event.settings) && isShownInApp(event.settings)
    );
    if (eventRows.length === 0) return NextResponse.json({ events: [] }, { headers: CACHE_HEADERS });

    const eventIds = eventRows.map((event) => event.id);
    const companyIds = [...new Set(eventRows.map((event) => event.company_id))];
    const categoryIds = [...new Set(eventRows.map((event) => event.category_id).filter(Boolean))] as string[];
    const venueIds = [...new Set(eventRows.map((event) => event.venue_id).filter(Boolean))] as string[];

    const [
      { data: companiesData, error: companiesError },
      { data: categoriesData, error: categoriesError },
      { data: venuesData, error: venuesError },
      { data: ticketTypesData, error: ticketsError },
      { data: sessionsData },
      seatMapPrices,
    ] =
      await Promise.all([
        supabase.from("companies").select("id,name,slug").in("id", companyIds),
        categoryIds.length
          ? supabase.from("categories").select("id,name,slug").in("id", categoryIds)
          : Promise.resolve({ data: [], error: null }),
        venueIds.length
          ? supabase.from("venues").select("id,name").in("id", venueIds)
          : Promise.resolve({ data: [], error: null }),
        supabase
          .from("ticket_types")
          .select("id,event_id,name,description,price,currency,quantity_total,quantity_sold,min_per_order,max_per_order,status")
          .in("event_id", eventIds)
          .eq("status", "active"),
        supabase
          .from("event_sessions")
          .select("id,event_id,title,starts_at,ends_at,location,sort_order")
          .in("event_id", eventIds),
        readSeatMapPrices(supabase, eventIds),
      ]);

    const sessionsByEvent = new Map<string, SessionRow[]>();
    for (const session of (sessionsData ?? []) as SessionRow[]) {
      const current = sessionsByEvent.get(session.event_id) ?? [];
      current.push(session);
      sessionsByEvent.set(session.event_id, current);
    }

    if (companiesError) {
      return jsonError(companiesError.message, 500, "fetch_failed");
    }
    if (categoriesError) {
      return jsonError(categoriesError.message, 500, "fetch_failed");
    }
    if (venuesError) {
      return jsonError(venuesError.message, 500, "fetch_failed");
    }
    if (ticketsError) {
      return jsonError(ticketsError.message, 500, "fetch_failed");
    }

    const companyMap = new Map(((companiesData ?? []) as CompanyRow[]).map((company) => [company.id, company]));
    const categoryMap = new Map(((categoriesData ?? []) as CategoryRow[]).map((category) => [category.id, category]));
    const venueMap = new Map(((venuesData ?? []) as VenueRow[]).map((venue) => [venue.id, venue]));
    const ticketsByEvent = new Map<string, TicketTypeRow[]>();

    for (const ticket of (ticketTypesData ?? []) as TicketTypeRow[]) {
      const current = ticketsByEvent.get(ticket.event_id) ?? [];
      current.push(ticket);
      ticketsByEvent.set(ticket.event_id, current);
    }

    const events = eventRows
      .map((event) => {
        const company = companyMap.get(event.company_id);
        if (!company?.slug) return null;

        const settings =
          event.settings && typeof event.settings === "object"
            ? (event.settings as Record<string, any>)
            : {};
        const metadata =
          event.metadata && typeof event.metadata === "object"
            ? (event.metadata as Record<string, any>)
            : {};
        const publicPage = (settings.publicPage ?? {}) as Record<string, any>;
        const organizer = (settings.organizer ?? {}) as Record<string, any>;
        const category = event.category_id ? categoryMap.get(event.category_id) : undefined;
        const venue = event.venue_id ? venueMap.get(event.venue_id) : undefined;
        const tickets = ticketsByEvent.get(event.id) ?? [];
        const { minPrice, maxPrice } = cardPriceRange(event.settings, tickets, seatMapPrices.get(event.id));
        const currency = tickets.find((ticket) => ticket.currency)?.currency ?? "BHD";
        const availableTicketCount = tickets.filter((ticket) => {
          if (!ticket.quantity_total) return true;
          return (ticket.quantity_sold ?? 0) < ticket.quantity_total;
        }).length;
        const publicUrl = `/e/${company.slug}/${event.slug}`;

        return {
          id: event.id,
          title: event.title,
          titleAr: getLocalizedText(settings.localized?.title ?? publicPage.headline, "ar", event.title),
          description: event.description ?? event.short_description ?? "",
          descriptionAr: getLocalizedText(settings.localized?.description ?? publicPage.description, "ar", event.description ?? event.short_description ?? ""),
          galleryImages: Array.isArray(publicPage.galleryImages) ? publicPage.galleryImages.filter((url: unknown) => typeof url === "string") : [],
          lineup: Array.isArray(publicPage.lineup) ? publicPage.lineup.map((artist: Record<string, unknown>) => {
            const arabic = (publicPage.ar?.lineup?.[String(artist.id)] ?? {}) as Record<string, unknown>;
            return { id: artist.id, name: artist.name, role: artist.role, bio: artist.bio, imageUrl: artist.imageUrl, nameAr: arabicText(arabic.name) || null, roleAr: arabicText(arabic.role) || null, bioAr: arabicText(arabic.bio) || null };
          }) : [],
          highlights: Array.isArray(publicPage.highlights) ? publicPage.highlights.filter((item: unknown) => typeof item === "string") : [],
          highlightsAr: stringList(publicPage.ar?.highlights),
          terms: stringList(publicPage.terms),
          termsAr: stringList(publicPage.ar?.terms),
          faq: faqList(publicPage.faq, false),
          faqAr: faqList(publicPage.faq, true),
          schedule: publicPage.showAgenda === false ? [] : buildSchedule(settings, sessionsByEvent.get(event.id) ?? [], event),
          sponsors: publicPage.showSponsors === false ? [] : sponsorList(settings.eventApp?.sponsors?.featuredProfiles),
          shortDescription: event.short_description ?? event.description,
          shortDescriptionAr: getLocalizedText(
            settings.localized?.shortDescription ?? publicPage.subheadline ?? publicPage.description,
            "ar",
            event.short_description ?? event.description ?? ""
          ),
          coverImageUrl: event.cover_image_url,
          coverVideo: readCoverVideo(publicPage),
          startsAt: toUtcIso(event.starts_at) ?? event.starts_at,
          endsAt: toUtcIso(event.ends_at),
          timezone: EVENT_TIME_ZONE,
          companyName: company.name,
          organizerName: organizer.name ?? company.name,
          organizerNameAr: getLocalizedText(organizer.name, "ar", organizer.name ?? company.name),
          category: category?.name ?? publicPage.category ?? null,
          categoryAr: getLocalizedText(publicPage.category, "ar", category?.name ?? publicPage.category ?? ""),
          categorySlug: category?.slug ?? publicPage.categorySlug ?? null,
          venueName: publicPage.venueName ?? venue?.name ?? null,
          venueNameAr: arabicText(publicPage.ar?.venueName) || getLocalizedText(publicPage.venueName, "ar", publicPage.venueName ?? venue?.name ?? ""),
          locationText: publicPage.locationText ?? null,
          locationTextAr: arabicText(publicPage.ar?.locationText) || getLocalizedText(publicPage.locationText, "ar", publicPage.locationText ?? ""),
          aiTagline: typeof metadata.aiTagline === "string" ? metadata.aiTagline : null,
          publicUrl,
          buyUrl: availableTicketCount > 0 ? `${publicUrl}#tickets` : publicUrl,
          registrationEnabled: event.registration_enabled ?? false,
          hasTickets: availableTicketCount > 0,
          availableTicketCount,
          minPrice,
          maxPrice,
          currency,
          ticketTypes: tickets.map((ticket) => ({
            id: ticket.id,
            name: ticket.name,
            description: ticket.description,
            price: ticket.price ?? 0,
            currency: ticket.currency ?? currency,
            quantityTotal: ticket.quantity_total,
            quantitySold: ticket.quantity_sold,
            minPerOrder: ticket.min_per_order ?? 1,
            maxPerOrder: ticket.max_per_order ?? 10,
            available:
              !ticket.quantity_total || (ticket.quantity_sold ?? 0) < ticket.quantity_total,
          })),
        };
      })
      .filter(Boolean);

    return NextResponse.json({ events }, { headers: CACHE_HEADERS });
  } catch (error) {
    return jsonError(
      error instanceof Error ? error.message : "Failed to fetch events",
      500,
      "fetch_failed"
    );
  }
}
