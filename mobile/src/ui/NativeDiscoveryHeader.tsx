import React, { useEffect, useMemo, useRef, useState } from "react";
import { Image, PanResponder, Pressable, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./typography";
import { eventPrice, eventTitle, nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import type { DiscoverEvent } from "../types";

export function NativeDiscoveryHeader({ events, locale, onOpen }: { events: DiscoverEvent[]; locale: AppLocale; onOpen: (event: DiscoverEvent) => void }) {
  const ar = locale === "ar";
  const [index, setIndex] = useState(0);
  const touching = useRef(false);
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
  </View>;
}
