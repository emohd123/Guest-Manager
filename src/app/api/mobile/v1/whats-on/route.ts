export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { jsonError } from "../utils";
import { currentSeasons, currentWhatsOn, isPhotoWithoutWriting } from "@/lib/whats-on";
import { readWhatsOn } from "@/server/whats-on";

/** Public guide to events by other organizers, for the website and the app. */
export async function GET(request: Request) {
  try {
    const { enabled, items } = await readWhatsOn();
    const origin = new URL(request.url).origin;
    const current = enabled ? currentWhatsOn(items).map((item) => ({ ...item, photo: isPhotoWithoutWriting(item), imageUrl: item.imageUrl ? new URL(item.imageUrl, origin).toString() : "", ...(item.gallery ? { gallery: item.gallery.map((picture) => new URL(picture, origin).toString()) } : {}), ...(item.draw?.video ? { draw: { ...item.draw, video: new URL(item.draw.video, origin).toString() } } : {}) })) : [];
    const seasons = currentSeasons(current).map((season) => ({ ...season, imageUrl: new URL(season.imageUrl, origin).toString() }));
    return NextResponse.json({ items: current, seasons }, { headers: { "Cache-Control": "public, s-maxage=60, stale-while-revalidate=300" } });
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Failed to load", 500, "fetch_failed");
  }
}
