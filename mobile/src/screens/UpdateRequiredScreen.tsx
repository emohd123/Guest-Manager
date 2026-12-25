import React, { useEffect, useState } from "react";
import { BackHandler, Linking, Platform, Pressable, StatusBar, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Text } from "../ui/typography";
import { KeyboardLift } from "../ui/KeyboardLift";
import { UpdatePanel } from "../ui/UpdatePanel";
import { NativeAccountScreen } from "./NativeAccountScreen";
import { getApiBaseUrl } from "../config";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";

const copy = {
  en: {
    title: "Update iTicket to continue",
    body: "A new version is ready. Your tickets still open without updating.",
    store: { ios: "Update on the App Store", android: "Update on Google Play" },
    tickets: "Open my tickets", back: "Back",
  },
  ar: {
    title: "حدّث تطبيق iTicket للمتابعة",
    body: "يتوفر إصدار جديد. يمكنك فتح تذاكرك من دون تحديث.",
    store: { ios: "التحديث من App Store", android: "التحديث من Google Play" },
    tickets: "فتح تذاكري", back: "رجوع",
  },
} as const;

/** A small panel over the app while the store has a newer version. Only My tickets opens, for people already at the door. */
export function UpdateRequiredScreen({ locale, onStore }: { locale: AppLocale; onStore: () => void }) {
  const { dark } = useAppAppearance();
  const insets = useSafeAreaInsets();
  const [tickets, setTickets] = useState(false);
  const c = copy[locale], ar = locale === "ar";
  const fg = dark ? "#F1F5F9" : "#101B32", border = dark ? "#292929" : "#E2E8F0";
  const row = ar ? "row-reverse" as const : "row" as const;

  useEffect(() => {
    if (!tickets) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { setTickets(false); return true; });
    return () => listener.remove();
  }, [tickets]);

  // A new password and the policies open in the browser. Every other link leads into the closed app, so it returns to the panel.
  const openPage = (path: string) => {
    if (/^\/(forgot-password|privacy-policy|refund-policy)/.test(path)) void Linking.openURL(`${getApiBaseUrl()}${path}`).catch(() => undefined);
    else setTickets(false);
  };

  if (tickets) return <View style={[StyleSheet.absoluteFill, { backgroundColor: dark ? "#000000" : "#FFFFFF", paddingTop: insets.top, paddingBottom: insets.bottom }]}>
    <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
    <KeyboardLift>
      <View style={{ height: 56, flexDirection: row, alignItems: "center", paddingHorizontal: 8, borderBottomWidth: 1, borderColor: border }}>
        <Pressable accessibilityRole="button" onPress={() => setTickets(false)} style={{ minHeight: 44, paddingHorizontal: 8, flexDirection: row, alignItems: "center", gap: 4 }}>
          <Feather name={ar ? "chevron-right" : "chevron-left"} size={22} color={fg} />
          <Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{c.back}</Text>
        </Pressable>
      </View>
      <NativeAccountScreen wallet locale={locale} onStaff={() => setTickets(false)} onOpenPage={openPage} />
    </KeyboardLift>
  </View>;

  return <UpdatePanel locale={locale} title={c.title} body={c.body} button={Platform.OS === "ios" ? c.store.ios : c.store.android} onPress={onStore}>
    <Pressable accessibilityRole="button" onPress={() => setTickets(true)} style={({ pressed }) => ({ marginTop: 4, minHeight: 48, flexDirection: row, gap: 8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
      <MaterialCommunityIcons name="ticket-confirmation-outline" size={19} color={fg} />
      <Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{c.tickets}</Text>
    </Pressable>
  </UpdatePanel>;
}
