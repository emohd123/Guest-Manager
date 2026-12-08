import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, Modal, PanResponder, Pressable, ScrollView, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./typography";
import { useNativeStyles } from "./native-kit";
import { useAppAppearance } from "../features/appAppearance";
import { homeCategorySections } from "../features/discoveryFilters";
import { eventPrice, eventTitle, nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import type { DiscoverEvent } from "../types";

const categoryCells: Record<string, number> = {
  "": 0, concerts: 1, comedy: 2, theatre: 3, sports: 4, nightlife: 5,
  dining: 6, family: 7, exhibitions: 8, workshops: 9, attractions: 10,
};

function CategoryArtwork({ value }: { value: string; selected: boolean }) {
  const cell = categoryCells[value] ?? 10;
  // One locally bundled atlas: 4 columns x 3 rows, clipped without tinting.
  return <View testID="realistic-category-artwork" style={{ width: 40, height: 40, overflow: "hidden" }}>
    <Image accessible={false} source={require("../../assets/category-realistic-atlas-v1.png")} resizeMode="stretch" style={{ position: "absolute", width: 160, height: 120, left: -(cell % 4) * 40, top: -Math.floor(cell / 4) * 40 }} />
  </View>;
}

export function NativeDiscoveryHeader({ events, locale, category, day, onCategory, onDay, onOpen }: { events: DiscoverEvent[]; locale: AppLocale; category: string; day: string; onCategory: (value: string) => void; onDay: (value: string) => void; onOpen: (event: DiscoverEvent) => void }) {
  const s = useNativeStyles();
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const [index, setIndex] = useState(0);
  const touching = useRef(false);
  const categoryRail = useRef<ScrollView>(null);
  const categories = [{ key: "", title: ar ? "الكل" : "All" }, ...homeCategorySections(events, locale)];
  const [calendar, setCalendar] = useState(false);
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  // Horizontal gestures belong to the banner; vertical gestures still scroll
  // the event list. Capture movement before a child button can treat it as a tap.
  const swipe = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, gesture) => events.length > 1 && Math.abs(gesture.dx) > 12 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.3,
    onPanResponderGrant: () => { touching.current = true; },
    onPanResponderRelease: (_e, gesture) => {
      touching.current = false;
      if (events.length < 2 || Math.abs(gesture.dx) < 45 || Math.abs(gesture.dx) <= Math.abs(gesture.dy) * 1.3) return;
      const offset = (gesture.dx < 0 ? 1 : -1) * (ar ? -1 : 1);
      setIndex((previous) => (previous + offset + events.length) % events.length);
    },
    onPanResponderTerminate: () => { touching.current = false; },
  }), [events.length, ar]);
  useEffect(() => { if (events.length < 2) return; const timer = setInterval(() => { if (!touching.current) setIndex((previous) => (previous + 1) % events.length); }, 7000); return () => clearInterval(timer); }, [events.length, index]);
  const event = events[index % Math.max(events.length, 1)];
  const days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const chip = { borderRadius: 999, borderWidth: 1, borderColor: dark ? "#292929" : "#E2E8F0", paddingHorizontal: 14, minHeight: 36, justifyContent: "center" as const, alignItems: "center" as const };
  const selected = { backgroundColor: "#06B6D4", borderColor: "#06B6D4" };
  return <View testID="discovery-header" style={{ width: "100%" }}>
    {event ? <View testID="discovery-hero" style={{ width: "100%", alignSelf: "center", marginTop: 12, overflow: "hidden", backgroundColor: "#192334" }} {...swipe.panHandlers} onTouchStart={() => { touching.current = true; }} onTouchEnd={() => { touching.current = false; }} onTouchCancel={() => { touching.current = false; }}>
      <Pressable accessibilityRole="button" accessibilityLabel={eventTitle(event, locale)} onPress={() => onOpen(event)}>
        <View style={{ width: "100%", aspectRatio: 1.8, backgroundColor: "#192334" }}>{event.coverImageUrl ? <Image source={{ uri: event.coverImageUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : null}
          <LinearGradient colors={["transparent", "rgba(0,0,0,0.86)"]} style={{ position: "absolute", bottom: 0, left: 0, right: 0, paddingHorizontal: 12, paddingTop: 20, paddingBottom: 10, gap: 5 }}>
            <Text numberOfLines={1} style={{ color: "white", fontSize: 14, lineHeight: 20, fontWeight: "700", textAlign: ar ? "right" : "left" }}>{eventTitle(event, locale)}</Text>
            <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8 }}><Text numberOfLines={1} style={{ flex: 1, color: "#E2E8F0", fontSize: 10, lineHeight: 16, textAlign: ar ? "right" : "left" }}>{nativeEventDate(event.startsAt, locale, event.timezone)} · {(ar ? event.venueNameAr : null) || event.venueName || event.companyName}</Text><View style={{ backgroundColor: "#F1F5F9", paddingHorizontal: 9, paddingVertical: 4, borderRadius: 20, maxWidth: "45%" }}><Text numberOfLines={1} adjustsFontSizeToFit style={{ color: "#0F172A", fontSize: 11, fontWeight: "700" }}>{eventPrice(event, locale)}</Text></View></View>
          </LinearGradient>
        </View>
      </Pressable>
    </View> : null}
    <View style={{ flexDirection: ar ? "row-reverse" : "row", justifyContent: "center", gap: 8, padding: 12, borderBottomWidth: 1, borderColor: dark ? "#292929" : "#E2E8F0" }}>
      {[["today", ar ? "اليوم" : "Today"], ["tomorrow", ar ? "غدًا" : "Tomorrow"], ["date", /^\d{4}/.test(day) ? day : ar ? "اختر تاريخًا" : "Choose a date"]].map(([value, label]) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: value === day || value === "date" && /^\d{4}/.test(day) }} onPress={() => value === "date" ? setCalendar(true) : onDay(day === value ? "" : value)} style={[chip, value === day && selected]}><Text style={[s.body, { fontSize: 12, fontWeight: "900" }, value === day && { color: "white" }]}>{label}</Text></Pressable>)}
    </View>
    <ScrollView key={locale} ref={categoryRail} horizontal onContentSizeChange={() => { if (ar) categoryRail.current?.scrollToEnd({ animated: false }); }} showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexDirection: ar ? "row-reverse" : "row", padding: 12, gap: 8 }}>
      {categories.map(({ key: value, title }) => <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: value === category }} onPress={() => onCategory(value)} style={{ width: 76, alignItems: "center", gap: 7, paddingVertical: 8 }}>
        <LinearGradient colors={category === value ? ["#235CF5", "#2563EB"] : dark ? ["#344352", "#344352"] : ["#E5EDF7", "#E5EDF7"]} style={{ width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: category === value ? "#67E8F9" : "transparent" }}><View testID="category-icon" style={{ width: 38, height: 38, alignItems: "center", justifyContent: "center" }}><CategoryArtwork value={value} selected={category === value} /></View></LinearGradient>
        <Text numberOfLines={2} style={[s.body, { fontSize: 10, fontWeight: "700", lineHeight: 16, textAlign: "center" }]}>{title}</Text>
      </Pressable>)}
    </ScrollView>
    {day ? <Pressable accessibilityRole="button" onPress={() => onDay("")} style={{ paddingHorizontal: 16, paddingBottom: 12, minHeight: 44 }}><Text style={{ color: dark ? "#67E8F9" : "#007F99" }}>{ar ? "مسح التاريخ" : "Clear date filter"}</Text></Pressable> : null}
    <Modal visible={calendar} transparent animationType="fade" onRequestClose={() => setCalendar(false)}><View style={{ flex: 1, backgroundColor: "#0008", justifyContent: "center", padding: 24 }}><View style={s.card}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>{[-1, 1].map((offset) => <Pressable key={offset} accessibilityRole="button" accessibilityLabel={offset < 0 ? "Previous month" : "Next month"} onPress={() => setMonth(new Date(month.getFullYear(), month.getMonth() + offset, 1))} style={{ padding: 12 }}><Feather name={offset < 0 ? "chevron-left" : "chevron-right"} size={20} color={s.body.color} /></Pressable>)}<Text style={s.heading}>{month.toLocaleDateString(ar ? "ar-BH" : "en-BH", { month: "long", year: "numeric" })}</Text></View>
      <View style={{ flexDirection: "row", flexWrap: "wrap" }}>{Array.from({ length: month.getDay() + days }, (_, position) => { const date = position - month.getDay() + 1; return date < 1 ? <View key={position} style={{ width: "14.28%" }} /> : <Pressable key={position} accessibilityRole="button" onPress={() => { onDay(`${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(date).padStart(2, "0")}`); setCalendar(false); }} style={{ width: "14.28%", minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={s.body}>{date}</Text></Pressable>; })}</View>
      <Pressable accessibilityRole="button" onPress={() => setCalendar(false)} style={{ padding: 12 }}><Text style={s.body}>{ar ? "إغلاق" : "Close"}</Text></Pressable>
    </View></View></Modal>
  </View>;
}
