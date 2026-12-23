import React, { useRef, useState } from "react";
import { Image, Modal, Pressable, ScrollView, Switch, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Text, TextInput } from "./typography";
import { filterWhatsOn } from "./WhatsOnSection";
import { useAppAppearance } from "../features/appAppearance";
import { bahrainDate, discoveryMatches, filterCount, homeCategorySections, noFilters, type SearchFilters } from "../features/discoveryFilters";
import { filterEvents, type AppLocale } from "../features/nativeMarketplace";
import { whatsOnDay, type WhatsOnGuide } from "../features/whatsOn";
import type { DiscoverEvent } from "../types";

// Same Unsplash photos as the website's category circles
// (CATEGORY_BUBBLE_PHOTO_IDS / CATEGORY_IMAGE_IDS in marketplace-client.tsx).
const categoryPhotoIds: Record<string, string> = {
  "": "1459749411175-04bf5292ceea",
  concerts: "1470229722913-7c0e2dbbafd3",
  comedy: "1516280440614-37939bbacd81",
  theatre: "1503095396549-807759245b35",
  sports: "1574629810360-7efbbe195018",
  nightlife: "1514525253161-7a46d19cd819",
  dining: "1517248135467-4c7edcad34c4",
  family: "1502086223501-7ea6ecd79368",
  exhibitions: "1531058020387-3be344556be6",
  attractions: "1513889961551-628c1e5e2ee9",
};

function categoryPhoto(value: string) {
  const id = categoryPhotoIds[value] ?? categoryPhotoIds.concerts;
  return `https://images.unsplash.com/photo-${id}?w=192&h=192&fit=crop&auto=format&q=75`;
}

const dayChoices = [
  ["today", "Today", "اليوم"], ["tomorrow", "Tomorrow", "غدًا"], ["weekend", "This weekend", "نهاية الأسبوع"], ["week", "Next 7 days", "الأيام السبعة القادمة"],
] as const;
const isDate = (day: string) => /^\d{4}/.test(day);

