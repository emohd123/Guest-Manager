import { nativeRequest } from "./nativeCustomer";

export type DrawEntry = { name: string; phone: string; instagram: string; /** The number on the person's draw ticket, such as IT-482913. */ reference?: string };
/** The account's own entry, and what is already known to fill in the form. */
export const loadDrawEntry = (token: string, id: string) => nativeRequest<{ entry: DrawEntry | null; name: string; phone: string }>(`/api/mobile/v1/draws/${encodeURIComponent(id)}`, token);
/** Enters the draw, or changes the details of an entry already made. */
export const sendDrawEntry = (token: string, id: string, entry: DrawEntry) => nativeRequest<{ entry: DrawEntry }>(`/api/mobile/v1/draws/${encodeURIComponent(id)}`, token, { method: "POST", body: JSON.stringify(entry) });
