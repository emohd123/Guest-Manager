import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { deleteBuyerAccount } from "@/server/services/account-deletion";

export async function POST() {
  const auth = await createClient();
  const { data: { user } } = await auth.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const result = await deleteBuyerAccount(user);
  if (!result.ok) return NextResponse.json({ error: result.error, code: result.code }, { status: result.status });
  await auth.auth.signOut().catch(() => undefined);
  return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
}
