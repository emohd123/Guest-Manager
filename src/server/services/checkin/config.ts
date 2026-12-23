import { createHash, randomBytes } from "node:crypto";

function parseNumber(name: string, fallback: number) {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Without its own secret, scanner tokens are signed with one made from the server key, never with a value written in this public code. */
function deviceJwtSecret() {
  const own = process.env.MOBILE_DEVICE_JWT_SECRET?.trim();
  if (own) return own;
  const serverKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (serverKey) return createHash("sha256").update(`mobile-device-jwt:${serverKey}`).digest("hex");
  return randomBytes(32).toString("hex");
}

export const checkinV2Config = {
  enabled: process.env.CHECKIN_APP_V2_ENABLED
    ? process.env.CHECKIN_APP_V2_ENABLED === "true"
    : true,
  deviceJwtSecret: deviceJwtSecret(),
  onlineThresholdSeconds: parseNumber("MOBILE_ONLINE_THRESHOLD_SECONDS", 90),
  pairQrTtlSeconds: parseNumber("MOBILE_PAIR_QR_TTL_SECONDS", 120),
  iosUrl: process.env.NEXT_PUBLIC_MOBILE_IOS_URL ?? "",
  androidUrl: process.env.NEXT_PUBLIC_MOBILE_ANDROID_URL ?? "",
};
