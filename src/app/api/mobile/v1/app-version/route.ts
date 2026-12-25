export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { jsonError } from "../utils";
import { requiredStoreVersion } from "@/server/store-version";

/** The app asks this on every opening, and shows the update message when its own version is older. */
export async function GET(request: Request) {
  const platform = new URL(request.url).searchParams.get("platform");
  if (platform !== "ios" && platform !== "android") return jsonError("Unknown platform", 400, "bad_platform");
  return NextResponse.json(
    await requiredStoreVersion(platform),
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
