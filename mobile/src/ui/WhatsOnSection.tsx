import React, { useEffect, useRef, useState } from "react";
import { FlatList, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { CoverVideo } from "./CoverVideo";
import { Picture } from "./Picture";
import { page, useScreen } from "./page";
import { TicketDraw } from "./TicketDraw";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";
import { bahrainDate, chosenDays, discoveryCategories, type SearchFilters } from "../features/discoveryFilters";
import { matchesSearch, type AppLocale } from "../features/nativeMarketplace";
import { fetchWhatsOn } from "../api/mobileClient";
import { drawIsOpen, isOnDay, whatsOnDates, whatsOnDay, type WhatsOnGuide, type WhatsOnItem } from "../features/whatsOn";

const CACHE_KEY = "iticket_whats_on_v2";

/** The list from the dashboard. The last copy shows straight away while a fresh one loads. */
export function useWhatsOn(refreshing: boolean) {
  const [guide, setGuide] = useState<WhatsOnGuide>({ items: [], seasons: [] });
  const request = useRef(0);
  const loaded = useRef(false);
  const shown = useRef<string | null>(null);
  useEffect(() => {
    let active = true;
    void AsyncStorage.getItem(CACHE_KEY).then((value) => {
      const saved = value ? JSON.parse(value) as WhatsOnGuide : null;
      if (active && !loaded.current && Array.isArray(saved?.items) && Array.isArray(saved.seasons)) { shown.current = value; setGuide(saved); }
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
      const next = { items: result.items, seasons: result.seasons ?? [] };
      const text = JSON.stringify(next);
      // The same list as the saved copy already on screen: nothing to redraw or save.
      if (text === shown.current) return;
      shown.current = text;
      setGuide(next);
      void AsyncStorage.setItem(CACHE_KEY, text).catch(() => undefined);
    }).catch(() => undefined);
  }, [refreshing]);
  return guide;
}

/** The events that fit the search page's filters and typed words, the soonest first. */
export function filterWhatsOn({ items, seasons }: WhatsOnGuide, filters: SearchFilters, query: string) {
  // iTicket does not sell the guide's events.
  if (filters.onSale) return [];
  const today = bahrainDate(new Date());
  const days = filters.day ? chosenDays(filters.day) : null;
  const start = (item: WhatsOnItem) => item.from < today ? today : item.from;
  return items.filter((item) => {
    const inCategory = (slug: string) => item.category === slug || item.alsoCategory === slug;
    if (item.to < today || filters.category && !inCategory(filters.category) || filters.free && !item.free || days && !days.some((day) => isOnDay(item, day))) return false;
    if (!query.trim()) return true;
    return matchesSearch(item, () => [item.title, item.titleAr, item.venue, item.venueAr, item.repeats, item.repeatsAr, item.imageCredit,
      ...[...seasons.map((season) => [season.slug, season.label, season.labelAr] as const), ...discoveryCategories].filter(([slug]) => slug && inCategory(slug)).flatMap(([, en, arabic]) => [en, arabic])], query);
  }).sort((a, b) => start(a).localeCompare(start(b)) || a.to.localeCompare(b.to));
}

export function whatsOnCategory(guide: WhatsOnGuide, item: WhatsOnItem, locale: AppLocale) {
  const season = guide.seasons.find((entry) => entry.slug === item.category);
  if (season) return locale === "ar" ? season.labelAr : season.label;
  return discoveryCategories.find(([key]) => key === item.category)?.[locale === "ar" ? 2 : 1];
}

/** The guide's heading, on the home page and above what the search page found. */
export function WhatsOnHeading({ locale }: { locale: AppLocale }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  return <Text accessibilityRole="header" style={{ color: dark ? "#F1F5F9" : "#101B32", fontSize: 19, lineHeight: 27, fontWeight: "800", paddingHorizontal: 16, textAlign: ar ? "right" : "left" }}>{ar ? "ماذا يحدث في البحرين" : "What's on in Bahrain"}</Text>;
}

/** The home page rows. */
export const WhatsOnSection = React.memo(function WhatsOnSection({ guide, locale, refreshing, showEmpty, onOpen, onViewAll, onListEvent }: { guide: WhatsOnGuide; locale: AppLocale; refreshing: boolean; showEmpty: boolean; onOpen: (item: WhatsOnItem) => void; onViewAll: (category: string) => void; onListEvent: () => void }) {
  const { dark } = useAppAppearance();
  const { width, tablet } = useScreen();
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#67E8F9" : "#007F99";
  const surface = dark ? "#181818" : "#F1F5FC", block = dark ? "#111111" : "#E5EBF5";
  const items = guide.items.filter((item) => item.to >= bahrainDate(new Date()));
  const soon = bahrainDate(new Date(Date.now() + 7 * 86400000));
  // The guide's own categories get a row each, so they don't crowd out the rest.
  const seasonRows = guide.seasons.map((season) => ({ season, items: items.filter((item) => item.category === season.slug) })).filter((entry) => entry.items.length);
  const others = items.filter((item) => !guide.seasons.some((season) => season.slug === item.category));
  const now = others.filter((item) => item.from <= soon), later = others.filter((item) => item.from > soon);
  const label = (item: WhatsOnItem) => whatsOnCategory(guide, item, locale);
  const title = (item: WhatsOnItem) => (ar && item.titleAr) || item.title;
  const venue = (item: WhatsOnItem) => (ar && item.venueAr) || item.venue;
  const illustration = ar ? "صورة توضيحية" : "Illustration photo";
  const cardWidth = Math.min(300, width * 0.66);
  if (!items.length) return showEmpty && !refreshing ? <Text style={{ color: muted, paddingHorizontal: 16, fontSize: 13, textAlign: align }}>{ar ? "لا توجد فعاليات هنا حاليًا." : "No events here right now."}</Text> : null;
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: fg, fontSize: 14, fontWeight: "800", paddingHorizontal: 16, marginBottom: 10, textAlign: align }}>{text}</Text>;
  const seasonHeading = (text: string, slug: string) => <View style={{ flexDirection: row, alignItems: "center", paddingHorizontal: 16, marginBottom: 4, gap: 12 }}>
    <Text accessibilityRole="header" style={{ flex: 1, color: fg, fontSize: 14, fontWeight: "800", textAlign: align }}>{text}</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={`${ar ? "عرض الكل" : "View all"}: ${text}`} onPress={() => onViewAll(slug)} hitSlop={6} style={{ flexDirection: row, alignItems: "center", gap: 3, minHeight: 36 }}><Text style={{ color: accent, fontSize: 12, fontWeight: "700" }}>{ar ? "عرض الكل" : "View all"}</Text><Feather name={ar ? "chevron-left" : "chevron-right"} size={14} color={accent} /></Pressable>
  </View>;
  // The list must not shrink: on phones it collapses to nothing when the page is taller than the screen.
  const cards = (data: WhatsOnItem[], seasonal = false) => <FlatList horizontal inverted={ar} data={data} keyExtractor={(item) => item.id} showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 16, gap: 12 }} style={{ marginBottom: 22, flexGrow: 0, flexShrink: 0 }}
    // Only the cards near the screen, so a row of thirty opens as fast as a row of three.
    initialNumToRender={3} maxToRenderPerBatch={3} windowSize={5} getItemLayout={(_data, index) => ({ length: cardWidth + 12, offset: 16 + (cardWidth + 12) * index, index })} renderItem={({ item }) => <Pressable accessibilityRole="button" onPress={() => onOpen(item)} style={{ width: cardWidth, borderRadius: 12, overflow: "hidden", backgroundColor: surface }}>
    <View style={{ height: Math.round(cardWidth * 9 / 16), backgroundColor: block }}><Picture uri={item.imageUrl} width={cardWidth} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
      {!item.officialImage ? <View style={{ position: "absolute", bottom: 6, right: 6, backgroundColor: "#000000A6", borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 }}><Text style={{ color: "white", fontSize: 9 }}>{illustration}</Text></View> : null}
      <View style={{ position: "absolute", top: 8, flexDirection: "row", gap: 6, ...(ar ? { right: 8 } : { left: 8 }) }}>
        {seasonal ? null : <View style={{ backgroundColor: "#F1F5F9", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: "#0F172A", fontSize: 10, fontWeight: "700" }}>{label(item)}</Text></View>}
        {item.free ? <View style={{ backgroundColor: "#0F172ABF", borderRadius: 99, paddingHorizontal: 9, paddingVertical: 4 }}><Text style={{ color: "white", fontSize: 10, fontWeight: "700" }}>{ar ? "دخول مجاني" : "Free entry"}</Text></View> : null}
      </View>
    </View>
    <View style={{ padding: 11, gap: 3 }}>
      <Text numberOfLines={1} style={{ color: fg, fontSize: 14, lineHeight: 21, fontWeight: "800", textAlign: align }}>{title(item)}</Text>
      <Text numberOfLines={1} style={{ color: accent, fontSize: 11, lineHeight: 17, fontWeight: "700", textAlign: align }}>{whatsOnDates(item, locale)}</Text>
      <Text numberOfLines={1} style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{venue(item)}</Text>
    </View>
  </Pressable>} />;
  return <View testID="whats-on" style={{ paddingBottom: 12 }}>
    <View style={{ marginBottom: 14 }}><WhatsOnHeading locale={locale} /></View>
    {seasonRows.map(({ season, items: events }) => <View key={season.slug}>{seasonHeading(ar ? season.labelAr : season.label, season.slug)}{cards(events, true)}</View>)}
    {now.length ? <>{heading(ar ? "هذا الأسبوع" : "This week")}
      {cards(now)}</> : null}
    {later.length ? <>{heading(ar ? "قريبًا" : "Coming up")}
      <View style={{ paddingHorizontal: 16, gap: 9, ...(tablet ? { flexDirection: row, flexWrap: "wrap" as const } : {}) }}>{later.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => onOpen(item)} style={{ ...(tablet ? { width: Math.floor((width - 41) / 2) } : {}), flexDirection: row, alignItems: "center", borderRadius: 12, overflow: "hidden", backgroundColor: surface, minHeight: 66 }}>
        <View style={{ width: 54, alignSelf: "stretch", alignItems: "center", justifyContent: "center", backgroundColor: block }}><Text style={{ color: fg, fontSize: 17, lineHeight: 23, fontWeight: "800" }}>{whatsOnDay(item.from, locale, { day: "numeric" })}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17 }}>{whatsOnDay(item.from, locale, { month: "short" })}</Text></View>
        <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 2 }}><Text numberOfLines={1} style={{ color: fg, fontSize: 13, lineHeight: 20, fontWeight: "700", textAlign: align }}>{title(item)}</Text><Text numberOfLines={1} style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{label(item)} · {venue(item)}</Text></View>
        {/* Absolute, so the picture fills the row and never sets its height. */}
        <View style={{ width: 112, alignSelf: "stretch", backgroundColor: block }}><Picture uri={item.imageUrl} width={118} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} resizeMode="cover" /></View>
      </Pressable>)}</View></> : null}
    <Pressable accessibilityRole="button" onPress={onListEvent} style={{ margin: 16, marginTop: 20, padding: 14, borderRadius: 12, borderWidth: 1, borderColor: dark ? "#292929" : "#CBD5E1", flexDirection: row, alignItems: "center", gap: 12 }}>
      <Feather name="plus-circle" size={22} color={accent} />
      <View style={{ flex: 1 }}><Text style={{ color: fg, fontSize: 13, lineHeight: 20, fontWeight: "800", textAlign: align }}>{ar ? "هل تنظم فعالية؟" : "Organizing an event?"}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{ar ? "أضفها وبِع تذاكرها على iTicket" : "List it and sell tickets on iTicket"}</Text></View>
      <Feather name={ar ? "chevron-left" : "chevron-right"} size={18} color={muted} />
    </Pressable>
  </View>;
});

