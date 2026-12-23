import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, BackHandler, Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text } from "../typography";
import { useAppAppearance } from "../../features/appAppearance";
import type { AppLocale } from "../../features/nativeMarketplace";
import { bahrainDate } from "../../features/discoveryFilters";
import { useWhatsOn } from "../WhatsOnSection";
import { GuestListArt, PostersArt, SeatsArt, TicketArt } from "./SlideArt";

const copy = {
  en: {
    skip: "Skip", next: "Next", start: "Start exploring", signIn: "Sign in or create account", language: "العربية",
    slides: [
      ["See what's on in Bahrain", "Concerts, brunches, family days and festivals, all in one place."],
      ["Pick your exact seat", "On events with a seat map, see the room in 3D and choose your table or seat."],
      ["Tickets on your phone", "Show the QR code at the door, or send a ticket to a friend."],
      ["Get on the guest list", "Join private events and add your friends in a few taps."],
    ],
  },
  ar: {
    skip: "تخطي", next: "التالي", start: "ابدأ الآن", signIn: "تسجيل الدخول أو إنشاء حساب", language: "English",
    slides: [
      ["اكتشف فعاليات البحرين", "حفلات وبرانش وأيام عائلية ومهرجانات، كلها في مكان واحد."],
      ["اختر مقعدك بنفسك", "في الفعاليات التي لها مخطط مقاعد، شاهد القاعة ثلاثية الأبعاد واختر طاولتك أو مقعدك."],
      ["تذكرتك في هاتفك", "أظهر رمز QR عند الباب، أو أرسل تذكرة إلى صديق."],
      ["انضم إلى قائمة الضيوف", "شارك في الفعاليات الخاصة وأضف أصدقاءك بلمسات قليلة."],
    ],
  },
} as const;
const COUNT = 4;
const STUB = 148;
// Posters for the first slide come from these groups first.
const POSTER_GROUPS = ["family-festivals", "concerts", "sports", "theatre", "exhibitions", "comedy", "brunches", "attractions"];

