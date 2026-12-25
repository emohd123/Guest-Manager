import React, { useEffect, useRef } from "react";
import { ActivityIndicator, Animated, BackHandler, Easing, Image, Platform, Pressable, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";

/** A small panel over the locked app. It has no close button: the only way on is its button, or what `children` offers. */
export function UpdatePanel({ locale, title, body, button, busy = false, onPress, children }: { locale: AppLocale; title: string; body: string; button: string; busy?: boolean; onPress: () => void; children?: React.ReactNode }) {
  const { dark } = useAppAppearance();
  const insets = useSafeAreaInsets();
  const rise = useRef(new Animated.Value(0)).current;
  const ar = locale === "ar";
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#22D3EE" : "#0891B2", onAccent = dark ? "#06212A" : "#FFFFFF", border = dark ? "#292929" : "#E2E8F0";
  const text = { writingDirection: ar ? "rtl" as const : "ltr" as const, textAlign: ar ? "right" as const : "left" as const };

  useEffect(() => {
    Animated.timing(rise, { toValue: 1, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: Platform.OS !== "web" }).start();
    // Android back must not move the app behind the panel.
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { BackHandler.exitApp(); return true; });
    return () => listener.remove();
  }, [rise]);

  return <View accessibilityViewIsModal style={[StyleSheet.absoluteFill, { justifyContent: "flex-end" }]}>
    <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(2,6,23,0.55)", opacity: rise }]} />
    <Animated.View style={{ width: "100%", maxWidth: 560, alignSelf: "center", borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: dark ? "#181C2A" : "#FFFFFF", paddingHorizontal: 20, paddingTop: 22, paddingBottom: insets.bottom + (children ? 8 : 20), transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [320, 0] }) }] }}>
      <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 14 }}>
        <Image accessible={false} source={require("../../assets/iticket-icon.png")} style={{ width: 56, height: 56, borderRadius: 14, borderWidth: 1, borderColor: border }} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text accessibilityRole="header" maxFontSizeMultiplier={1.3} style={[{ color: fg, fontWeight: "800", fontSize: 19, lineHeight: ar ? 32 : 25, letterSpacing: ar ? 0 : -0.3 }, text]}>{title}</Text>
          <Text maxFontSizeMultiplier={1.3} style={[{ color: muted, fontSize: 14, lineHeight: ar ? 24 : 20 }, text]}>{body}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={button} accessibilityState={{ busy }} disabled={busy} onPress={onPress} style={({ pressed }) => ({ marginTop: 18, minHeight: 52, borderRadius: 18, backgroundColor: accent, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
        {busy ? <ActivityIndicator color={onAccent} /> : <Text maxFontSizeMultiplier={1.2} style={{ color: onAccent, fontWeight: "800", fontSize: 16 }}>{button}</Text>}
      </Pressable>
      {children}
    </Animated.View>
  </View>;
}
