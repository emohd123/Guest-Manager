export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { DrawError, enterDraw, findDraw, myEntry } from "@/server/draws";
import { tooMany, withinLimit } from "@/server/rate-limit";

type Params = { params: Promise<{ id: string }> };
const noStore = { headers: { "cache-control": "no-store" } };

/** The app always sends the account's sign-in with the request. */
async function appUser(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return null;
  const { data: { user } } = await (await createClient()).auth.getUser(token);
  return user;
}

const signInFirst = () => NextResponse.json({ error: "Please sign in to continue.", code: "sign_in" }, { status: 401 });

function failure(error: unknown) {
  if (error instanceof DrawError) return NextResponse.json({ error: error.message, code: error.code }, { status: error.status });
  console.error("[draw] failed", error);
  return NextResponse.json({ error: "Something went wrong. Please try again.", code: "failed" }, { status: 500 });
}

/** The person's own entry, or what we already know to fill in the form. */
export async function GET(request: NextRequest, { params }: Params) {
  try {
    const user = await appUser(request);
    if (!user) return signInFirst();
    const { id } = await params;
    await findDraw(id);
    return NextResponse.json({
      entry: await myEntry(id, user.id),
      name: String(user.user_metadata?.name || user.user_metadata?.full_name || ""),
      phone: String(user.user_metadata?.mobile || user.user_metadata?.phone || ""),
    }, noStore);
  } catch (error) {
    return failure(error);
  }
}

/** { name, phone, instagram } enters the draw, or changes an entry already made. */
export async function POST(request: NextRequest, { params }: Params) {
  try {
    const user = await appUser(request);
    if (!user) return signInFirst();
    if (!(await withinLimit("draw-enter", user.id, 20, 3600))) return tooMany();
    const body = await request.json().catch(() => ({}));
    return NextResponse.json({ entry: await enterDraw((await params).id, user, body ?? {}) }, noStore);
  } catch (error) {
    return failure(error);
  }
}
