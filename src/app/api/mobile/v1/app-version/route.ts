export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { jsonError } from "../utils";
import { requiredStoreVersion } from "@/server/store-version";

/** The app asks this on every opening, and closes itself until updated when its own version is older. */
export async function GET(request: Request) {
  const platform = new URL(request.url).searchParams.get("platform");
  if (platform !== "ios" && platform !== "android") return jsonError("Unknown platform", 400, "bad_platform");
  const store = await requiredStoreVersion(platform);
  return NextResponse.json(
    { version: store?.version ?? null, minimumOs: store?.minimumOs ?? null },
    { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" } },
  );
}
