import { getApiBaseUrl } from "../config";
import type { VisitorSession, VisitorSessionItem } from "../types";

export class NativeApiError extends Error {
  constructor(message: string, public status: number) { super(message); }
}
export async function nativeRequest<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(`${getApiBaseUrl()}${path}`, { ...init, signal: controller.signal, credentials: "omit",
      headers: { ...(init.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
        "x-iticket-native": "1",
        ...(token ? { Authorization: `Bearer ${token}` } : {}), ...init.headers } });
    const payload = await response.json();
    if (!response.ok) throw new NativeApiError(payload.error || "Please try again.", response.status);
    return payload as T;
  } catch (error) {
    if (error instanceof NativeApiError) throw error;
    throw new Error("Unable to connect. Check your connection and try again.");
  } finally { clearTimeout(timeout); }
}
export const customerLogin = (email: string, password: string) => nativeRequest<VisitorSession>("/api/mobile/v1/visitor/login", undefined, { method: "POST", body: JSON.stringify({ email: email.trim().toLowerCase(), password }) });
export const customerRegister = (firstName: string, email: string, password: string) => nativeRequest<VisitorSession | { requiresEmailVerification: true }>("/api/mobile/v1/visitor/register", undefined, { method: "POST", body: JSON.stringify({ firstName, lastName: "", email: email.trim().toLowerCase(), password }) });
export const refreshCustomer = (refreshToken: string) => nativeRequest<VisitorSession>("/api/mobile/v1/visitor/refresh", undefined, { method: "POST", body: JSON.stringify({ refreshToken }) });

export type WalletEventPublicPage = { venueName?: string; locationText?: string; coverImage?: string; heroImage?: string; isPaidEvent?: boolean };
export type WalletEvent = { id: string; title: string; starts_at: string; ends_at: string | null; cover_image_url?: string; slug: string; companies?: { slug: string; name: string } | Array<{ slug: string; name: string }>; settings?: { publicPage?: WalletEventPublicPage } | null };
export type WalletTicketMetadata = { ticketTypeName?: string; price?: number; currency?: string; seat?: { section?: string; row?: string; seat?: string; price?: number } };
export type WalletTicket = { id: string; barcode: string; status: string; checked_in: boolean; attendee_name: string; created_at?: string; metadata?: WalletTicketMetadata | null; events: WalletEvent | WalletEvent[] | null; ticket_types?: { name: string; currency?: string; price?: number } | Array<{ name: string; currency?: string; price?: number }> | null };
export type AccountSummary = {
  adminAccess?: { readOnly: boolean; companyId?: string; customerCompanyId?: string | null; role?: string; canScan?: boolean } | null;
  profile: { name: string; email: string; mobile?: string };
  tickets: WalletTicket[];
  orders: Array<{ id: string; order_number: string; status: string; total: number; currency: string }>;
  notifications: Array<{ id: string; title: string; body: string }>;
  messages: Array<{ id: string; subject: string; body: string; admin_reply?: string }>;
};
export const customerSummary = (token: string) => nativeRequest<AccountSummary>("/api/account/summary", token);
export type ConferenceListing = { id: string; title: string; description: string; coverImageUrl?: string; venueName: string; startsAt: string; hasEnded: boolean; accessConfigured?: boolean };
export const conferenceList = () => nativeRequest<{ conferences: ConferenceListing[] }>("/api/private-events/list");
export type SpeakerData = { conference: { id: string; title: string }; speakerName: string; sessions: VisitorSessionItem[]; questions: Array<{ id: string; sessionId: string; attendeeName: string; body: string; status: "open" | "answered" }>; resources: Array<{ id: string; title: string; url: string }> };
export const speakerData = (token: string) => nativeRequest<SpeakerData>("/api/private-events/speaker", token);
export const answerQuestion = (token: string, questionId: string, status: "open" | "answered") => nativeRequest("/api/private-events/speaker", token, { method: "PATCH", body: JSON.stringify({ questionId, status }) });
export const uploadSpeakerFile = (token: string, body: FormData) => nativeRequest("/api/private-events/speaker/resources", token, { method: "POST", body });
