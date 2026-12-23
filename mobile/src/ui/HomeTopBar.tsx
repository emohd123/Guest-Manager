import React from "react";
import { Animated, Pressable, StyleSheet, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Text } from "./typography";
import { BrandWordmark } from "./BrandWordmark";
import type { AppLocale } from "../features/nativeMarketplace";

const ROW = 56;

/** How far the page scrolls while the bar turns from clear to solid. It is solid before the event's name reaches it. */
export function topBarFade(heroHeight: number, topInset: number) {
  const end = Math.max(90, Math.min(190, heroHeight - topInset - ROW - 320));
  return { start: Math.round(end * 0.25), end };
}

/** The logo and round buttons over the featured pictures. Scrolling down slowly turns them into the app's normal bar. */
export function HomeTopBar({ scrollY, fade, topInset, locale, dark, userInitial, colors, onAppearance, onLanguage, onAccount }: {
  scrollY: Animated.Value; fade: { start: number; end: number }; topInset: number; locale: AppLocale; dark: boolean; userInitial: string | null;
  colors: { background: string; border: string; icon: string }; onAppearance: () => void; onLanguage: () => void; onAccount: () => void;
}) {
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const;
  const solid = scrollY.interpolate({ inputRange: [fade.start, fade.end], outputRange: [0, 1], extrapolate: "clamp" });
  // The logo and icons swap colour quickly around the middle, so they stay easy to read.
  const middle = (fade.start + fade.end) / 2;
  const swap = [middle - 14, middle + 14];
  const clear = scrollY.interpolate({ inputRange: swap, outputRange: [1, 0], extrapolate: "clamp" });
  const normal = scrollY.interpolate({ inputRange: swap, outputRange: [0, 1], extrapolate: "clamp" });

  // Both looks are drawn on top of each other, and one fades into the other.
  const button = (label: string, onPress: () => void, icon: (color: string) => React.ReactNode) => <Pressable accessibilityRole="button" accessibilityLabel={label} hitSlop={4} onPress={onPress} style={{ width: 40, height: 40 }}>
    <Animated.View style={[styles.circle, { backgroundColor: "#0F172A73", borderColor: "#FFFFFF40", opacity: clear }]}>{icon("#FFFFFF")}</Animated.View>
    <Animated.View style={[styles.circle, { backgroundColor: colors.background, borderColor: colors.border, opacity: normal }]}>{icon(colors.icon)}</Animated.View>
  </Pressable>;

  return <View testID="home-top-bar" pointerEvents="box-none" style={{ position: "absolute", top: 0, left: 0, right: 0, height: topInset + ROW, paddingTop: topInset, paddingHorizontal: 14, flexDirection: row, alignItems: "center", justifyContent: "space-between" }}>
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, borderBottomWidth: 1, borderColor: colors.border, opacity: solid }]} />
    <View pointerEvents="none">
      <Animated.View style={{ opacity: clear }}><BrandWordmark onPicture /></Animated.View>
      <Animated.View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, { opacity: normal }]}><BrandWordmark small /></Animated.View>
    </View>
    <View style={{ flexDirection: row, alignItems: "center", gap: 8 }}>
      {button(ar ? "تبديل الوضع الفاتح والداكن" : "Toggle light and dark mode", onAppearance, (color) => <Feather name={dark ? "sun" : "moon"} size={17} color={color} />)}
      {button(ar ? "English" : "العربية", onLanguage, (color) => <Text style={{ color, fontSize: ar ? 12 : 17, lineHeight: ar ? 18 : 27, fontWeight: "700" }}>{ar ? "EN" : "ع"}</Text>)}
      {button(userInitial ? (ar ? "حسابي" : "Account") : ar ? "دخول" : "Login", onAccount, (color) => userInitial ? <Text style={{ color, fontSize: 15, fontWeight: "900" }}>{userInitial}</Text> : <Feather name="user" size={18} color={color} />)}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  circle: { position: "absolute", top: 0, left: 0, width: 40, height: 40, borderRadius: 20, borderWidth: 1, alignItems: "center", justifyContent: "center" },
});
