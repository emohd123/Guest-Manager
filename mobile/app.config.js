const fs = require("node:fs");
const path = require("node:path");
const base = require("./app.json");
const isNativeTest = process.env.ITICKET_APP_VARIANT === "nativeTest";
function normalizeUrl(value) {
  return value ? String(value).trim().replace(/\/+$/, "") : "";
}
const apiBaseUrl =
  normalizeUrl(process.env.EXPO_PUBLIC_API_URL) ||
  normalizeUrl(base.expo?.extra?.apiBaseUrl) ||
  "https://www.iticket.info";
const supabaseUrl = normalizeUrl(process.env.EXPO_PUBLIC_SUPABASE_URL) ||
  normalizeUrl(base.expo?.extra?.supabaseUrl) ||
  "https://qrjnbfvmjryzwlujiekt.supabase.co";
const supabasePublishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  base.expo?.extra?.supabasePublishableKey ||
  "sb_publishable_3RWttqnvIJP--xLZPae7CA_Lv6DhzOm";

module.exports = {
  ...base,
  expo: {
    ...base.expo,
    ...(isNativeTest ? { name: "iTicket Test", scheme: "iticket-test" } : {}),
    extra: { ...(base.expo.extra ?? {}), apiBaseUrl, supabaseUrl, supabasePublishableKey, appVariant: isNativeTest ? "nativeTest" : "production", pushConfigured: !isNativeTest },
    plugins: [...(base.expo.plugins ?? []), "expo-web-browser"],
    android: {
      ...base.expo.android,
      ...(isNativeTest ? { package: "info.iticket.app.test" } : {}),
      ...(!isNativeTest && fs.existsSync(path.join(__dirname, "google-services.json"))
        ? { googleServicesFile: "./google-services.json" }
        : {}),
    },
  },
};
