export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/server/supabase/admin";

/**
 * Signs the in-app website in as the app's own customer.
 *
 * The app opens some website pages (like reserved seating) inside its own
 * window. It passes its access token, and this returns a one-time sign-in
 * code for that same account. The page swaps the code for its own, separate
 * website session, so the app's session (and refresh token) is never shared.
 */
export async function POST(request: NextRequest) {
  const auth = request.headers.get("authorization") ?? "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token || token.length > 16384) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
  try {
    const admin = createSupabaseAdminClient();
    const { data: userData, error: userError } = await admin.auth.getUser(token);
    const email = userData.user?.email;
    if (userError || !userData.user || !email) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
    const tokenHash = data?.properties?.hashed_token;
    if (error || !tokenHash || data.user?.id !== userData.user.id) {
      return NextResponse.json({ error: "Unable to sign in on this page." }, { status: 400 });
    }
    return NextResponse.json({ tokenHash }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Unable to sign in on this page." }, { status: 400 });
  }
}
