import { sql } from "drizzle-orm";
import { getDb } from "@/server/db";

/** Adds a buyer to Contacts once. Contacts staff edited or deleted are left as they are. Never breaks an order. */
export async function saveBuyerContact({ companyId, name, email }: { companyId: string; name: string | null | undefined; email: string | null | undefined }) {
  const address = email?.trim();
  if (!address) return;
  const [firstName, ...rest] = (name ?? "").trim().split(/\s+/).filter(Boolean);
  try {
    await getDb().execute(sql`
      insert into contacts (company_id, email, first_name, last_name, source)
      select ${companyId}::uuid, ${address}, ${(firstName ?? "Guest").slice(0, 255)}, ${rest.join(" ").slice(0, 255) || null}, 'order'
      where not exists (select 1 from contacts where company_id = ${companyId}::uuid and lower(email) = lower(${address}))`);
  } catch (error) {
    console.error("[contacts] Buyer could not be saved:", error);
  }
}
