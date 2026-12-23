import React from "react";
import { FlatList, Pressable, StyleSheet, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Picture } from "./Picture";
import { Text } from "./typography";
import { formatDate } from "../features/format";
import { useAppAppearance } from "../features/appAppearance";
import { eventPrice, eventTitle, type AppLocale } from "../features/nativeMarketplace";
import type { DiscoverEvent } from "../types";
import { previewHomeSections } from "../features/discoveryFilters";

function posterDate(event: DiscoverEvent, locale: AppLocale) {
  const date = new Date(event.startsAt);
  if (!Number.isFinite(date.getTime())) return { day: "—", month: "" };
  const options = { timeZone: event.timezone || "Asia/Bahrain" };
  const language = locale === "ar" ? "ar-BH" : "en-BH";
  return { day: formatDate(date, language, { ...options, day: "numeric" }), month: formatDate(date, language, { ...options, month: "short" }) };
}

export const DiscoveryShelves = React.memo(function DiscoveryShelves({ events, locale, onOpen, onViewAll, saved, onSave }: {
  events: DiscoverEvent[]; locale: AppLocale; onOpen: (event: DiscoverEvent) => void;
  onViewAll: (category: string) => void; saved: string[]; onSave: (id: string) => void;
}) {
  const { dark } = useAppAppearance();
  const { width } = useWindowDimensions();
  const ar = locale === "ar";
  const foreground = dark ? "#F1F5F9" : "#101B32";
  const muted = dark ? "#A4B4CB" : "#53647A";
  const cardWidth = Math.min(340, width * 0.76);
  const sections = previewHomeSections(events, locale);
  return <View testID="discovery-shelves" style={{ gap: 26, paddingBottom: 12 }}>
    {!sections.length ? <Text style={{ color: muted, paddingHorizontal: 16, fontSize: 13, textAlign: ar ? "right" : "left" }}>{ar ? "لا توجد فعاليات تطابق عوامل التصفية." : "No events match these filters."}</Text> : null}
    {sections.map((section) => <View key={section.key}>
      <View style={[styles.sectionHeader, ar && styles.reverse]}>
        <Text accessibilityRole="header" style={{ color: foreground, fontSize: 17, fontWeight: "800", flex: 1, textAlign: ar ? "right" : "left" }}>{section.title}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={`${ar ? "عرض الكل" : "View all"}: ${section.title}`} onPress={() => onViewAll("")} style={styles.viewAll}>
          <Text style={{ color: dark ? "#67E8F9" : "#007F99", fontSize: 12, fontWeight: "700" }}>{ar ? "عرض الكل" : "View all"}</Text>
          <Feather name={ar ? "chevron-left" : "chevron-right"} size={14} color={dark ? "#67E8F9" : "#007F99"} />
        </Pressable>
      </View>
      <FlatList horizontal inverted={ar} data={section.items} keyExtractor={(event) => event.id} showsHorizontalScrollIndicator={false} contentContainerStyle={styles.rail} snapToInterval={cardWidth + 12} decelerationRate="fast" initialNumToRender={3} maxToRenderPerBatch={3} windowSize={5} renderItem={({ item }) => <View style={[styles.card, { width: cardWidth, backgroundColor: dark ? "#181818" : "#F1F5FC" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={eventTitle(item, locale)} onPress={() => onOpen(item)}>
          <View style={styles.poster}>
            {item.coverImageUrl ? <Picture uri={item.coverImageUrl} width={cardWidth} style={styles.image} resizeMode="cover" /> : <View style={[styles.image, styles.fallback]}><Feather name="calendar" size={36} color="#67E8F9" /></View>}
            <View style={styles.price}><Text style={styles.priceText}>{eventPrice(item, locale)}</Text></View>
          </View>
          <View style={[styles.copy, ar && styles.reverse]}>
            <View style={[styles.date, { backgroundColor: dark ? "#111111" : "#E5EBF5" }]}><Text style={{ color: foreground, fontSize: 17, lineHeight: 23, fontWeight: "800", textAlign: "center" }}>{posterDate(item, locale).day}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: "center" }}>{posterDate(item, locale).month}</Text></View>
            <View style={styles.details}><Text numberOfLines={1} style={{ color: foreground, fontSize: 13, lineHeight: 19, fontWeight: "700", textAlign: ar ? "right" : "left" }}>{eventTitle(item, locale)}</Text><View style={[styles.venue, ar && styles.reverse]}><Feather name="map-pin" size={12} color={muted} /><Text numberOfLines={1} style={{ flex: 1, color: muted, fontSize: 11, lineHeight: 17, textAlign: ar ? "right" : "left" }}>{(ar ? item.venueNameAr : null) || item.venueName || item.companyName}</Text></View></View>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={ar ? "حفظ الفعالية" : "Save event"} accessibilityState={{ selected: saved.includes(item.id) }} onPress={() => onSave(item.id)} style={styles.save}><Feather name="heart" size={17} color={saved.includes(item.id) ? "#67E8F9" : "white"} /></Pressable>
      </View>} />
    </View>)}
  </View>;
});
const styles = StyleSheet.create({
  sectionHeader: { paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 10 },
  reverse: { flexDirection: "row-reverse" }, viewAll: { flexDirection: "row", alignItems: "center", minHeight: 44, gap: 3 },
  rail: { paddingHorizontal: 16, gap: 12 }, card: { borderRadius: 12, overflow: "hidden" },
  poster: { width: "100%", aspectRatio: 1.8, overflow: "hidden" }, image: { width: "100%", height: "100%" }, fallback: { backgroundColor: "#292451", alignItems: "center", justifyContent: "center" },
  price: { position: "absolute", right: 8, bottom: 8, paddingHorizontal: 9, paddingVertical: 4, borderRadius: 99, backgroundColor: "#F1F5F9", maxWidth: "92%" }, priceText: { fontSize: 10, fontWeight: "700", color: "#0F172A" },
  copy: { flexDirection: "row", minHeight: 64 }, date: { width: 54, paddingVertical: 9, paddingHorizontal: 4, alignItems: "center", justifyContent: "center" }, details: { flex: 1, padding: 10, justifyContent: "center", gap: 4 }, venue: { flexDirection: "row", alignItems: "center", gap: 4 },
  save: { position: "absolute", right: 6, top: 6, width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: 22, backgroundColor: "#0F172ABF" },
});
