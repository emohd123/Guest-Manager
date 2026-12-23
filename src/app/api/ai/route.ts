export const dynamic = "force-dynamic";
export const maxDuration = 60;

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { loadStaffAccess } from "@/server/auth/staff-access";
import { clientIp, tooMany, withinLimit } from "@/server/rate-limit";
import { runAi, type AiRequestBody } from "@/server/ai/marketplace-ai";
import type { MarketplaceDiscoveryResponse } from "@/types/marketplace";

/**
 * iTicket AI endpoint.
 * Grounds every answer in the live marketplace via the existing discover API,
 * then routes to Claude (when ANTHROPIC_API_KEY is set) or the smart fallback.
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as AiRequestBody;

    if (!body?.mode) {
      return NextResponse.json({ error: "mode is required" }, { status: 400 });
    }
    // Answers can cost money, so requests are kept small and limited.
    if (JSON.stringify(body).length > 20_000) {
      return NextResponse.json({ error: "Your message is too long." }, { status: 413 });
    }
    if (!(await withinLimit("ai", clientIp(request), 30, 600))) return tooMany("You've asked many questions. Please wait a few minutes and try again.");
    if (body.mode !== "concierge" && body.mode !== "event-qa") {
      // The writing tools belong to the dashboard.
      const supabase = await createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !(await loadStaffAccess(user.id))) return NextResponse.json({ error: "Sign in to the dashboard first." }, { status: 401 });
    }

    // Grounding data: reuse the discover endpoint (same origin self-fetch)
    // so AI answers always match what the marketplace actually shows.
    let events: MarketplaceDiscoveryResponse["events"] = [];
    if (body.mode === "concierge" || body.mode === "event-qa") {
      const discoverUrl = new URL(
        `/api/events/discover?limit=48&locale=${body.locale === "ar" ? "ar" : "en"}`,
        request.nextUrl.origin
      );
      const discoverResponse = await fetch(discoverUrl, { cache: "no-store" });
      if (discoverResponse.ok) {
        const data = (await discoverResponse.json()) as MarketplaceDiscoveryResponse;
        events = data.events ?? [];
      }
    }

    const result = await runAi(body, events);

    // Return full event objects for the recommended IDs so the client can
    // render cards without a second round trip.
    const recommended = events.filter((event) => result.eventIds.includes(event.id));

    return NextResponse.json({
      reply: result.reply,
      source: result.source,
      events: recommended,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "AI request failed" },
      { status: 500 }
    );
  }
}
