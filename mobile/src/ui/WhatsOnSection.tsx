import React, { useEffect, useRef, useState } from "react";
import { FlatList, Image, Linking, Modal, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";
import { bahrainDate, discoveryCategories } from "../features/discoveryFilters";
import type { AppLocale } from "../features/nativeMarketplace";
import { fetchWhatsOn } from "../api/mobileClient";
import { whatsOnDates, whatsOnDay, whatsOnSource, type WhatsOnItem } from "../features/whatsOn";

const CACHE_KEY = "iticket_whats_on_v1";

/** The list from the dashboard. The last copy shows straight away while a fresh one loads. */
function useWhatsOn(refreshing: boolean) {
  const [items, setItems] = useState<WhatsOnItem[]>([]);
  const request = useRef(0);
  const loaded = useRef(false);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(CACHE_KEY).then((value) => {
      const saved: unknown = value ? JSON.parse(value) : null;
      if (active && !loaded.current && Array.isArray(saved)) setItems(saved as WhatsOnItem[]);
    }).catch(() => undefined);
    return () => { active = false; request.current += 1; };
  }, []);
  // Loads when the screen opens and again each time the person pulls to refresh.
  useEffect(() => {
    if (!refreshing && request.current > 0) return;
    const id = ++request.current;
    void fetchWhatsOn().then((result) => {
      if (id !== request.current) return;
      loaded.current = true;
      setItems(result.items);
      void AsyncStorage.setItem(CACHE_KEY, JSON.stringify(result.items)).catch(() => undefined);
    }).catch(() => undefined);
  }, [refreshing]);
  return items;
}

