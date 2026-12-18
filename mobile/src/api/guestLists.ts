import { nativeRequest } from "./nativeCustomer";

export type GuestListState = "open" | "full" | "closed";
export type PublicGuestList = {
  /** "code" = guests need the host's access code; locked = not entered yet, details hidden */
  accessMode?: "open" | "code"; locked?: boolean;
  code: string; title: string; description: string; benefit: string; venue: string; venueInstagram?: string; venueMapUrl?: string; /** optional "By ..." name */ byName?: string; imageUrl: string | null; /** optional video (null while locked) */ videoUrl?: string | null;
  startsAt: string | null; closesAt: string; maxPerPerson: number; state: GuestListState; audience: "mixed" | "female";
  /** null = unlimited */
  maxGuests: number | null; maxFemale?: number | null; maxMale?: number | null; spotsLeft: number | null; spotsUnlimited?: boolean; femaleLeft?: number | null; maleLeft?: number | null;
};
export type HostGuestList = PublicGuestList & { accessCode?: string; id: string; status: "open" | "closed"; guestCount: number; femaleCount?: number; maleCount?: number; createdAt: string };
export type Gender = "male" | "female";
export type MyEntry = { id: string; name: string; phone: string; gender: Gender | null; createdAt: string };
export type HostEntry = MyEntry & { addedBy: string };
export type GuestListDetail = { guestList: PublicGuestList; wrongCode?: boolean; signedIn: boolean; isHost: boolean; hostListId: string | null; myEntries: MyEntry[] };

const enc = encodeURIComponent;

export const openGuestLists = () => nativeRequest<{ guestLists: PublicGuestList[] }>("/api/guest-lists");
export const guestListDetail = (code: string, token?: string, accessCode?: string) => nativeRequest<GuestListDetail>(`/api/guest-lists/public/${enc(code)}${accessCode ? `?accessCode=${enc(accessCode)}` : ""}`, token);
export const joinGuestList = (code: string, token: string, people: Array<{ name: string; phone: string; gender: Gender }>, accessCode?: string) =>
  nativeRequest<{ ok: true; added: number }>(`/api/guest-lists/public/${enc(code)}/register`, token, { method: "POST", body: JSON.stringify({ people, accessCode: accessCode || undefined }) });
export const removeMyName = (code: string, token: string, entryId: string) =>
  nativeRequest<{ ok: true }>(`/api/guest-lists/public/${enc(code)}/register`, token, { method: "DELETE", body: JSON.stringify({ entryId }) });

export const myGuestLists = (token: string) => nativeRequest<{ canHost: boolean; guestLists: HostGuestList[] }>("/api/guest-lists/mine", token);
export const createGuestList = (token: string, form: FormData) => nativeRequest<{ guestList: HostGuestList }>("/api/guest-lists/mine", token, { method: "POST", body: form });
export const hostGuestList = (token: string, id: string) => nativeRequest<{ guestList: HostGuestList; entries: HostEntry[] }>(`/api/guest-lists/mine/${enc(id)}`, token);
export const startVideoUpload = (token: string, id: string, type: string, size: number) =>
  nativeRequest<{ path: string; uploadUrl: string }>(`/api/guest-lists/mine/${enc(id)}/video`, token, { method: "POST", body: JSON.stringify({ action: "start", type, size }) });
export const finishVideoUpload = (token: string, id: string, path: string) =>
  nativeRequest<{ guestList: HostGuestList }>(`/api/guest-lists/mine/${enc(id)}/video`, token, { method: "POST", body: JSON.stringify({ action: "finish", path }) });
export const removeGuestListVideo = (token: string, id: string) =>
  nativeRequest<{ guestList: HostGuestList }>(`/api/guest-lists/mine/${enc(id)}/video`, token, { method: "DELETE" });
export const editGuestList = (token: string, id: string, form: FormData) => nativeRequest<{ guestList: HostGuestList }>(`/api/guest-lists/mine/${enc(id)}`, token, { method: "PATCH", body: form });
export const setGuestListStatus = (token: string, id: string, status: "open" | "closed") =>
  nativeRequest<{ guestList: HostGuestList }>(`/api/guest-lists/mine/${enc(id)}`, token, { method: "PATCH", body: JSON.stringify({ status }) });
export const deleteGuestList = (token: string, id: string) => nativeRequest<{ ok: true }>(`/api/guest-lists/mine/${enc(id)}`, token, { method: "DELETE" });
export const removeGuest = (token: string, id: string, entryId: string) => nativeRequest<{ ok: true }>(`/api/guest-lists/mine/${enc(id)}/entries/${enc(entryId)}`, token, { method: "DELETE" });
export const guestListDownloadLink = (token: string, id: string) => nativeRequest<{ url: string }>(`/api/guest-lists/mine/${enc(id)}/export-link`, token, { method: "POST" });
