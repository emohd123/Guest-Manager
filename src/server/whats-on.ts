import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { defaultWhatsOnItems, type WhatsOnItem, type WhatsOnSettings } from "@/lib/whats-on";

const PLATFORM_COMPANY_SLUG = "iticket";

async function readRow() {
  const admin = createSupabaseAdminClient();
  const { data, error } = await admin.from("companies").select("id,settings,updated_at").eq("slug", PLATFORM_COMPANY_SLUG).maybeSingle();
  if (error) throw new Error(error.message);
  return { admin, row: data as { id: string; settings: Record<string, unknown> | null; updated_at: string } | null };
}

function parse(settings: Record<string, unknown> | null | undefined): WhatsOnSettings {
  const saved = settings?.whatsOn as Partial<WhatsOnSettings> | undefined;
  return {
    enabled: saved?.enabled !== false,
    items: Array.isArray(saved?.items) ? (saved.items as WhatsOnItem[]) : defaultWhatsOnItems,
  };
}

/** The list lives in the iTicket company's settings, so no database change is needed. */
export async function readWhatsOn(): Promise<WhatsOnSettings & { companyId: string | null }> {
  const { row } = await readRow();
  const { enabled, items } = parse(row?.settings);
  // For events that are also in the code, the code alone says if they are hidden, so a list saved earlier can't bring them back.
  const own = new Map(defaultWhatsOnItems.map((item) => [item.id, item]));
  return { enabled, items: items.map((item) => (own.has(item.id) ? { ...item, hidden: own.get(item.id)?.hidden } : item)), companyId: row?.id ?? null };
}

/**
 * Applies a change to the latest saved list. The write only lands if nobody
 * else saved the company's settings in between; otherwise it reads again.
 */
export async function changeWhatsOn(companyId: string, change: (current: WhatsOnSettings) => WhatsOnSettings) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const { admin, row } = await readRow();
    if (!row || row.id !== companyId) throw new Error("Only iTicket staff can change this list.");
    const next = change(parse(row.settings));
    const { data, error } = await admin
      .from("companies")
      .update({ settings: { ...(row.settings ?? {}), whatsOn: next }, updated_at: new Date().toISOString() })
      .eq("id", row.id)
      .eq("updated_at", row.updated_at)
      .select("id");
    if (error) throw new Error(error.message);
    if (data?.length) return next;
  }
  throw new Error("Someone else is saving right now. Please try again.");
}
