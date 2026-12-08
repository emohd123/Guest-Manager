/** Bound the wait without retrying a write whose result may already be stored. */
export async function requestTicketScan(url: string, body: unknown): Promise<Response> {
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    throw new Error("You are offline. Reconnect before checking this ticket.");
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    // Read the response inside the timeout as headers can arrive before the body.
    const text = await response.text();
    return new Response(text, { status: response.status, headers: response.headers });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("Confirmation timed out. The ticket may have been checked in. Verify its status before admitting the guest.");
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
