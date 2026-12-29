import React, { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Image, PixelRatio, Platform, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { CoverVideo } from "./CoverVideo";
import { page, useScreen } from "./page";
import { Picture } from "./Picture";
import { winTickets } from "./TicketDraw";
import { Text } from "./typography";
import { whatsOnCategory } from "./WhatsOnSection";
import { bahrainDate } from "../features/discoveryFilters";
import { eventPrice, eventTitle, nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import { drawIsOpen, whatsOnDates, type WhatsOnGuide, type WhatsOnItem } from "../features/whatsOn";
import type { DiscoverEvent } from "../types";

const LIMIT = 6;
const SECONDS_EACH = 9;
// A video gets a little longer.
const VIDEO_SECONDS = 15;
// A picture stretched more than this looks soft on a phone.
const MAX_STRETCH = 1.35;
// Width in pixels of the small copy behind a poster.
const SOFT_WIDTH = 256;

/** A big card on the home page: an event sold on iTicket, or one from the What's on guide. */
export type FeaturedEvent = { id: string; imageUrl: string } & ({ kind: "event"; event: DiscoverEvent } | { kind: "guide"; item: WhatsOnItem });

/** Guide events marked as featured come first (an open ticket draw before the others), then events sold on iTicket. Free places go to the guide, one from each category in turn. */
export function featuredEvents(events: DiscoverEvent[], guide: WhatsOnGuide): FeaturedEvent[] {
  const own = events.filter((event) => event.coverImageUrl).map((event) => ({ kind: "event" as const, id: event.id, imageUrl: event.coverImageUrl as string, event }));
  const today = bahrainDate(new Date());
  const pinned = guide.items.filter((item) => item.featured && item.to >= today && item.imageUrl).sort((a, b) => Number(drawIsOpen(b)) - Number(drawIsOpen(a))).map((item) => ({ kind: "guide" as const, id: item.id, imageUrl: item.imageUrl, item }));
  const groups = new Map<string, WhatsOnItem[]>();
  for (const item of guide.items) {
    if (item.featured || item.to < today || item.repeats || !item.officialImage || !item.imageUrl) continue;
    groups.set(item.category, [...groups.get(item.category) ?? [], item]);
  }
  // In each category, events still to start go before the ones already running for weeks.
  const queues = [...groups.values()].map((items) => [...items].sort((a, b) => Number(a.from < today) - Number(b.from < today) || a.from.localeCompare(b.from)));
  const picks: FeaturedEvent[] = [...pinned, ...own].slice(0, LIMIT);
  for (let round = 0; picks.length < LIMIT && queues.some((queue) => queue[round]); round += 1) {
    for (const queue of queues) if (queue[round] && picks.length < LIMIT) picks.push({ kind: "guide", id: queue[round].id, imageUrl: queue[round].imageUrl, item: queue[round] });
  }
  return picks;
}

/** The full-screen cards behind the clock and the round buttons. Swipe sideways, or wait for the next one. */
export const FeaturedEvents = React.memo(function FeaturedEvents({ items, guide, locale, height, top, saved, onSave, onEvent, onGuide }: {
  items: FeaturedEvent[]; guide: WhatsOnGuide; locale: AppLocale; height: number; top: number;
  saved: string[]; onSave: (id: string) => void; onEvent: (event: DiscoverEvent) => void; onGuide: (item: WhatsOnItem) => void;
}) {
  const { width } = useScreen();
  const ar = locale === "ar";
  const list = useRef<FlatList<FeaturedEvent>>(null);
  const touching = useRef(false);
  const [index, setIndex] = useState(0);
  const shown = Math.min(index, items.length - 1);

  const current = items[shown];
  const seconds = current?.kind === "event" && current.event.coverVideo ? VIDEO_SECONDS : SECONDS_EACH;

  useEffect(() => {
    if (items.length < 2) return;
    const timer = setInterval(() => {
      if (!touching.current) list.current?.scrollToOffset({ offset: ((shown + 1) % items.length) * width, animated: true });
    }, seconds * 1000);
    return () => clearInterval(timer);
  }, [items.length, seconds, shown, width]);

  const onScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => setIndex(Math.max(0, Math.round(event.nativeEvent.contentOffset.x / width))), [width]);
  const release = () => { touching.current = false; };

  return <View testID="featured-events" style={{ width, height, alignSelf: "center", backgroundColor: "#0B1120" }}>
    <FlatList key={`${locale}-${width}`} ref={list} horizontal pagingEnabled inverted={ar} data={items} extraData={shown} keyExtractor={(item) => item.id} style={{ flexGrow: 0, flexShrink: 0, width, height }} showsHorizontalScrollIndicator={false}
      getItemLayout={(_data, position) => ({ length: width, offset: width * position, index: position })} onScroll={onScroll} scrollEventThrottle={32}
      onTouchStart={() => { touching.current = true; }} onTouchEnd={release} onTouchCancel={release} initialNumToRender={2} windowSize={3}
      renderItem={({ item, index: position }) => <Card featured={item} active={position === shown} guide={guide} locale={locale} width={width} height={height} top={top} saved={saved.includes(item.id)} onSave={() => onSave(item.id)} onOpen={() => item.kind === "event" ? onEvent(item.event) : onGuide(item.item)} />} />
    {items.length > 1 ? <View pointerEvents="none" style={{ position: "absolute", bottom: 18, left: 0, right: 0, flexDirection: ar ? "row-reverse" : "row", justifyContent: "center", gap: 6 }}>
      {items.map((item, position) => <View key={item.id} style={{ width: position === shown ? 22 : 6, height: 6, borderRadius: 3, backgroundColor: position === shown ? "#FFFFFF" : "#FFFFFF66" }} />)}
    </View> : null}
  </View>;
});

function Card({ featured, active, guide, locale, width, height, top, saved, onSave, onOpen }: { featured: FeaturedEvent; active: boolean; guide: WhatsOnGuide; locale: AppLocale; width: number; height: number; top: number; saved: boolean; onSave: () => void; onOpen: () => void }) {
  const ar = locale === "ar";
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const [size, setSize] = useState<{ w: number; h: number } | null>(null);
  useEffect(() => {
    let mounted = true;
    Image.getSize(featured.imageUrl, (w, h) => { if (mounted && w && h) setSize({ w, h }); }, () => undefined);
    return () => { mounted = false; };
  }, [featured.imageUrl]);
  // With a cover video the video's size counts, and the picture behind it is cut to the same shape.
  const video = featured.kind === "event" ? featured.event.coverVideo : null;
  const shape = video ? { w: video.width, h: video.height } : size;
  const ratio = shape ? shape.w / shape.h : 16 / 9;
  // Only an upright picture that is big enough fills the screen. Every other picture is shown whole, so it stays sharp.
  // A card wider than it is tall, on a tablet, would cut most of it away.
  const fills = !!shape && ratio < 0.9 && width < height && Math.max(width / shape.w, height / shape.h) * PixelRatio.get() <= MAX_STRETCH;

  const own = featured.kind === "event" ? featured.event : null;
  const item = featured.kind === "guide" ? featured.item : null;
  const draw = item && drawIsOpen(item) ? item.draw : undefined;
  const title = own ? eventTitle(own, locale) : item ? (ar && item.titleAr) || item.title : "";
  const date = own ? nativeEventDate(own.startsAt, locale, own.timezone) : item ? whatsOnDates(item, locale) : "";
  const venue = own ? (ar ? own.venueNameAr : null) || own.venueName || own.companyName : item ? (ar && item.venueAr) || item.venue : "";
  const category = own ? (ar ? own.categoryAr : null) || own.category : item ? whatsOnCategory(guide, item, locale) : "";
  return <Pressable accessibilityRole="button" accessibilityLabel={title} onPress={onOpen} style={{ width, height, overflow: "hidden" }}>
    {/* Only the card on screen plays its video, so the others cost nothing. */}
    {fills ? <><Image accessible={false} source={{ uri: featured.imageUrl }} resizeMode="cover" style={[StyleSheet.absoluteFill, { width, height }]} />{video && active ? <CoverVideo url={video.url} /> : null}</> : <WholePoster uri={featured.imageUrl} ratio={ratio} sourceWidth={size?.w ?? 1120} width={width} height={height} top={top} video={active ? video?.url : undefined} />}
    <LinearGradient pointerEvents="none" colors={["rgba(5,8,20,0.6)", "rgba(5,8,20,0)", "rgba(5,8,20,0)", "rgba(5,8,20,0.8)", "rgba(5,8,20,0.94)"]} locations={[0, 0.2, 0.48, 0.74, 1]} style={StyleSheet.absoluteFill} />
    <View style={{ flex: 1, justifyContent: "flex-end", paddingHorizontal: 16, paddingBottom: 44 }}>
      <View style={{ ...page(700), gap: 7 }}>
        <View style={{ flexDirection: row, gap: 7 }}>
          {category ? <View style={{ backgroundColor: "#FFFFFF2E", borderRadius: 99, paddingHorizontal: 11, paddingVertical: 4 }}><Text style={{ color: "white", fontSize: 11, lineHeight: 17, fontWeight: "700" }}>{category}</Text></View> : null}
          {draw ? <View style={{ backgroundColor: "#FCD34D", borderRadius: 99, paddingHorizontal: 11, paddingVertical: 4 }}><Text style={{ color: "#0F172A", fontSize: 11, lineHeight: 17, fontWeight: "900" }}>{winTickets(draw.tickets, ar)}</Text></View> : null}
        </View>
        <Text numberOfLines={3} style={{ color: "white", fontSize: 31, lineHeight: ar ? 46 : 36, fontWeight: "900", textAlign: align }}>{title}</Text>
        {([["calendar", date], ["map-pin", venue]] as const).map(([icon, text]) => <View key={icon} style={{ flexDirection: row, alignItems: "center", gap: 8 }}><Feather name={icon} size={14} color="#A5F3FC" /><Text numberOfLines={1} style={{ flex: 1, color: "#E2E8F0", fontSize: 14, lineHeight: 22, fontWeight: "700", textAlign: align }}>{text}</Text></View>)}
        <View style={{ flexDirection: row, alignItems: "center", gap: 10, marginTop: 9 }}>
          <View style={{ flex: 1, minHeight: 50, borderRadius: 999, backgroundColor: "#FFFFFF", flexDirection: row, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 }}><Text numberOfLines={1} style={{ color: "#0F172A", fontSize: 15, lineHeight: 23, fontWeight: "900" }}>{own ? `${ar ? "احجز تذكرتك" : "Get tickets"} · ${eventPrice(own, locale)}` : draw ? ar ? "سجّل في السحب" : "Register for the draw" : ar ? "عرض الفعالية" : "See event"}</Text></View>
          {own ? <Pressable accessibilityRole="button" accessibilityLabel={ar ? "حفظ الفعالية" : "Save event"} accessibilityState={{ selected: saved }} onPress={onSave} style={{ width: 50, height: 50, borderRadius: 25, alignItems: "center", justifyContent: "center", backgroundColor: "#0F172A73", borderWidth: 1, borderColor: "#FFFFFF40" }}><Ionicons name={saved ? "heart" : "heart-outline"} size={22} color={saved ? "#F472B6" : "white"} /></Pressable> : null}
        </View>
      </View>
    </View>
  </Pressable>;
}

/** The whole picture from edge to edge. Mirrored soft copies above and under it carry its colours on. */
function WholePoster({ uri, ratio, sourceWidth, width, height, top, video }: { uri: string; ratio: number; sourceWidth: number; width: number; height: number; top: number; video?: string }) {
  // The text under the poster needs about 270.
  const room = Math.max(120, height - top - 270);
  const posterHeight = Math.min(width / ratio, room), posterWidth = posterHeight * ratio;
  const posterTop = top + (room - posterHeight) / 2, left = (width - posterWidth) / 2;
  // Blurring is slow work for the phone, so the soft copies start from a very small picture. Phones measure
  // the blur in the picture's own pixels, so it shrinks with the picture and looks the same.
  const blur = (radius: number) => Platform.OS === "web" ? radius : Math.max(1.5, radius * Math.min(1, SOFT_WIDTH / sourceWidth));
  const softWidth = SOFT_WIDTH / PixelRatio.get();
  const mirror = (position: number) => <Picture accessible={false} uri={uri} width={softWidth} resizeMode="cover" blurRadius={blur(9)} style={{ position: "absolute", top: position, left, width: posterWidth, height: posterHeight, transform: [{ scaleY: -1 }] }} />;
  return <>
    <Picture accessible={false} uri={uri} width={softWidth} resizeMode="cover" blurRadius={blur(24)} style={[StyleSheet.absoluteFill, { width, height, transform: [{ scale: 1.15 }] }]} />
    {mirror(posterTop - posterHeight + 6)}
    {mirror(posterTop + posterHeight - 6)}
    <Image accessible={false} source={{ uri }} resizeMode="cover" style={{ position: "absolute", top: posterTop, left, width: posterWidth, height: posterHeight }} />
    {video ? <View style={{ position: "absolute", top: posterTop, left, width: posterWidth, height: posterHeight }}><CoverVideo url={video} /></View> : null}
  </>;
}
