import React, { useRef, useState } from "react";
import { ActivityIndicator, Alert, Linking, Modal, Pressable, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import { Text } from "./typography";
import { PaymentWebView } from "./PaymentWebView";
import { useNativeStyles } from "./native-kit";
import type { AppLocale } from "../features/nativeMarketplace";

/** What the iTicket result page reported once the bank sent the customer back. */
export type InAppPaymentOutcome = { status: string; message: string; order: string | null };

/**
 * Shows the bank's hosted payment page (BENEFIT or Mastercard Gateway) inside the
 * app instead of an external browser. Card details are still typed only on the
 * bank's own page. When the bank sends the customer back to the iTicket result
 * page (/checkout/benefit-result), the sheet closes and the app shows the result.
 * The result page's status is only used for display: tickets come from the
 * server, which confirms the payment with the bank itself.
 */
export function InAppPaymentSheet({ url, siteHost, locale, onFinish }: { url: string | null; siteHost: string; locale: AppLocale; onFinish: (outcome: InAppPaymentOutcome | null) => void }) {
  const s = useNativeStyles();
  const insets = useSafeAreaInsets();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [loading, setLoading] = useState(true);
  const finished = useRef(false);
  const lastUrl = useRef<string | null>(null);
  if (url !== lastUrl.current) { lastUrl.current = url; finished.current = false; }

  function resultFrom(target: string): InAppPaymentOutcome | null {
    try {
      const parsed = new URL(target);
      const sameSite = parsed.hostname === siteHost || parsed.hostname.replace(/^www\./, "") === siteHost.replace(/^www\./, "");
      if (!sameSite || parsed.pathname !== "/checkout/benefit-result") return null;
      return { status: parsed.searchParams.get("status") ?? "failed", message: parsed.searchParams.get("message") ?? "", order: parsed.searchParams.get("order") };
    } catch { return null; }
  }
  function finish(outcome: InAppPaymentOutcome | null) {
    if (finished.current) return;
    finished.current = true;
    onFinish(outcome);
  }
  function check(target: string) {
    const outcome = resultFrom(target);
    if (outcome) { finish(outcome); return true; }
    return false;
  }
  function askToClose() {
    Alert.alert(
      tr("Cancel payment?", "إلغاء الدفع؟"),
      tr("Your tickets are not booked until the payment is finished.", "لن يتم حجز تذاكرك حتى يكتمل الدفع."),
      [
        { text: tr("Keep paying", "متابعة الدفع"), style: "cancel" },
        { text: tr("Cancel payment", "إلغاء الدفع"), style: "destructive", onPress: () => finish(null) },
      ],
    );
  }

  return <Modal visible={Boolean(url)} animationType="slide" onRequestClose={askToClose}>
    <View style={[s.root, { flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }]}>
      <View style={[s.header, { flexDirection: ar ? "row-reverse" : "row" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Cancel payment", "إلغاء الدفع")} onPress={askToClose} hitSlop={10} style={{ minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" }}>
          <Feather name="x" size={24} color="#0891B2" />
        </Pressable>
        <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6 }}>
          <Feather name="lock" size={14} color="#0891B2" />
          <Text style={s.heading}>{tr("Secure payment", "دفع آمن")}</Text>
        </View>
        <View style={{ minWidth: 44 }} />
      </View>
      <View style={{ flex: 1, backgroundColor: "#FFFFFF" }}>
        {url ? <PaymentWebView
          source={{ uri: url }}
          style={{ flex: 1, backgroundColor: "#FFFFFF" }}
          originWhitelist={["https://*", "http://*", "about:*"]}
          javaScriptEnabled
          domStorageEnabled
          thirdPartyCookiesEnabled
          sharedCookiesEnabled
          setSupportMultipleWindows={false}
          javaScriptCanOpenWindowsAutomatically
          mixedContentMode="never"
          onLoadStart={() => setLoading(true)}
          onLoadEnd={() => setLoading(false)}
          onShouldStartLoadWithRequest={(request: { url: string }) => {
            if (check(request.url)) return false;
            // Bank-app links (for example intent: or a wallet app) open outside;
            // everything on the web, including 3-D Secure pages, stays inside.
            if (!/^(https?:|about:|data:|blob:)/i.test(request.url)) { void Linking.openURL(request.url).catch(() => undefined); return false; }
            return true;
          }}
          onNavigationStateChange={(state: { url: string }) => { check(state.url); }}
        /> : null}
        {loading ? <View pointerEvents="none" style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator size="large" color="#0891B2" />
        </View> : null}
      </View>
    </View>
  </Modal>;
}