/** Search box, quick filters, categories and the sheet with every filter. */
export function SearchHeader({ events, guide, locale, query, onQuery, filters, onFilters, found, loading }: {
  events: DiscoverEvent[]; guide: WhatsOnGuide; locale: AppLocale; query: string; onQuery: (value: string) => void;
  filters: SearchFilters; onFilters: (value: SearchFilters) => void; found: number; loading: boolean;
}) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const [sheet, setSheet] = useState(false);
  const [calendar, setCalendar] = useState(false);
  const dayRail = useRef<ScrollView>(null), categoryRail = useRef<ScrollView>(null);
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A", accent = dark ? "#67E8F9" : "#007F99";
  const line = dark ? "#292929" : "#E2E8F0", surface = dark ? "#161616" : "#EEF2FF", page = dark ? "#111111" : "#FFFFFF";
  const count = filterCount(filters);
  const set = (change: Partial<SearchFilters>) => onFilters({ ...filters, ...change });
  const number = (value: number) => value.toLocaleString(ar ? "ar-BH" : "en-BH");

  // Each category shows how many events it has with the other filters and the typed words applied.
  const countIn = (category: string) => {
    const others = { ...filters, category };
    return filterEvents(events, query).filter((event) => discoveryMatches(event, others)).length + filterWhatsOn(guide, others, query).length;
  };
  const categories: { key: string; title: string; photo?: string; count: number }[] = [
    ...guide.seasons.map((season) => ({ key: season.slug, title: ar ? season.labelAr : season.label, photo: season.imageUrl })),
    ...homeCategorySections(events, locale).filter((item) => !guide.seasons.some((season) => season.slug === item.key)),
  ].map((item) => ({ ...item, count: countIn(item.key) })).filter((item) => item.count || item.key === filters.category);

  const dateLabel = isDate(filters.day) ? whatsOnDay(filters.day, locale, { weekday: "short", day: "numeric", month: "short" }) : ar ? "اختر تاريخًا" : "Choose a date";
  const chip = (key: string, label: string, on: boolean, onPress: () => void, icon?: React.ComponentProps<typeof Feather>["name"]) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: on }} onPress={onPress} style={{ flexDirection: row, alignItems: "center", gap: 6, minHeight: 38, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, borderColor: on ? "#2563EB" : line, backgroundColor: on ? "#2563EB" : page }}>
    {icon ? <Feather name={icon} size={14} color={on ? "white" : accent} /> : null}
    <Text style={{ color: on ? "white" : fg, fontSize: 12, lineHeight: 19, fontWeight: "700" }}>{label}</Text>
  </Pressable>;
  const days = (fromPage: boolean) => [
    ...dayChoices.map(([key, en, arabic]) => chip(key, ar ? arabic : en, filters.day === key, () => { set({ day: filters.day === key ? "" : key }); setCalendar(false); })),
    chip("date", dateLabel, isDate(filters.day), () => { if (fromPage) { setCalendar(true); setSheet(true); } else setCalendar(!calendar); }, "calendar"),
  ];
  const toggle = (label: string, hint: string, value: boolean, onChange: (value: boolean) => void) => <View style={{ flexDirection: row, alignItems: "center", gap: 12, minHeight: 52 }}>
    <View style={{ flex: 1 }}><Text style={{ color: fg, fontSize: 14, lineHeight: 21, fontWeight: "700", textAlign: align }}>{label}</Text><Text style={{ color: muted, fontSize: 11, lineHeight: 17, textAlign: align }}>{hint}</Text></View>
    <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ false: dark ? "#3F3F46" : "#CBD5E1", true: "#2563EB" }} thumbColor="#FFFFFF" />
  </View>;
  const heading = (text: string) => <Text accessibilityRole="header" style={{ color: fg, fontSize: 15, lineHeight: 23, fontWeight: "800", textAlign: align }}>{text}</Text>;
  const foundText = ar ? `الفعاليات: ${number(found)}` : `${number(found)} ${found === 1 ? "event" : "events"}`;

  return <View testID="search-header" style={{ gap: 14 }}>
    <View style={{ flexDirection: row, gap: 8, paddingHorizontal: 16, paddingTop: 6 }}>
      <View style={{ flex: 1, flexDirection: row, alignItems: "center", gap: 9, minHeight: 48, borderRadius: 14, paddingHorizontal: 13, backgroundColor: surface }}>
        <Feather name="search" size={18} color={accent} />
        <TextInput accessibilityLabel={ar ? "بحث" : "Search"} placeholder={ar ? "فعالية أو مكان أو فنان" : "Event, venue or artist"} placeholderTextColor={muted} value={query} onChangeText={onQuery} returnKeyType="search" autoCorrect={false} style={{ flex: 1, minHeight: 48, paddingVertical: 0, color: fg, fontSize: 15, textAlign: align, writingDirection: ar ? "rtl" : "ltr" }} />
        {query ? <Pressable accessibilityRole="button" accessibilityLabel={ar ? "مسح البحث" : "Clear search"} hitSlop={12} onPress={() => onQuery("")}><Feather name="x-circle" size={18} color={muted} /></Pressable> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={ar ? "عوامل التصفية" : "Filters"} onPress={() => { setCalendar(false); setSheet(true); }} style={{ width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: count ? "#2563EB" : surface }}>
        <Feather name="sliders" size={19} color={count ? "white" : accent} />
        {count ? <View style={{ position: "absolute", top: -5, right: -5, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 4, alignItems: "center", justifyContent: "center", backgroundColor: dark ? "#67E8F9" : "#101B32" }}><Text style={{ color: dark ? "#101B32" : "white", fontSize: 11, lineHeight: 15, fontWeight: "800" }}>{number(count)}</Text></View> : null}
      </Pressable>
    </View>
    <ScrollView key={`days-${locale}`} ref={dayRail} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (ar) dayRail.current?.scrollToEnd({ animated: false }); }} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexDirection: row, gap: 8, paddingHorizontal: 16 }}>
      {days(true)}
      {chip("free", ar ? "دخول مجاني" : "Free entry", filters.free, () => set({ free: !filters.free }))}
    </ScrollView>
    {categories.length ? <ScrollView key={`categories-${locale}`} ref={categoryRail} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (ar) categoryRail.current?.scrollToEnd({ animated: false }); }} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexDirection: row, gap: 8, paddingHorizontal: 12 }}>
      {[{ key: "", title: ar ? "الكل" : "All", photo: undefined }, ...categories].map(({ key, title, photo }) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === filters.category }} onPress={() => set({ category: key })} style={{ width: 76, alignItems: "center", gap: 6 }}>
        <View style={{ width: 58, height: 58, borderRadius: 29, padding: 2, borderWidth: 3, borderColor: filters.category === key ? "#2563EB" : "transparent" }}><View style={{ flex: 1, borderRadius: 999, overflow: "hidden", backgroundColor: dark ? "#344352" : "#E2E8F0" }}><Image accessible={false} source={{ uri: photo ?? categoryPhoto(key) }} resizeMode="cover" style={{ width: "100%", height: "100%" }} /></View></View>
        <Text numberOfLines={3} style={{ color: fg, fontSize: 10, lineHeight: 16, fontWeight: "700", textAlign: "center" }}>{title}</Text>
      </Pressable>)}
    </ScrollView> : null}
    <View style={{ flexDirection: row, alignItems: "center", justifyContent: "space-between", minHeight: 36, paddingHorizontal: 16 }}>
      <Text accessibilityLiveRegion="polite" style={{ color: muted, fontSize: 13, lineHeight: 20, fontWeight: "700" }}>{loading && !found ? " " : foundText}</Text>
      {count ? <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onFilters(noFilters)}><Text style={{ color: accent, fontSize: 13, lineHeight: 20, fontWeight: "700" }}>{ar ? "مسح عوامل التصفية" : "Clear filters"}</Text></Pressable> : null}
    </View>

    <Modal visible={sheet} transparent animationType="slide" onRequestClose={() => setSheet(false)}><View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#000A" }}>
      <Pressable accessibilityLabel={ar ? "إغلاق" : "Close"} onPress={() => setSheet(false)} style={{ flex: 1 }} />
      <View style={{ maxHeight: "88%", borderTopLeftRadius: 22, borderTopRightRadius: 22, overflow: "hidden", backgroundColor: page }}>
        <View style={{ flexDirection: row, alignItems: "center", justifyContent: "space-between", paddingHorizontal: 18, paddingTop: 16, paddingBottom: 8 }}>
          <Text accessibilityRole="header" style={{ color: fg, fontSize: 20, lineHeight: 29, fontWeight: "900" }}>{ar ? "عوامل التصفية" : "Filters"}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={ar ? "إغلاق" : "Close"} onPress={() => setSheet(false)} style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: surface, alignItems: "center", justifyContent: "center" }}><Feather name="x" size={19} color={fg} /></Pressable>
        </View>
        <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 18, paddingBottom: 18, gap: 12 }}>
          {heading(ar ? "متى؟" : "When?")}
          <View style={{ flexDirection: row, flexWrap: "wrap", gap: 8 }}>{days(false)}</View>
          {calendar ? <Calendar locale={locale} day={filters.day} onDay={(day) => { set({ day }); setCalendar(false); }} /> : null}
          <View style={{ height: 4 }} />
          {heading(ar ? "ما نوع الفعالية؟" : "What kind of event?")}
          <View style={{ flexDirection: row, flexWrap: "wrap", gap: 8 }}>
            {chip("all", ar ? "الكل" : "All", !filters.category, () => set({ category: "" }))}
            {categories.map((item) => chip(item.key, `${item.title} (${number(item.count)})`, filters.category === item.key, () => set({ category: filters.category === item.key ? "" : item.key })))}
          </View>
          <View style={{ height: 4 }} />
          {heading(ar ? "المزيد" : "More")}
          {toggle(ar ? "دخول مجاني" : "Free entry", ar ? "الفعاليات التي لا تحتاج إلى شراء تذكرة" : "Only events you don't pay to enter", filters.free, (free) => set({ free }))}
          {events.length || filters.onSale ? toggle(ar ? "التذاكر على iTicket" : "Tickets on iTicket", ar ? "الفعاليات التي يمكنك شراء تذاكرها هنا" : "Only events you can buy in this app", filters.onSale, (onSale) => set({ onSale })) : null}
        </ScrollView>
        <View style={{ flexDirection: row, gap: 10, paddingHorizontal: 18, paddingTop: 12, paddingBottom: 26, borderTopWidth: 1, borderColor: line }}>
          <Pressable accessibilityRole="button" disabled={!count} onPress={() => { onFilters(noFilters); setCalendar(false); }} style={{ minHeight: 48, paddingHorizontal: 20, borderRadius: 999, borderWidth: 1, borderColor: line, justifyContent: "center", opacity: count ? 1 : 0.45 }}><Text style={{ color: fg, fontSize: 14, fontWeight: "800" }}>{ar ? "مسح الكل" : "Clear all"}</Text></Pressable>
          <Pressable accessibilityRole="button" onPress={() => setSheet(false)} style={{ flex: 1, minHeight: 48, borderRadius: 999, backgroundColor: "#2563EB", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "white", fontSize: 14, fontWeight: "900" }}>{found ? ar ? `عرض النتائج (${number(found)})` : `Show ${foundText}` : ar ? "لا توجد فعاليات" : "No events found"}</Text></Pressable>
        </View>
      </View>
    </View></Modal>
  </View>;
}

