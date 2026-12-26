import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type TextInputProps } from "react-native";
import { Text, TextInput } from "./typography";
import { page } from "./page";
import type { AppLocale } from "../features/nativeMarketplace";
import { useAppAppearance } from "../features/appAppearance";
export const nativeStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" }, content: { ...page(), padding: 16, paddingBottom: 96, gap: 16 },
  card: { padding: 18, borderRadius: 20, borderWidth: 1, borderColor: "#E2E8F0", backgroundColor: "white", gap: 10 },
  title: { fontSize: 27, fontWeight: "900", lineHeight: 35, color: "#0F172A" }, heading: { fontSize: 19, fontWeight: "900", color: "#0F172A", lineHeight: 28 },
  body: { fontSize: 15, lineHeight: 25, color: "#475569" }, muted: { fontSize: 13, lineHeight: 22, color: "#64748B" },
  error: { backgroundColor: "#FFF1E5", borderRadius: 14, padding: 14, color: "#8C2D13", lineHeight: 24 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: 8, alignItems: "center" },
  button: { minHeight: 44, backgroundColor: "#0891B2", paddingVertical: 12, paddingHorizontal: 18, borderRadius: 999, alignItems: "center", justifyContent: "center" },
  secondary: { backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#E2E8F0" }, buttonText: { color: "white", fontSize: 14, fontWeight: "900", textAlign: "center" },
  input: { color: "#0F172A", fontSize: 14, padding: 14, minHeight: 48, backgroundColor: "white", borderColor: "#E2E8F0", borderWidth: 1, borderRadius: 999 },
  header: { minHeight: 60, paddingHorizontal: 18, backgroundColor: "white", borderBottomWidth: 1, borderColor: "#E2E8F0", flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
});
const darkStyles = StyleSheet.create({ ...nativeStyles,
  root: { ...nativeStyles.root, backgroundColor: "#000000" },
  header: { ...nativeStyles.header, backgroundColor: "#000000", borderColor: "#292929" },
  card: { ...nativeStyles.card, backgroundColor: "#111111", borderColor: "#292929" },
  title: { ...nativeStyles.title, color: "#F1F5F9" }, heading: { ...nativeStyles.heading, color: "#F1F5F9" },
  body: { ...nativeStyles.body, color: "#CBD5E1" }, muted: { ...nativeStyles.muted, color: "#A4B4CB" },
  input: { ...nativeStyles.input, color: "#F1F5F9", backgroundColor: "#161616", borderColor: "#525252" },
  secondary: { ...nativeStyles.secondary, backgroundColor: "#111111", borderColor: "#292929" },
});
export const useNativeStyles = () => useAppAppearance().dark ? darkStyles : nativeStyles;
export function direction(locale: AppLocale) { return { writingDirection: locale === "ar" ? "rtl" as const : "ltr" as const, textAlign: locale === "ar" ? "right" as const : "left" as const }; }
export function NativeButton({ title, onPress, busy, secondary, disabled, expanded }: { title: string; onPress: () => void; busy?: boolean; secondary?: boolean; disabled?: boolean; expanded?: boolean }) {
  const styles = useNativeStyles();
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy, ...(expanded === undefined ? {} : { expanded }) }} disabled={disabled || busy} onPress={onPress} style={[styles.button, secondary && styles.secondary, (disabled || busy) && { opacity: 0.5 }]}>{busy ? <ActivityIndicator color={secondary ? "#0891B2" : "white"} /> : <Text style={[styles.buttonText, secondary && { color: styles.body.color }]}>{title}</Text>}</Pressable>;
}
export function NativeField({ label, locale = "en", ...props }: TextInputProps & { label: string; locale?: AppLocale }) {
  const styles = useNativeStyles();
  return <View style={{ gap: 7 }}><Text style={[styles.body, direction(locale)]}>{label}</Text><TextInput accessibilityLabel={label} placeholderTextColor="#7E8EA7" style={[styles.input, direction(locale)]} {...props} /></View>;
}
