import type { VisitorSession } from "../types";
import { secureDelete, secureGet, secureSet } from "./secureStorage";
const KEY = "iticket.customer.session.v1";
export const storeCustomer = (session: VisitorSession) => secureSet(KEY, JSON.stringify(session));
export const clearCustomer = () => secureDelete(KEY);
export async function loadCustomer(): Promise<VisitorSession | null> {
  const raw = await secureGet(KEY);
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as VisitorSession;
    if (!value.token || !value.userId || !value.email) throw new Error("Invalid session");
    return value;
  } catch { await clearCustomer(); return null; }
}
