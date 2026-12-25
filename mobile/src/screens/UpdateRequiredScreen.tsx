import React, { useEffect, useRef, useState } from "react";
import { Animated, BackHandler, Easing, Image, Linking, Platform, Pressable, StatusBar, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { Text } from "../ui/typography";
import { KeyboardLift } from "../ui/KeyboardLift";
import { NativeAccountScreen } from "./NativeAccountScreen";
import { getApiBaseUrl } from "../config";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";
import { openStore } from "../features/requiredUpdate";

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

/** A small panel over the app that can't be closed until it is updated. Only My tickets opens, for people already at the door. */
export function UpdateRequiredScreen({ locale }: { locale: AppLocale }) {
  const { dark } = useAppAppearance();
  const insets = useSafeAreaInsets();
  const [tickets, setTickets] = useState(false);
  const rise = useRef(new Animated.Value(0)).current;
  const c = copy[locale], ar = locale === "ar";
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#22D3EE" : "#0891B2", onAccent = dark ? "#06212A" : "#FFFFFF", border = dark ? "#292929" : "#E2E8F0";
  const row = ar ? "row-reverse" as const : "row" as const;
  const text = { writingDirection: ar ? "rtl" as const : "ltr" as const, textAlign: ar ? "right" as const : "left" as const };

  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
  }, [rise]);

  // Android back must not move the app behind the panel: it leaves My tickets, or the app.
  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (tickets) setTickets(false); else BackHandler.exitApp();
      return true;
    });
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

  return <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}>
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(2,6,23,0.55)", opacity: rise }]} />
    <Animated.View style={{ width: "100%", maxWidth: 560, alignSelf: "center", borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: dark ? "#181C2A" : "#FFFFFF", paddingHorizontal: 20, paddingTop: 22, paddingBottom: insets.bottom + 8, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] }}>
      <View style={{ flexDirection: row, alignItems: "center", gap: 14 }}>
        <Image accessible={false} source={require("../../assets/iticket-icon.png")} style={{ width: 56, height: 56, borderRadius: 14, borderWidth: 1, borderColor: border }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[{ color: fg, fontWeight: "800", fontSize: 19, lineHeight: ar ? 32 : 25, letterSpacing: ar ? 0 : -0.3 }, text]}>{c.title}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[{ color: muted, fontSize: 14, lineHeight: ar ? 24 : 20 }, text]}>{c.body}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={() => void openStore()} style={({ pressed }) => ({ marginTop: 18, minHeight: 52, borderRadius: 18, backgroundColor: accent, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}><Text maxFontSizeMultiplier={1.2} style={{ color: onAccent, fontWeight: "800", fontSize: 16 }}>{Platform.OS === "ios" ? c.store.ios : c.store.android}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setTickets(true)} style={({ pressed }) => ({ marginTop: 4, minHeight: 48, flexDirection: row, gap: 8, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.6 : 1 })}>
        <MaterialCommunityIcons name="ticket-confirmation-outline" size={19} color={fg} />
        <Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{c.tickets}</Text>
      </Pressable>
    </Animated.View>
  </View>;
}