/** All pictures of one event, whole and in order, one swipe each. */
function Gallery({ pictures, locale }: { pictures: string[]; locale: AppLocale }) {
  const { width: screen, height: screenHeight } = useWindowDimensions();
  const [width, setWidth] = useState(Math.min(screen, 600));
  const [shown, setShown] = useState(0);
  const ar = locale === "ar";
  const height = Math.round(Math.min(width * 4 / 3, screenHeight * 0.62));
  return <View onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    <FlatList horizontal pagingEnabled inverted={ar} data={pictures} extraData={width} keyExtractor={(uri) => uri} showsHorizontalScrollIndicator={false} style={{ height, flexGrow: 0, flexShrink: 0 }}
      initialNumToRender={2} windowSize={3} getItemLayout={(_data, index) => ({ length: width, offset: width * index, index })}
      scrollEventThrottle={32} onScroll={(event) => setShown(Math.max(0, Math.min(pictures.length - 1, Math.round(event.nativeEvent.contentOffset.x / width))))}
      renderItem={({ item, index }) => <Picture uri={item} width={width} accessible accessibilityLabel={ar ? `صورة ${index + 1} من ${pictures.length}` : `Picture ${index + 1} of ${pictures.length}`} style={{ width, height }} resizeMode="contain" />} />
    <View pointerEvents="none" style={{ position: "absolute", bottom: 10, left: 12, backgroundColor: "#0F172ABF", borderRadius: 99, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: "white", fontSize: 11, fontWeight: "700" }}>{`${shown + 1} / ${pictures.length}`}</Text></View>
  </View>;
}

