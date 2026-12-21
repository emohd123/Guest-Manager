import crypto from "crypto";

/**
 * Walk-in quick buy: the buyer's browser makes a random key and sends it with
 * the order. Only its hash is saved on the order, so whoever holds the key
 * (the same phone) can see that order's ticket QR codes after paying.
 */
export function readWalkInKey(value: unknown) {
  return typeof value === "string" && /^[a-f0-9]{32,128}$/i.test(value) ? value.toLowerCase() : null;
}

export function hashWalkInKey(key: string) {
  return crypto.createHash("sha256").update(key).digest("hex");
}

export function walkInKeyMatches(key: string, storedHash: unknown) {
  if (typeof storedHash !== "string" || storedHash.length !== 64) return false;
  const given = Buffer.from(hashWalkInKey(key), "hex");
  const stored = Buffer.from(storedHash, "hex");
  return given.length === stored.length && crypto.timingSafeEqual(given, stored);
}
