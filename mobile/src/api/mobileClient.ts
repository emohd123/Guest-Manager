import type { WhatsOnGuide } from "../features/whatsOn";
import type { DiscoverEvent, PairingSession, SummaryMetrics } from "../types";
import { getApiBaseUrl } from "../config";
import { reportServerFault } from "../features/problemReports";

const baseUrl = getApiBaseUrl();

/** Thrown when the backend rejects the request with 401/403 (expired/invalid token). */
export class UnauthorizedError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "UnauthorizedError";
    this.status = status;
  }
}

type DeviceInfo = {
  name: string;
  installationId: string;
  platform: string;
  model?: string;
  osVersion?: string;
  appVersion?: string;
};

/** Hard cap on any single request. Without it a dead connection on mobile
 *  data never settles and every spinner in the app hangs forever. */
const REQUEST_TIMEOUT_MS = 15_000;

async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
  token?: string
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  let response: Response;
  try {
    response = await fetch(`${baseUrl}${path}`, {
      ...options,
      signal: controller.signal,
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...(options.headers ?? {}),
      },
    });
  } catch (err) {
    clearTimeout(timer);
    const aborted = (err as Error)?.name === "AbortError";
    throw new Error(
      aborted
        ? "Request timed out. Check your connection and try again."
        : "Network error. Check your connection and try again."
    );
  }

  if (!response.ok) {
    reportServerFault(response.status, path, options.method);
    let message = `Request failed: ${response.status}`;
    try {
      const data = (await response.json()) as { error?: string };
      message = data.error ?? message;
    } catch {
      // no-op
    }
    clearTimeout(timer);
    if (response.status === 401 || response.status === 403) {
      throw new UnauthorizedError(message, response.status);
    }
    throw new Error(message);
  }

  try {
    return await response.json() as T;
  } catch {
    throw new Error(controller.signal.aborted
      ? "Request timed out. Check your connection and try again."
      : "We could not read the service response. Please try again.");
  } finally {
    clearTimeout(timer);
  }
}

export async function pairByCodePin(
  accessCode: string,
  pin: string,
  device: DeviceInfo
) {
  return apiRequest<{ token: string; device: { id: string; eventId: string; companyId: string; name: string } }>(
    "/api/mobile/v1/pair/code-pin",
    {
      method: "POST",
      body: JSON.stringify({
        accessCode,
        pin,
        device,
      }),
    }
  );
}

export async function bootstrap(session: PairingSession) {
  return apiRequest<{ summary: SummaryMetrics }>(
    `/api/mobile/v1/events/${session.eventId}/bootstrap`,
    {
      method: "GET",
    },
    session.token
  );
}

const DISCOVER_PATH = "/api/mobile/v1/events/discover";
const WHATS_ON_PATH = "/api/mobile/v1/whats-on";
const early = new Map<string, Promise<unknown>>();

/** Starts the home page's two downloads while the app is still opening. The first request for each uses it. */
export function preloadHome() {
  for (const path of [DISCOVER_PATH, WHATS_ON_PATH]) {
    const request = apiRequest<unknown>(path);
    request.catch(() => undefined);
    early.set(path, request);
  }
}
function homeRequest<T>(path: string) {
  const started = early.get(path) as Promise<T> | undefined;
  early.delete(path);
  return started ? started.catch(() => apiRequest<T>(path)) : apiRequest<T>(path);
}

export function fetchDiscoverEvents() {
  return homeRequest<{ events: DiscoverEvent[] }>(DISCOVER_PATH);
}

/** Guide to events by other organizers, managed from the dashboard. */
export function fetchWhatsOn() {
  return homeRequest<WhatsOnGuide>(WHATS_ON_PATH);
}

export async function accessPrivateEvent(username: string, eventCode: string, eventId?: string, role: "attendee" | "speaker" = "attendee") {
  return apiRequest<{
    portalUrl: string;
    accessToken: string;
    expiresAt: string;
    eventId: string;
    guestId: string;
    username: string;
    role?: string;
  }>(
    "/api/private-events/access",
    {
      method: "POST",
      body: JSON.stringify({
        username: username.trim(),
        role,
        eventCode: eventCode.trim().toUpperCase(),
        ...(eventId ? { eventId } : {}),
      }),
    }
  );
}

export async function fetchPrivateConference(token: string) {
  return apiRequest<import("../types").PrivateConferenceData>(
    "/api/private-events/mobile",
    { method: "GET" },
    token
  );
}

export async function updatePrivateConferenceAgenda(token: string, sessionId: string, saved: boolean) {
  return apiRequest<{ savedSessionIds: string[] }>(
    "/api/private-events/mobile",
    { method: "POST", body: JSON.stringify({ sessionId, saved }) },
    token
  );
}

export async function submitPrivateConferenceQuestion(token: string, eventId: string, sessionId: string, body: string) {
  return apiRequest<{ question: { id: string } }>(
    "/api/private-events/questions",
    { method: "POST", body: JSON.stringify({ eventId, sessionId, body }) },
    token
  );
}

/** `released` is in the store now. `version` is the same one once it has reached every phone. Both null while nobody has to update. */
export function latestStoreVersion(platform: "ios" | "android") {
  return apiRequest<{ released: string | null; version: string | null; minimumOs: string | null }>(`/api/mobile/v1/app-version?platform=${platform}`);
}