/** One guide event with its date, place and link, sliding up from the bottom. */
export function WhatsOnDetails({ guide, item: open, locale, drawOpen = false, onSignIn, onClose }: { guide: WhatsOnGuide; item: WhatsOnItem | null; locale: AppLocale; /** Back from signing in for the ticket draw: open its form. */ drawOpen?: boolean; onSignIn: (item: WhatsOnItem) => void; onClose: () => void }) {
  const { dark } = useAppAppearance();
  const { width, height } = useScreen();
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#67E8F9" : "#007F99";
  const video = open && drawIsOpen(open) ? open.draw?.video : undefined;
  const videoHeight = Math.round(Math.min(height * 0.5, width * 16 / 9));
  const surface = dark ? "#181818" : "#F1F5FC", block = dark ? "#111111" : "#E5EBF5";
  const illustration = ar ? "صورة توضيحية" : "Illustration photo";
  return <Modal visible={!!open} transparent animationType="slide" onRequestClose={() => onClose()}><KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#000A" }}>
    {open ? <View style={{ ...page(600), maxHeight: "90%", borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden", backgroundColor: dark ? "#111111" : "#FFFFFF" }}><ScrollView keyboardShouldPersistTaps="handled">
      <View style={{ backgroundColor: video ? "#05060F" : block }}>{video ? <View style={{ height: videoHeight }}><Picture uri={video.replace(/\.mp4$/, ".jpg")} width={width} style={{ alignSelf: "center", height: "100%", aspectRatio: 9 / 16 }} resizeMode="cover" /><CoverVideo url={video} controls ar={ar} side={Math.round((Math.min(width, 600) - videoHeight * 9 / 16) / 2)} /></View> : open.gallery && open.gallery.length > 1 ? <Gallery key={open.id} pictures={open.gallery} locale={locale} /> : <Picture uri={open.imageUrl} width={width} style={{ width: "100%", aspectRatio: 16 / 9 }} resizeMode="cover" />}<Pressable accessibilityRole="button" accessibilityLabel={ar ? "إغلاق" : "Close"} onPress={() => onClose()} style={{ position: "absolute", top: 12, right: 12, width: 40, height: 40, borderRadius: 20, backgroundColor: "#0F172ABF", alignItems: "center", justifyContent: "center" }}><Feather name="x" size={20} color="white" /></Pressable></View>
      {!open.officialImage || open.imageCredit ? <Text style={{ color: muted, fontSize: 11, lineHeight: 17, paddingHorizontal: 18, paddingTop: 10, textAlign: align }}>{[open.officialImage ? "" : illustration, open.imageCredit].filter(Boolean).join(" · ")}</Text> : null}
      <View style={{ padding: 18, gap: 12 }}>
        <Text style={{ color: accent, fontSize: 12, fontWeight: "800", textAlign: align }}>{whatsOnCategory(guide, open, locale)}{open.free ? ar ? " · دخول مجاني" : " · Free entry" : ""}</Text>
        <Text style={{ color: fg, fontSize: 23, lineHeight: 32, fontWeight: "900", textAlign: align }}>{(ar && open.titleAr) || open.title}</Text>
        {open.draw ? <TicketDraw key={open.id} item={{ ...open, draw: open.draw }} locale={locale} startOpen={drawOpen} onSignIn={() => onSignIn(open)} /> : null}
        {([["calendar", whatsOnDates(open, locale)], ["clock", (ar && open.hoursAr) || open.hours || (ar ? "الوقت على صفحة الفعالية" : "See the event page for times")], ["map-pin", (ar && open.venueAr) || open.venue]] as const).map(([icon, text]) => <View key={icon} style={{ flexDirection: row, gap: 11, alignItems: "center" }}><Feather name={icon} size={17} color={accent} /><Text style={{ flex: 1, color: fg, fontSize: 14, lineHeight: 21, textAlign: align }}>{text}</Text></View>)}
        <View style={{ borderRadius: 12, backgroundColor: surface, padding: 13 }}><Text style={{ color: muted, fontSize: 12, lineHeight: 19, textAlign: align }}>{ar ? "هذه الفعالية ليست من تنظيم iTicket ولا تُباع تذاكرها هنا." : "This event is not organized or sold by iTicket."}</Text></View>
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(open.url)} style={{ backgroundColor: "#2563EB", borderRadius: 999, minHeight: 48, flexDirection: row, gap: 8, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "white", fontSize: 14, fontWeight: "900" }}>{ar ? "افتح صفحة الفعالية" : "Open event page"}</Text><Feather name="external-link" size={16} color="white" /></Pressable>
      </View>
    </ScrollView></View> : null}
  </KeyboardAvoidingView></Modal>;
}