/** Shown once, after the first opening. Each slide is a ticket: the picture above, the words on the stub. */
export function WelcomeSlides({ locale, playing, onLocale, onFinish, onGone }: { locale: AppLocale; playing: boolean; onLocale: (locale: AppLocale) => void; onFinish: (signIn: boolean) => void; onGone: () => void }) {
  const { dark } = useAppAppearance();
  const { width } = useWindowDimensions();
  const c = copy[locale], ar = locale === "ar";
  const [page, setPage] = useState(0);
  const [pagerHeight, setPagerHeight] = useState(0);
  const pager = useRef<ScrollView>(null);
  const leave = useRef(new Animated.Value(0)).current;
  const leaving = useRef(false);
  const guide = useWhatsOn(false);
  const posters = useMemo(() => {
    const today = bahrainDate(new Date());
    const current = guide.items.filter((item) => item.to >= today && item.imageUrl && item.officialImage);
    // One from each group in turn, so the wall shows the whole range.
    const groups = POSTER_GROUPS.map((group) => current.filter((item) => item.category === group));
    const picked: string[] = [];
    for (let n = 0; picked.length < 9 && groups.some((group) => group.length > n); n += 1) for (const group of groups) if (group[n] && picked.length < 9 && !picked.includes(group[n].imageUrl)) picked.push(group[n].imageUrl);
    return picked;
  }, [guide.items]);

  // Arabic pages run right to left: the first slide sits at the far right.
  const place = (index: number) => (ar ? COUNT - 1 - index : index);
  const show = (index: number, animated = true) => { setPage(index); pager.current?.scrollTo({ x: place(index) * width, animated }); };

  function finish(signIn: boolean) {
    if (leaving.current) return;
    leaving.current = true;
    // The app starts loading underneath while the slides fade away.
    onFinish(signIn);
    Animated.timing(leave, { toValue: 1, duration: 320, delay: 180, useNativeDriver: Platform.OS !== "web" }).start(onGone);
  }

  useEffect(() => {
    const listener = BackHandler.addEventListener("hardwareBackPress", () => { if (page > 0) { show(page - 1); return true; } return false; });
    return () => listener.remove();
  });

  const pageColor = dark ? "#000000" : "#E9EFFE", card = dark ? "#181C2A" : "#FFFFFF", fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#A4B4CB" : "#53647A";
  const accent = dark ? "#22D3EE" : "#0891B2", onAccent = dark ? "#06212A" : "#FFFFFF";
  const row = ar ? "row-reverse" as const : "row" as const;
  const text = { textAlign: ar ? "right" as const : "left" as const, writingDirection: ar ? "rtl" as const : "ltr" as const };
  const cardWidth = Math.min(width - 32, 480);
  const artHeight = Math.max(160, pagerHeight - STUB);
  const last = page === COUNT - 1;
  const arts = [PostersArt, SeatsArt, TicketArt, GuestListArt];

  return <Animated.View style={[StyleSheet.absoluteFill, { backgroundColor: pageColor, opacity: leave.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) }]}>
    <SafeAreaView style={{ flex: 1 }} edges={["top", "bottom"]}>
      <View style={{ flexDirection: row, justifyContent: "space-between", alignItems: "center", height: 52, paddingHorizontal: 16 }}>
        <Pressable accessibilityRole="button" onPress={() => { setPage(0); onLocale(ar ? "en" : "ar"); }} hitSlop={8} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 8 }}><Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{c.language}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => finish(false)} hitSlop={8} style={{ minHeight: 40, justifyContent: "center", paddingHorizontal: 8 }}><Text maxFontSizeMultiplier={1.2} style={{ color: muted, fontWeight: "700", fontSize: 15 }}>{c.skip}</Text></Pressable>
      </View>
      <View style={{ flex: 1 }} onLayout={(event) => setPagerHeight(event.nativeEvent.layout.height)}>
        {pagerHeight ? <ScrollView key={locale} ref={pager} horizontal pagingEnabled showsHorizontalScrollIndicator={false} bounces={false} style={{ flex: 1 }}
          contentOffset={{ x: place(0) * width, y: 0 }}
          onContentSizeChange={() => pager.current?.scrollTo({ x: place(page) * width, animated: false })}
          onMomentumScrollEnd={(event) => setPage(Math.max(0, Math.min(COUNT - 1, place(Math.round(event.nativeEvent.contentOffset.x / width)))))}>
          {Array.from({ length: COUNT }, (_, position) => {
            const index = place(position), Art = arts[index], [title, body] = c.slides[index];
            return <View key={index} style={{ width, height: pagerHeight, alignItems: "center" }}>
              <View style={{ width: cardWidth, height: pagerHeight, borderRadius: 28, overflow: "hidden", backgroundColor: card }}>
                <Art width={cardWidth} height={artHeight} active={playing && page === index} ar={ar} posters={posters} />
                <View style={{ flex: 1, paddingHorizontal: 24, justifyContent: "center", gap: 6 }}>
                  <Text accessibilityRole="header" maxFontSizeMultiplier={1.15} style={[{ color: fg, fontWeight: "800", fontSize: 24, lineHeight: ar ? 38 : 30, letterSpacing: -0.5 }, text]}>{title}</Text>
                  <Text maxFontSizeMultiplier={1.15} style={[{ color: muted, fontSize: 15, lineHeight: ar ? 25 : 22 }, text]}>{body}</Text>
                </View>
                {/* The perforation, with the ticket's two notches. */}
                <View pointerEvents="none" style={{ position: "absolute", left: 0, right: 0, top: artHeight - 13, height: 26, justifyContent: "center" }}>
                  <View style={{ position: "absolute", left: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: pageColor }} />
                  <View style={{ position: "absolute", right: -13, width: 26, height: 26, borderRadius: 13, backgroundColor: pageColor }} />
                </View>
              </View>
            </View>;
          })}
        </ScrollView> : null}
      </View>
      <View style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8, width: "100%", maxWidth: 512, alignSelf: "center" }}>
        <View accessible accessibilityLabel={`${page + 1} / ${COUNT}`} style={{ flexDirection: row, justifyContent: "center", gap: 7, paddingBottom: 16 }}>
          {Array.from({ length: COUNT }, (_, index) => <View key={index} style={{ width: index === page ? 24 : 7, height: 7, borderRadius: 4, backgroundColor: index === page ? accent : dark ? "#3A4256" : "#B9C6E4" }} />)}
        </View>
        <Pressable accessibilityRole="button" onPress={() => (last ? finish(false) : show(page + 1))} style={({ pressed }) => ({ height: 56, borderRadius: 18, backgroundColor: accent, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}><Text maxFontSizeMultiplier={1.2} style={{ color: onAccent, fontWeight: "800", fontSize: 17 }}>{last ? c.start : c.next}</Text></Pressable>
        {/* Keeps its space on every slide so nothing jumps on the last one. */}
        <Pressable accessibilityRole="button" disabled={!last} accessibilityElementsHidden={!last} importantForAccessibility={last ? "auto" : "no-hide-descendants"} onPress={() => finish(true)} style={{ height: 44, alignItems: "center", justifyContent: "center", opacity: last ? 1 : 0 }}><Text maxFontSizeMultiplier={1.2} style={{ color: fg, fontWeight: "700", fontSize: 15 }}>{c.signIn}</Text></Pressable>
      </View>
    </SafeAreaView>
  </Animated.View>;
}
