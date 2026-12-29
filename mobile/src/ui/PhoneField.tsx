import React, { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, TextInput as RNTextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Text } from "./typography";
import { direction, useNativeStyles } from "./native-kit";
import { COUNTRIES, flagOf, joinPhone, splitPhone } from "../features/countries";
import type { AppLocale } from "../features/nativeMarketplace";

/**
 * Mobile number with a country code picker (all countries, Bahrain first).
 * value / onChange use the saved form "+973 33334444" ("" when empty).
 */
export function PhoneField({ label, locale, value, country, onChange, onCountry }: { label: string; locale: AppLocale; value: string; country?: string | null; onChange: (value: string) => void; onCountry?: (iso: string) => void }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const initial = useMemo(() => splitPhone(value, country), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [iso, setIso] = useState(initial.iso);
  const [number, setNumber] = useState(initial.number);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = COUNTRIES.find((c) => c.iso === iso) ?? COUNTRIES[0];
  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => c.en.toLowerCase().includes(q) || c.ar.includes(q) || c.dial.startsWith(q) || c.iso.toLowerCase() === q);
  }, [query]);
  const pick = (next: string) => { setIso(next); setOpen(false); setQuery(""); onCountry?.(next); onChange(joinPhone(next, number)); };

  return <View style={{ gap: 7 }}>
    <Text style={[s.body, direction(locale)]}>{label}</Text>
    <View style={{ flexDirection: "row", gap: 8 }}>
      <Pressable accessibilityRole="button" accessibilityLabel={ar ? `رمز الدولة ${selected.ar} +${selected.dial}` : `Country code ${selected.en} +${selected.dial}`} onPress={() => setOpen(true)} style={[s.input, { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 14 }]}>
        <Text style={{ fontSize: 20 }}>{flagOf(selected.iso)}</Text>
        <Text style={{ color: s.input.color, fontWeight: "800", fontSize: 15 }}>+{selected.dial}</Text>
        <Feather name="chevron-down" size={16} color="#7E8EA7" />
      </Pressable>
      <RNTextInput accessibilityLabel={label} value={number} onChangeText={(text) => { const next = text.replace(/[^\d\s-]/g, ""); setNumber(next); onChange(joinPhone(iso, next)); }} keyboardType="phone-pad" textContentType="telephoneNumber" autoComplete="tel" placeholder={selected.iso === "BH" ? "3333 4444" : ar ? "رقم الهاتف" : "Mobile number"} placeholderTextColor="#7E8EA7" style={[s.input, { flex: 1, minWidth: 0, textAlign: "left" }]} />
    </View>
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={() => setOpen(false)}>
      <View style={{ flex: 1, backgroundColor: "white", paddingTop: 16 }}>
        <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingBottom: 10 }}>
          <Text style={{ fontSize: 20, fontWeight: "900", color: "#020617" }}>{ar ? "اختر الدولة" : "Choose country"}</Text>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)} hitSlop={10}><Text style={{ color: "#0E7490", fontWeight: "900", fontSize: 16 }}>{ar ? "إغلاق" : "Close"}</Text></Pressable>
        </View>
        <View style={{ marginHorizontal: 18, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: "#E2E8F0", borderRadius: 14, paddingHorizontal: 12 }}>
          <Feather name="search" size={16} color="#94A3B8" />
          <RNTextInput value={query} onChangeText={setQuery} autoFocus autoCorrect={false} placeholder={ar ? "ابحث عن دولة أو رمز" : "Search country or code"} placeholderTextColor="#94A3B8" style={{ flex: 1, minHeight: 46, fontSize: 16, color: "#020617", textAlign: ar ? "right" : "left" }} />
        </View>
        <FlatList
          data={list}
          keyExtractor={(c) => c.iso}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={30}
          renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => pick(item.iso)} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, paddingHorizontal: 18, minHeight: 52, backgroundColor: item.iso === iso ? "#ECFEFF" : "white", borderBottomWidth: 1, borderColor: "#F1F5F9" }}>
            <Text style={{ fontSize: 22 }}>{flagOf(item.iso)}</Text>
            <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, color: "#0F172A", textAlign: ar ? "right" : "left" }}>{ar ? item.ar : item.en}</Text>
            <Text style={{ fontSize: 15, color: "#64748B", fontWeight: "700" }}>+{item.dial}</Text>
          </Pressable>}
          ListEmptyComponent={<Text style={{ padding: 18, color: "#64748B" }}>{ar ? "لا توجد نتائج" : "No matches"}</Text>}
        />
      </View>
    </Modal>
  </View>;
}
