import React from "react";
import { Pressable, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Picture } from "./Picture";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";
import { formatDate } from "../features/format";
import { bahrainDate } from "../features/discoveryFilters";
import { eventPrice, eventTitle, type AppLocale } from "../features/nativeMarketplace";
import { isOnDay, whatsOnDates, whatsOnDay, type WhatsOnItem } from "../features/whatsOn";
import type { DiscoverEvent } from "../types";

// How wide a 16:9 picture is when it fills the 84-high end of a row.
const ROW_PICTURE = 150;

/** One event in a list: its picture, name, date and place. */
export function EventRow({ locale, title, date, place, imageUrl, onPress }: { locale: AppLocale; title: string; date: string; place: string; imageUrl?: string | null; onPress: () => void }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const align = ar ? "right" as const : "left" as const;
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", borderRadius: 12, overflow: "hidden", backgroundColor: dark ? "#181818" : "#F1F5FC", minHeight: 84 }}>
    {/* Absolute, so the picture fills the row and never sets its height. */}
    <View style={{ width: 112, alignSelf: "stretch", backgroundColor: dark ? "#111111" : "#E5EBF5" }}>{imageUrl ? <Picture uri={imageUrl} width={ROW_PICTURE} style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }} resizeMode="cover" /> : null}</View>
    <View style={{ flex: 1, paddingHorizontal: 11, paddingVertical: 9, gap: 2 }}>
      <Text numberOfLines={2} style={{ color: dark ? "#F1F5F9" : "#101B32", fontSize: 13, lineHeight: 20, fontWeight: "700", textAlign: align }}>{title}</Text>
      <Text numberOfLines={1} style={{ color: dark ? "#67E8F9" : "#007F99", fontSize: 11, lineHeight: 17, fontWeight: "700", textAlign: align }}>{date}</Text>
      <Text numberOfLines={1} style={{ color: dark ? "#A4B4CB" : "#53647A", fontSize: 11, lineHeight: 17, textAlign: align }}>{place}</Text>
    </View>
  </Pressable>;
}

/**
 * A week as a line of dates, each with its events. An event of a few days is under each of them.
 * Events open on every one of the days are listed once, before the dates.
 */
export function EventTimeline({ days, events, items, locale, onEvent, onGuide }: { days: string[]; events: DiscoverEvent[]; items: WhatsOnItem[]; locale: AppLocale; onEvent: (event: DiscoverEvent) => void; onGuide: (item: WhatsOnItem) => void }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A";
  const today = bahrainDate(new Date());
  const tomorrow = bahrainDate(new Date(Date.now() + 86400000));
  const always = days.length > 1 ? items.filter((item) => days.every((day) => isOnDay(item, day))) : [];
  const dated = items.filter((item) => !always.includes(item));
  const groups = days.map((day) => ({
    day, events: events.filter((event) => bahrainDate(new Date(event.startsAt)) === day), items: dated.filter((item) => isOnDay(item, day)),
  })).filter((group) => group.events.length || group.items.length);
  const guideRow = (item: WhatsOnItem) => <EventRow key={item.id} locale={locale} title={(ar && item.titleAr) || item.title} date={whatsOnDates(item, locale)} place={(ar && item.venueAr) || item.venue} imageUrl={item.imageUrl} onPress={() => onGuide(item)} />;

  const group = (key: string, badge: React.ReactNode, title: string, count: number, last: boolean, rows: React.ReactNode) => <View key={key} style={{ flexDirection: row, gap: 12 }}>
    <View style={{ width: 46, alignItems: "center" }}>
      <View style={{ width: 46, height: 50, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#2563EB" }}>{badge}</View>
      {last ? null : <View style={{ flex: 1, width: 2, backgroundColor: dark ? "#334155" : "#CBD5E1" }} />}
    </View>
    <View style={{ flex: 1, gap: 9, paddingBottom: 26 }}>
      <View style={{ minHeight: 50, justifyContent: "center" }}>
        <Text accessibilityRole="header" style={{ color: fg, fontSize: 16, lineHeight: 24, fontWeight: "800", textAlign: align }}>{title}</Text>
        <Text style={{ color: muted, fontSize: 12, lineHeight: 18, textAlign: align }}>{ar ? `الفعاليات: ${count.toLocaleString("ar-BH")}` : `${count} ${count === 1 ? "event" : "events"}`}</Text>
      </View>
      {rows}
    </View>
  </View>;

  return <View testID="event-timeline" style={{ paddingHorizontal: 16 }}>
    {always.length ? group("always", <Feather name="repeat" size={19} color="white" />, ar ? "كل يوم في هذه الفترة" : days[0] === today ? "Every day this week" : "Every day next week", always.length, !groups.length, always.map(guideRow)) : null}
    {groups.map(({ day, events: own, items: listed }, index) => {
      const name = whatsOnDay(day, locale, { weekday: "long" });
      const near = day === today ? ar ? "اليوم" : "Today" : day === tomorrow ? ar ? "غدًا" : "Tomorrow" : "";
      return group(day, <>
        <Text style={{ color: "white", fontSize: 18, lineHeight: 24, fontWeight: "900" }}>{whatsOnDay(day, locale, { day: "numeric" })}</Text>
        <Text style={{ color: "white", fontSize: ar ? 9 : 10, lineHeight: 15, fontWeight: "700" }}>{whatsOnDay(day, locale, { month: "short" })}</Text>
      </>, near ? `${near} · ${name}` : name, own.length + listed.length, index === groups.length - 1, <>
        {own.map((event) => <EventRow key={event.id} locale={locale} title={eventTitle(event, locale)} date={`${formatDate(new Date(event.startsAt), ar ? "ar-BH" : "en-BH", { hour: "numeric", minute: "2-digit", timeZone: event.timezone || "Asia/Bahrain" })} · ${eventPrice(event, locale)}`} place={(ar ? event.venueNameAr : null) || event.venueName || event.companyName} imageUrl={event.coverImageUrl} onPress={() => onEvent(event)} />)}
        {listed.map(guideRow)}
      </>);
    })}
  </View>;
}
