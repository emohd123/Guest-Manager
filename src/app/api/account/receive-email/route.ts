export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { tooMany, withinLimit } from "@/server/rate-limit";
import { confirmReceiveEmail, ReceiveEmailError, removeReceiveEmail, startReceiveEmail } from "@/server/services/receive-email";

async function currentUser(request: NextRequest) {
  const supabase = await createClient();
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const { data: { user } } = token ? await supabase.auth.getUser(token) : await supabase.auth.getUser();
  if (!user?.email) throw new ReceiveEmailError("Sign in first.", 401);
  return user;
}

function failure(error: unknown) {
  if (error instanceof ReceiveEmailError) return NextResponse.json({ error: error.message }, { status: error.status });
  console.error("[receive-email] failed", error);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

/** { email } sends a code; { code } confirms it. */
export async function POST(request: NextRequest) {
  try {
    const user = await currentUser(request);
    const body = await request.json().catch(() => ({}));
    if (!(await withinLimit(typeof body?.code === "string" ? "receive-check" : "receive-send", user.id, typeof body?.code === "string" ? 20 : 6, 3600))) return tooMany();
    if (typeof body?.code === "string") return NextResponse.json(await confirmReceiveEmail(user, body.code));
    return NextResponse.json(await startReceiveEmail(user, String(body?.email ?? "")));
  } catch (error) {
    return failure(error);
  }
}

export async function DELETE(request: NextRequest) {
  try {
    return NextResponse.json(await removeReceiveEmail(await currentUser(request)));
  } catch (error) {
    return failure(error);
  }
}