function Calendar({ locale, day, onDay }: { locale: AppLocale; day: string; onDay: (day: string) => void }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A";
  const today = bahrainDate(new Date());
  // First day of the shown month, YYYY-MM-01.
  const [month, setMonth] = useState(() => `${(isDate(day) ? day : today).slice(0, 7)}-01`);
  const first = new Date(`${month}T00:00:00Z`);
  const lead = first.getUTCDay(), length = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const move = (offset: number) => setMonth(new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + offset, 1)).toISOString().slice(0, 10));
  const arrow = (offset: number) => {
    const off = offset < 0 && month <= today;
    return <Pressable accessibilityRole="button" disabled={off} accessibilityLabel={offset < 0 ? ar ? "الشهر السابق" : "Previous month" : ar ? "الشهر التالي" : "Next month"} onPress={() => move(offset)} style={{ padding: 12, opacity: off ? 0.25 : 1 }}><Feather name={offset < 0 !== ar ? "chevron-left" : "chevron-right"} size={20} color={fg} /></Pressable>;
  };
  // Seven equal columns in each week, so a rounded width can't push the last day to the next line.
  const cells = [...Array<number>(lead).fill(0), ...Array.from({ length }, (_, index) => index + 1)];
  while (cells.length % 7) cells.push(0);
  const weeks = Array.from({ length: cells.length / 7 }, (_, index) => cells.slice(index * 7, index * 7 + 7));
  return <View style={{ borderRadius: 16, padding: 10, backgroundColor: dark ? "#1C1C1C" : "#F5F7FC" }}>
    <View style={{ flexDirection: row, alignItems: "center", justifyContent: "space-between" }}>{arrow(-1)}<Text style={{ color: fg, fontSize: 15, fontWeight: "800" }}>{whatsOnDay(month, locale, { month: "long", year: "numeric" })}</Text>{arrow(1)}</View>
    <View style={{ flexDirection: row }}>{Array.from({ length: 7 }, (_, index) => <Text key={index} style={{ flex: 1, textAlign: "center", color: muted, fontSize: 11, lineHeight: 20 }}>{whatsOnDay(`2026-02-0${index + 1}`, locale, { weekday: ar ? "narrow" : "short" })}</Text>)}</View>
    {weeks.map((week, index) => <View key={index} style={{ flexDirection: row }}>{week.map((date, position) => {
      const value = `${month.slice(0, 8)}${String(date).padStart(2, "0")}`;
      const on = !!date && value === day, past = !date || value < today;
      return <Pressable key={position} accessibilityRole="button" accessibilityState={{ selected: on, disabled: past }} disabled={past} onPress={() => onDay(value)} style={{ flex: 1, height: 42, alignItems: "center", justifyContent: "center" }}>
        {date ? <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: on ? "#2563EB" : "transparent", borderWidth: value === today ? 1 : 0, borderColor: "#2563EB" }}><Text style={{ color: on ? "white" : fg, opacity: past ? 0.3 : 1, fontSize: 14, fontWeight: "700" }}>{date.toLocaleString(ar ? "ar-BH" : "en-BH")}</Text></View> : null}
      </Pressable>;
    })}</View>)}
  </View>;
}
