/** Shared by the website's server and the visitor's browser: cleans the text of a problem before it is kept. */

/** Removes anything that points to a person or opens something: emails, phone numbers, keys, ticket codes, address extras. */
export function scrub(text: string) {
  return text
    // Database errors end with the values that were being saved.
    .replace(/\bparams:[\s\S]*?(?=\n\s+at |$)/gi, "params: [removed]")
    // Built files can have an @ in their name; those say where the fault is.
    .replace(/[\w.+-]+(?:@|%40)(?![\w.-]+\.js\b)[\w-]+\.[\w.-]+/gi, "[email]")
    .replace(/\beyJ[\w-]+\.[\w-]+(?:\.[\w-]+)?/g, "[key]")
    .replace(/\b(?:re|sk|pk|sb|whsec)_[\w-]{8,}/g, "[key]")
    .replace(/\b(Bearer|Basic)\s+[\w.+/=-]+/gi, "$1 [key]")
    .replace(/ExponentPushToken\[[^\]]*\]/g, "[phone]")
    .replace(/(https?:\/\/[^\s?#)"']+)[?#][^\s)"']*/g, "$1")
    .replace(/\/\/[^\s/:@]+:[^\s/@]+@/g, "//[key]@")
    // iTicket order numbers stay, so staff can find the order.
    .replace(/(?<![\w-])\+?\d[\d ()-]{6,}\d(?![\w-])/g, "[number]")
    .replace(/\b[A-Za-z0-9_-]{40,}\b/g, "[code]");
}

/** The same problem for two people must read the same, so the parts that differ are taken out. */
export function sameProblemKey(text: string) {
  return text
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, "#")
    .replace(/\bORD-[\w-]+/g, "#")
    .replace(/\d+/g, "#")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase()
    .slice(0, 300);
}

/** Which part of iTicket an address belongs to. */
export function areaOf(path: string) {
  if (/\/api\/(orders|payments|stripe)|\/checkout/.test(path)) return "payment";
  if (/scan|check-?in|pair|staff|walkup/.test(path)) return "door staff";
  if (/^\/dashboard|\/api\/(trpc|dashboard)|organizer/.test(path)) return "organizer";
  if (/guest-list|private-event/.test(path)) return "host";
  return "customer";
}

/** Not faults of iTicket: a lost connection, a browser add-on, a page that was closed, a notice from Node.js itself, the Instagram or Facebook app's own browser scripts. */
export function isNoise(text: string) {
  return /^\(node:\d+\) (\[\w+\] )?(Experimental|Deprecation)Warning:|iabjs:\/\/|Java object is gone|ResizeObserver loop|^Script error\.?$|Failed to fetch|Load failed|NetworkError|Network request failed|Network error\. Check|AbortError|aborted|chrome-extension:|moz-extension:|safari-(web-)?extension:|Non-Error promise rejection captured|__firefox__|webkit\.messageHandlers|NEXT_REDIRECT|NEXT_NOT_FOUND|NEXT_HTTP_ERROR|DYNAMIC_SERVER_USAGE/i.test(text);
}
