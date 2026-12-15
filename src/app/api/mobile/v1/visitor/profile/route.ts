import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { getSupabaseEnv } from "@/lib/supabase/shared";

const profileSchema = z.object({ name: z.string().trim().min(1).max(255), mobile: z.string().trim().max(50), mobileCountry: z.string().trim().regex(/^[A-Z]{2}$/).optional() }).strict();
export async function PATCH(request: NextRequest) {
  const token = request.headers.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const auth = await createClient();
  const { data: { user }, error } = await auth.auth.getUser(token);
  if (error || !user?.email) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const parsed = profileSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter a valid name and mobile number." }, { status: 400 });
  const env = getSupabaseEnv();
  if (!env) return NextResponse.json({ error: "Profile service is unavailable." }, { status: 503 });
  try {
    // Email is intentionally excluded even if a caller attempts to send it.
    const response = await fetch(`${env.url}/auth/v1/user`, { method: "PUT", headers: { apikey: env.anonKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify({ data: { name: parsed.data.name, mobile: parsed.data.mobile, phone: parsed.data.mobile, ...(parsed.data.mobileCountry ? { mobileCountry: parsed.data.mobileCountry } : {}) } }), cache: "no-store" });
    if (!response.ok) return NextResponse.json({ error: "Could not update your account. Please check your details and try again." }, { status: response.status >= 500 ? 503 : 400 });
    return NextResponse.json({ success: true }, { headers: { "Cache-Control": "no-store" } });
  } catch { return NextResponse.json({ error: "Could not connect to the profile service." }, { status: 503 }); }
}