export function WhatsOnSection({ locale, category, refreshing, showEmpty, onListEvent }: { locale: AppLocale; category: string; refreshing: boolean; showEmpty: boolean; onListEvent: () => void }) {
  const { dark } = useAppAppearance();
  const { width } = useWindowDimensions();
  const [open, setOpen] = useState<WhatsOnItem | null>(null);
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#67E8F9" : "#007F99";
  const surface = dark ? "#181818" : "#F1F5FC", block = dark ? "#111111" : "#E5EBF5";
  const all = useWhatsOn(refreshing);
  const today = bahrainDate(new Date());
  const items = all.filter((item) => item.to >= today && (!category || item.category === category));
  const soon = bahrainDate(new Date(Date.now() + 7 * 86400000));
  const now = items.filter((item) => item.from <= soon), later = items.filter((item) => item.from > soon);
  const label = (item: WhatsOnItem) => { const found = discoveryCategories.find(([key]) => key === item.category); return ar ? found?.[2] : found?.[1]; };
  const title = (item: WhatsOnItem) => (ar && item.titleAr) || item.title;
  const venue = (item: WhatsOnItem) => (ar && item.venueAr) || item.venue;
  const illustration = ar ? "صورة توضيحية" : "Illustration photo";
  const cardWidth = Math.min(300, width * 0.66);
  if (!items.length) return showEmpty && !refreshing ? <Text style={{ color: muted, paddingHorizontal: 16, fontSize: 13, textAlign: align }}>{ar ? "لا توجد فعاليات هنا حاليًا." : "No events here right now."}</Text> : null;
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: fg, fontSize: 14, fontWeight: "800", paddingHorizontal: 16, marginBottom: 10, textAlign: align }}>{text}</Text>;
  return <View testID="whats-on" style={{ paddingBottom: 12 }}>
    <View style={{ paddingHorizontal: 16, marginBottom: 14, gap: 3 }}>
      <Text accessibilityRole="header" style={{ color: fg, fontSize: 19, lineHeight: 27, fontWeight: "800", textAlign: align }}>{ar ? "ماذا يحدث في البحرين" : "What's on in Bahrain"}</Text>
      <Text style={{ color: muted, fontSize: 12, lineHeight: 18, textAlign: align }}>{ar ? "دليل للفعاليات في البحرين. تذاكر هذه الفعاليات لا تُباع في iTicket." : "A guide to events by other organizers. Not sold on iTicket."}</Text>
    </View>
    {now.length ? <>{heading(ar ? "هذا الأسبوع" : "This week")}
      <FlatList horizontal inverted={ar} data={now} keyExtractor={(item) => item.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }} style={{ marginBottom: 22 }} renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => setOpen(item)} style={{ width: cardWidth, borderRadius: 12, overflow: "hidden", backgroundColor: surface }}>
        <View style={{ height: 150, backgroundColor: block }}><Image source={{ uri: item.imageUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
          {!item.officialImage ? <View style={{ position: "absolute", bottom: 6, right: 6, backgroundColor: "#000000A6", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}><Text style={{ color: "white", fontSize: 9 }}>{illustration}</Text></View> : null}
          <View style={{ position: "absolute", top: 8, flexDirection: "row", gap: 6, ...(ar ? { right: 8 } : { left: 8 }) }}>
            <View style={{ backgroundColor: "#F1F5F9", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: "#0F172A", fontSize: 10, fontWeight: "700" }}>{label(item)}</Text></View>
            {item.free ? <View style={{ backgroundColor: "#0F172ABF", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: "white", fontSize: 10, fontWeight: "700" }}>{ar ? "دخول مجاني" : "Free entry"}</Text></View> : null}
          </View>
        </View>
        <View style={{ padding: 11, gap: 3 }}>
          <Text numberOfLines={1} style={{ color: fg, fontSize: 14, lineHeight: 21, fontWeight: "800", textAlign: align }}>{title(item)}</Text>
          <Text numberOfLines={1} style={{ color: accent, fontSize: 11, lineHeight: 17, fontWeight: "700", textAlign: align }}>{whatsOnDates(item, locale)}</Text>
          <Text numberOfLines={1} style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{venue(item)}</Text>
        </View>
      </Pressable>} /></> : null}
    {later.length ? <>{heading(ar ? "قريبًا" : "Coming up")}
      <View style={{ paddingHorizontal: 16, gap: 9 }}>{later.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => setOpen(item)} style={{ flexDirection: row, alignItems: "center", borderRadius: 12, overflow: "hidden", backgroundColor: surface, minHeight: 66 }}>
        <View style={{ width: 54, alignSelf: "stretch", alignItems: "center", justifyContent: "center", backgroundColor: block }}><Text style={{ color: fg, fontSize: 17, lineHeight: 23, fontWeight: "800" }}>{whatsOnDay(item.from, locale, { day: "numeric" })}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17 }}>{whatsOnDay(item.from, locale, { month: "short" })}</Text></View>
        <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 2 }}><Text numberOfLines={1} style={{ color: fg, fontSize: 13, lineHeight: 20, fontWeight: "700", textAlign: align }}>{title(item)}</Text><Text numberOfLines={1} style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{label(item)} · {venue(item)}</Text></View>
        <View style={{ width: 84, alignSelf: "stretch", backgroundColor: block }}><Image source={{ uri: item.imageUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /></View>
      </Pressable>)}</View></> : null}
    <Pressable accessibilityRole="button" onPress={onListEvent} style={{ margin: 16, marginTop: 20, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: dark ? "#292929" : "#CBD5E1", flexDirection: row, alignItems: "center", gap: 12 }}>
      <Feather name="plus-circle" size={22} color={accent} />
      <View style={{ flex: 1 }}><Text style={{ color: fg, fontSize: 13, lineHeight: 20, fontWeight: "800", textAlign: align }}>{ar ? "هل تنظم فعالية؟" : "Organizing an event?"}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{ar ? "أضفها وبِع تذاكرها على iTicket" : "List it and sell tickets on iTicket"}</Text></View>
      <Feather name={ar ? "chevron-left" : "chevron-right"} size={18} color={muted} />
    </Pressable>
    <Modal visible={!!open} transparent animationType="slide" onRequestClose={() => setOpen(null)}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#000A" }}>
      {open ? <View style={{ maxHeight: "90%", borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden", backgroundColor: dark ? "#111111" : "#FFFFFF" }}><ScrollView>
        <View style={{ height: 220, backgroundColor: block }}><Image source={{ uri: open.imageUrl }} style={{ width: "100%", height: "100%" }} resizeMode="cover" /><Pressable accessibilityRole="button" accessibilityLabel={ar ? "إغلاق" : "Close"} onPress={() => setOpen(null)} style={{ position: "absolute", top: 12, right: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "#0F172ABF", alignItems: "center", justifyContent: "center" }}><Feather name="x" size={20} color="white" /></Pressable></View>
        {!open.officialImage || open.imageCredit ? <Text style={{ color: muted, fontSize: 11, lineHeight: 17, paddingHorizontal: 18, paddingTop: 10, textAlign: align }}>{[open.officialImage ? "" : illustration, open.imageCredit].filter(Boolean).join(" · ")}</Text> : null}
        <View style={{ padding: 18, gap: 12 }}>
          <Text style={{ color: accent, fontSize: 12, fontWeight: "800", textAlign: align }}>{label(open)}{open.free ? ar ? " · دخول مجاني" : " · Free entry" : ""}</Text>
          <Text style={{ color: fg, fontSize: 23, lineHeight: 32, fontWeight: "900", textAlign: align }}>{title(open)}</Text>
          {([["calendar", whatsOnDates(open, locale)], ["clock", (ar && open.hoursAr) || open.hours || (ar ? "الوقت على الصفحة الرسمية" : "See the official page for times")], ["map-pin", venue(open)]] as const).map(([icon, text]) => <View key={icon} style={{ flexDirection: row, gap: 11, alignItems: "center" }}><Feather name={icon} size={17} color={accent} /><Text style={{ flex: 1, color: fg, fontSize: 14, lineHeight: 21, textAlign: align }}>{text}</Text></View>)}
          <View style={{ borderRadius: 12, backgroundColor: surface, padding: 13 }}><Text style={{ color: muted, fontSize: 12, lineHeight: 19, textAlign: align }}>{ar ? `هذه الفعالية ليست من تنظيم iTicket ولا تُباع تذاكرها هنا. المصدر: ${whatsOnSource(open.url)}، تم التحقق في ${whatsOnDay(open.checked, locale, { day: "numeric", month: "short", year: "numeric" })}. قد تتغير المواعيد.` : `This event is not organized or sold by iTicket. Source: ${whatsOnSource(open.url)}, checked ${whatsOnDay(open.checked, locale, { day: "numeric", month: "short", year: "numeric" })}. Dates can change.`}</Text></View>
          <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(open.url)} style={{ backgroundColor: "#2563EB", borderRadius: 999, minHeight: 48, flexDirection: row, gap: 8, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "white", fontSize: 14, fontWeight: "900" }}>{ar ? "افتح الصفحة الرسمية" : "Open official page"}</Text><Feather name="external-link" size={16} color="white" /></Pressable>
        </View>
      </ScrollView></View> : null}
    </View></Modal>
  </View>;
}
