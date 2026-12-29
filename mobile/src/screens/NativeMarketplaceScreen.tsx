import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Alert, Animated, BackHandler, Pressable, StyleSheet, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Feather from "@expo/vector-icons/Feather";
import { NativePolicyScreen } from "./NativePolicyScreen";
import { NativeOrganizerScreen } from "./NativeOrganizerScreen";
import Ionicons from "@expo/vector-icons/Ionicons";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "../ui/typography";
import { Picture } from "../ui/Picture";
import { BrandWordmark } from "../ui/BrandWordmark";
import { HomeTopBar, topBarFade } from "../ui/HomeTopBar";
import { FeaturedEvents, featuredEvents } from "../ui/FeaturedEvents";
import { DiscoveryShelves } from "../ui/DiscoveryShelves";
import { filterWhatsOn, WhatsOnDetails, WhatsOnHeading, WhatsOnSection, useWhatsOn } from "../ui/WhatsOnSection";
import { CategoryCircles, homeCategories } from "../ui/CategoryCircles";
import { SearchHeader } from "../ui/SearchHeader";
import { EventRow, EventTimeline } from "../ui/EventTimeline";
import { chosenDays, discoveryMatches, filterCount, isWeek, noFilters, type SearchFilters } from "../features/discoveryFilters";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { fetchDiscoverEvents } from "../api/mobileClient";
import { getApiBaseUrl } from "../config";
import { appPageUrl, eventPrice, eventTitle, filterEvents, nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import { whatsOnDates, type WhatsOnItem } from "../features/whatsOn";
import type { DiscoverEvent } from "../types";
import { PublicWebsiteScreen } from "./PublicWebsiteScreen";
import { NativeAccountScreen } from "./NativeAccountScreen";
import { NativeConferenceScreen } from "./NativeConferenceScreen";
import { NativeStaffScreen } from "./NativeStaffScreen";
import { NativeEventScreen } from "./NativeEventScreen";
import { useScreen } from "../ui/page";
import { useCustomer } from "../features/customerContext";
import { connectNativePush, markPushQuestionAsked, pushQuestionAsked, readPushPreferences, refreshNativePush, useNativePushNavigation } from "../features/nativePush";
import { isPushConfigured } from "../config";
import { useAppAppearance } from "../features/appAppearance";

const SAVED_KEY = "iticket_public_favourites_v1";
const LOCALE_KEY = "iticket_native_locale_v1";
// Last event list, shown straight away on the next open while a fresh copy loads.
const EVENTS_KEY = "iticket_discover_events_v1";
type Tab = "home" | "search" | "saved";
const copy = {
  en: { home: "Discover", search: "Search", saved: "Saved", tickets: "My tickets", conference: "Conferences", account: "Account", headline: "Your next great experience", subtitle: "Discover events. Make memories.", placeholder: "Search events, venues or artists", empty: "No events found", emptySaved: "Save an event to find it here later.", retry: "Try again", error: "We couldn't refresh events. Please try again.", back: "Back", details: "Full event details & tickets", about: "About this event", share: "Share event", save: "Save event", unsave: "Remove saved event", close: "Close page", language: "العربية", unavailable: "Date to be announced" },
  ar: { home: "اكتشف", search: "بحث", saved: "المحفوظات", tickets: "تذاكري", conference: "المؤتمرات", account: "حسابي", headline: "تجربتك الرائعة القادمة", subtitle: "اكتشف الفعاليات واصنع الذكريات", placeholder: "ابحث عن الفعاليات أو الأماكن أو الفنانين", empty: "لم يتم العثور على فعاليات", emptySaved: "احفظ فعالية لتجدها هنا لاحقاً", retry: "حاول مرة أخرى", error: "تعذر تحديث الفعاليات. يرجى المحاولة مجدداً", back: "رجوع", details: "تفاصيل الفعالية والتذاكر", about: "عن الفعالية", share: "مشاركة الفعالية", save: "حفظ الفعالية", unsave: "إزالة من المحفوظات", close: "إغلاق الصفحة", language: "English", unavailable: "سيتم الإعلان عن الموعد" },
};

/** Where the screen starts: below the clock, or behind it with a picture or a plain bar under the clock. */
export type TopArea = "below" | "picture" | "bar";

/** One line of the search or favourites list. */
type ListItem = { key: string; event: DiscoverEvent } | { key: string; heading: true } | { key: string; guide: WhatsOnItem };
/** On a tablet, events of the same kind share a line. */
type ListRow = ListItem | { key: string; cells: ListItem[] };

function inColumns(items: ListItem[], columns: number): ListRow[] {
  if (columns === 1) return items;
  const rows: { key: string; cells: ListItem[] }[] = [];
  for (const item of items) {
    const line = rows[rows.length - 1];
    if (line && line.cells.length < columns && !("heading" in item) && ("event" in item ? "event" in line.cells[0] : "guide" in line.cells[0])) line.cells.push(item);
    else rows.push({ key: item.key, cells: [item] });
  }
  return rows;
}

export const NativeMarketplaceScreen = React.memo(function NativeMarketplaceScreen({ initialLocale = "en", initialScreen = null, locked = false, onTopArea, onResting }: { initialLocale?: AppLocale; initialScreen?: "account" | null; /** Only shown behind the update panel: asks nothing and opens nothing. */ locked?: boolean; onTopArea: (value: TopArea) => void; /** True on the home page with nothing open: a moment when a message interrupts nobody. */ onResting: (value: boolean) => void }) {
  const appearance = useAppAppearance();
  const s = appearance.dark ? darkStyles : baseStyles;
  const customer = useCustomer();
  const [locale, setLocale] = useState<AppLocale>(initialLocale);
  const [tab, setTab] = useState<Tab>("home");
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<SearchFilters>(noFilters);
  const [events, setEvents] = useState<DiscoverEvent[]>([]);
  const [saved, setSaved] = useState<string[]>([]);
  const [selected, setSelected] = useState<DiscoverEvent | null>(null);
  const [guideEvent, setGuideEvent] = useState<WhatsOnItem | null>(null);
  // The event whose ticket draw sent the person to sign in. It opens again once they are in.
  const [drawEvent, setDrawEvent] = useState<WhatsOnItem | null>(null);
  const insets = useSafeAreaInsets();
  const { width: windowWidth, height: windowHeight, tablet, twoColumns } = useScreen();
  const [rootHeight, setRootHeight] = useState(windowHeight - insets.bottom);
  const [scrolled, setScrolled] = useState(false);
  const scrollY = useRef(new Animated.Value(0)).current;
  const [cartDrafts, setCartDrafts] = useState<Record<string, Record<string, number>>>({});
  const [webUrl, setWebUrl] = useState<string | null>(null);
  const [webToken, setWebToken] = useState<string | null>(null);
  const [screen, setScreen] = useState<"account" | "wallet" | "conference" | "staff" | "organizer" | null>(initialScreen);
  // Set when an organiser opens the door scanner from one of their events.
  const [scannerEventId, setScannerEventId] = useState<string | null>(null);
  // Other ways into the scanner (Profile > Staff scanner) use the event code.
  useEffect(() => { if (screen !== "staff" && screen !== "organizer") setScannerEventId(null); }, [screen]);
  useEffect(() => {
    if (!drawEvent) return;
    if (customer.session) { if (screen === "account") { setScreen(null); setGuideEvent(drawEvent); } }
    else if (screen !== "account") setDrawEvent(null);
  }, [customer.session, drawEvent, screen]);
  // Set after a payment so My tickets opens that event's tickets straight away.
  const [walletEventId, setWalletEventId] = useState<string | null>(null);
  useEffect(() => { if (screen !== "wallet") setWalletEventId(null); }, [screen]);
  const [busy, setBusy] = useState(true);
  const whatsOn = useWhatsOn(busy);
  const [error, setError] = useState(false);
  const [storageError, setStorageError] = useState(false);
  const mounted = useRef(true);
  const requestId = useRef(0);
  const hasEvents = useRef(false);
  const shownEvents = useRef("");
  hasEvents.current = events.length > 0;
  const c = copy[locale];
  const localeRef = useRef(locale);
  localeRef.current = locale;
  // Keep this phone's notification registration fresh and linked to the signed-in account.
  const pushUserId = customer.session?.userId;
  useEffect(() => {
    void (async () => {
      try { await refreshNativePush(pushUserId ? await customer.token() : undefined); } catch { /* Retried on next open. */ }
    })();
  }, [pushUserId]); // eslint-disable-line react-hooks/exhaustive-deps
  // When the app language changes, tell the server so notifications arrive in that language.
  const reportPushLocale = (next: AppLocale) => {
    void (async () => {
      try { await refreshNativePush(customer.session ? await customer.token() : undefined, next); } catch { /* Sent again on next open. */ }
    })();
  };
  // Ask once per phone, a few seconds after the app opens, whether to turn notifications on.
  useEffect(() => {
    if (locked || !isPushConfigured()) return;
    let active = true;
    const timer = setTimeout(() => {
      void (async () => {
        if (!active || await pushQuestionAsked() || (await readPushPreferences()).enabled) return;
        await markPushQuestionAsked();
        const ar = localeRef.current === "ar";
        Alert.alert(
          ar ? "تفعيل الإشعارات؟" : "Turn on notifications?",
          ar ? "احصل على تنبيهات بالفعاليات الجديدة وأي تغييرات على تذاكرك." : "Get alerts about new events and any changes to your tickets.",
          [
            { text: ar ? "ليس الآن" : "Not now", style: "cancel" },
            { text: ar ? "تفعيل" : "Turn on", onPress: () => { void (async () => { try { await connectNativePush(customer.session ? await customer.token() : undefined, undefined, true); } catch { /* Can be turned on later in Account > Settings. */ } })(); } },
          ],
        );
      })().catch(() => undefined);
    }, 4000);
    return () => { active = false; clearTimeout(timer); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useNativePushNavigation((url) => {
    if (locked) return;
    const target = new URL(url);
    if (target.pathname.startsWith("/private-event/")) setScreen("conference");
    else if (target.pathname.startsWith("/account")) setScreen(target.pathname.includes("tickets") ? "wallet" : "account");
    else {
      const event = events.find((item) => new URL(item.publicUrl, getApiBaseUrl()).pathname === target.pathname);
      if (event) { setScreen(null); setSelected(event); }
      else setWebUrl(appPageUrl(getApiBaseUrl(), url, locale));
    }
  });
  const rtl = locale === "ar";
  const textDirection = { writingDirection: rtl ? "rtl" as const : "ltr" as const, textAlign: rtl ? "right" as const : "left" as const };

  const load = useCallback(async (pulled = false) => {
    const id = ++requestId.current;
    // With events already on screen, refresh quietly unless the person pulled to refresh.
    setBusy(pulled || !hasEvents.current);
    setError(false);
    try {
      const result = await fetchDiscoverEvents();
      if (mounted.current && id === requestId.current) {
        const text = JSON.stringify(result.events);
        // The same events as already on screen: nothing to redraw or save.
        if (text !== shownEvents.current) {
          shownEvents.current = text;
          setEvents(result.events);
          void AsyncStorage.setItem(EVENTS_KEY, text).catch(() => undefined);
        }
      }
    } catch {
      if (mounted.current && id === requestId.current && !hasEvents.current) setError(true);
    } finally {
      if (mounted.current && id === requestId.current) setBusy(false);
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load();
    void AsyncStorage.getItem(EVENTS_KEY).then((value) => {
      if (!mounted.current || hasEvents.current || !value) return;
      const cached: unknown = JSON.parse(value);
      if (Array.isArray(cached) && cached.length) { hasEvents.current = true; shownEvents.current = value; setEvents(cached as DiscoverEvent[]); setBusy(false); }
    }).catch(() => undefined);
    void AsyncStorage.multiGet([SAVED_KEY, LOCALE_KEY]).then((values) => {
      if (!mounted.current) return;
      try {
        const ids: unknown = JSON.parse(values[0][1] || "[]");
        if (Array.isArray(ids)) setSaved(ids.filter((id): id is string => typeof id === "string"));
      } catch { setStorageError(true); }
      if (values[1][1] === "ar") setLocale("ar");
    }).catch(() => { if (mounted.current) setStorageError(true); });
    return () => { mounted.current = false; };
  }, [load]);

  useEffect(() => {
    // Embedded screens handle their own history; this handles native details/tabs.
    if (webUrl) return;
    const listener = BackHandler.addEventListener("hardwareBackPress", () => {
      if (selected) { setSelected(null); return true; }
      if (tab !== "home") { setTab("home"); return true; }
      return false;
    });
    return () => listener.remove();
  }, [selected, tab, webUrl]);

  useEffect(() => {
    if (!screen || webUrl) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setScreen(screen === "staff" && scannerEventId ? "organizer" : null); return true; });
    return () => subscription.remove();
  }, [screen, webUrl, scannerEventId]);

  function openPage(path: string) {
    if (path === "/") { setScreen(null); return; }
    if (path === "/account") { setScreen("account"); return; }
    if (path === "/dashboard") { setScreen("organizer"); return; }
    if (path === "/account/tickets") { setScreen("wallet"); return; }
    if (path === "/private-event") { setScreen("conference"); return; }
    let url: string;
    try { url = appPageUrl(getApiBaseUrl(), path, locale); }
    catch { setError(true); return; }
    // The page signs in as the app's customer, so get a fresh sign-in first.
    if (!customer.session) { setWebToken(null); setWebUrl(url); return; }
    void customer.token().then((token) => setWebToken(token), () => setWebToken(null)).finally(() => setWebUrl(url));
  }

  const savedRef = useRef(saved);
  savedRef.current = saved;
  const toggleSaved = useCallback((id: string) => {
    const before = savedRef.current;
    const next = before.includes(id) ? before.filter((value) => value !== id) : [...before, id];
    savedRef.current = next;
    setSaved(next);
    AsyncStorage.setItem(SAVED_KEY, JSON.stringify(next)).then(() => setStorageError(false), () => setStorageError(true));
  }, []);

  function date(event: DiscoverEvent) {
    return nativeEventDate(event.startsAt, locale, event.timezone);
  }

  function navigateDock(target: "home" | "search" | "saved" | "private" | "tickets") {
    setSelected(null);
    if (target === "private") { setScreen("conference"); return; }
    if (target === "tickets") { setScreen("wallet"); return; }
    setScreen(null);
    setTab(target);
    if (target === "home") setFilters(noFilters);
  }

  const listed = useMemo(() => tab === "home" ? [] : filterEvents(events, tab === "search" ? query : "", tab === "saved" ? saved : undefined).filter((event) => tab !== "search" || discoveryMatches(event, filters)), [events, filters, query, saved, tab]);
  // Search also covers the events by other organizers, listed under the ones sold on iTicket.
  const guideResults = useMemo(() => tab === "search" ? filterWhatsOn(whatsOn, filters, query) : [], [filters, query, tab, whatsOn]);

  // The featured cards take the screen above the tab bar, down to the category circles.
  const featured = useMemo(() => featuredEvents(events, whatsOn), [events, whatsOn]);
  const categories = useMemo(() => homeCategories(events, whatsOn.seasons, locale), [events, locale, whatsOn.seasons]);
  const onHome = tab === "home" && !selected && !screen && !webUrl;
  const resting = onHome && !guideEvent;
  useEffect(() => { onResting(resting); }, [onResting, resting]);
  const immersive = onHome && featured.length > 0;
  // On a tablet held upright, only as tall as a picture from edge to edge and the words under it need.
  const roomForHero = Math.max(520, rootHeight - 62 - 118);
  const heroHeight = tablet ? Math.min(roomForHero, Math.round(windowWidth * 9 / 16) + insets.top + 60 + 270) : roomForHero;
  const topArea = !immersive ? "below" : scrolled ? "bar" : "picture";
  useLayoutEffect(() => { onTopArea(topArea); }, [onTopArea, topArea]);
  // The list starts at the top again each time the home page opens, so the bar starts clear too.
  useEffect(() => { scrollY.setValue(0); setScrolled(false); }, [onHome, scrollY]);
  const fade = topBarFade(heroHeight, insets.top);
  const halfway = (fade.start + fade.end) / 2;
  const onHomeScroll = useMemo(() => Animated.event([{ nativeEvent: { contentOffset: { y: scrollY } } }], {
    useNativeDriver: true,
    listener: (event: NativeSyntheticEvent<NativeScrollEvent>) => setScrolled(event.nativeEvent.contentOffset.y > halfway),
  }), [halfway, scrollY]);

  // "This week" and "Next week" show everything on a line of dates instead of a list.
  const week = tab === "search" && isWeek(filters.day) ? chosenDays(filters.day) : null;

  const columns = twoColumns ? 3 : tablet ? 2 : 1;
  const rows = useMemo<ListRow[]>(() => week ? [] : inColumns([
    ...listed.map((event) => ({ key: event.id, event })),
    ...(guideResults.length ? [{ key: "guide-heading", heading: true as const }, ...guideResults.map((guide) => ({ key: `guide-${guide.id}`, guide }))] : []),
  ], columns), [columns, guideResults, listed, !week]); // eslint-disable-line react-hooks/exhaustive-deps

  const openSearch = useCallback((category: string) => { setQuery(""); setFilters({ ...noFilters, category }); setTab("search"); }, []);
  const openPageRef = useRef(openPage);
  openPageRef.current = openPage;
  const listEvent = useCallback(() => openPageRef.current("/contact?service=ticketing-services"), []);

  if (webUrl && ["/terms-of-service", "/refund-policy", "/privacy-policy"].includes(new URL(webUrl).pathname)) return <NativePolicyScreen policy={new URL(webUrl).pathname === "/privacy-policy" ? "privacy" : new URL(webUrl).pathname === "/refund-policy" ? "refund" : "terms"} locale={locale} onBack={() => setWebUrl(null)} />;
  if (webUrl) return <View style={s.root}>
    <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel={c.close} style={s.smallButton} onPress={() => setWebUrl(null)}><Text style={s.link}>‹ {c.back}</Text></Pressable><BrandWordmark /></View>
    <PublicWebsiteScreen key={webUrl} initialUrl={webUrl} onExit={() => setWebUrl(null)} session={null} onSignIn={() => undefined} onSignOut={() => undefined} embed={{ theme: appearance.dark ? "dark" : "light", token: webToken }} />
  </View>;

  if (screen === "organizer") return <NativeOrganizerScreen locale={locale} initialEventId={scannerEventId} onBack={() => { setScannerEventId(null); setScreen("account"); }} onStaff={(eventId) => { setScannerEventId(eventId); setScreen("staff"); }} />;
  if (screen === "staff") return <NativeStaffScreen key={scannerEventId ?? "staff"} locale={locale} organizerEventId={scannerEventId} onExit={() => setScreen(scannerEventId ? "organizer" : null)} />;
  if (screen === "conference") return <NativeConferenceScreen locale={locale} onExit={() => setScreen(null)} onSignIn={() => setScreen("account")} />;
  if (screen === "account" || screen === "wallet") return <View style={s.root}>
    <View style={s.header}><Pressable accessibilityRole="button" style={s.smallButton} onPress={() => setScreen(null)}><Text style={s.link}>‹ {c.back}</Text></Pressable><BrandWordmark /></View>
    <NativeAccountScreen key={`${screen}-${customer.session?.userId || "guest"}`} locale={locale} wallet={screen === "wallet"} initialSignup={!!drawEvent} initialEventId={screen === "wallet" ? walletEventId : null} onStaff={() => setScreen("staff")} onOpenPage={openPage} onLocale={() => { const next = locale === "ar" ? "en" : "ar"; setLocale(next); void AsyncStorage.setItem(LOCALE_KEY, next).catch(() => setStorageError(true)); reportPushLocale(next); }} />
    <MarketplaceDock s={s} rtl={rtl} active="tickets" onNavigate={navigateDock} />
  </View>;

  const switchLanguage = () => {
    const next = locale === "en" ? "ar" : "en";
    setLocale(next);
    void AsyncStorage.setItem(LOCALE_KEY, next).catch(() => setStorageError(true)); reportPushLocale(next);
  };

  const listItem = (line: ListItem) => {
    if ("heading" in line) return <View style={{ marginBottom: 5 }}><WhatsOnHeading locale={locale} /></View>;
    if ("guide" in line) return <View style={{ paddingHorizontal: 16 }}><EventRow locale={locale} title={(rtl && line.guide.titleAr) || line.guide.title} date={whatsOnDates(line.guide, locale)} place={(rtl && line.guide.venueAr) || line.guide.venue} imageUrl={line.guide.imageUrl} onPress={() => setGuideEvent(line.guide)} /></View>;
    const item = line.event;
    return <View style={s.card}>
    <Pressable accessibilityRole="button" accessibilityLabel={eventTitle(item, locale)} onPress={() => setSelected(item)}>
      <View style={s.cover}>
        {item.coverImageUrl ? <Picture uri={item.coverImageUrl} width={windowWidth} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : <View style={[s.cover, s.placeholder]}><BrandWordmark /></View>}
        <LinearGradient colors={["transparent", "rgba(0,0,0,0.18)", "rgba(0,0,0,0.86)"]} style={{ position: "absolute", top: 0, bottom: 0, left: 0, right: 0 }} />
        <View style={{ position: "absolute", left: 16, top: 16, borderRadius: 999, backgroundColor: "white", paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ fontSize: 12, fontWeight: "900", color: "#0F172A" }}>{eventPrice(item, locale)}</Text></View>
        <View style={{ position: "absolute", left: 16, right: 16, bottom: 16, gap: 6 }}><Text style={{ color: "#A5F3FC", fontSize: 11, fontWeight: "900" }}>{date(item)}</Text><Text numberOfLines={2} style={{ color: "white", fontSize: 24, lineHeight: 27, fontWeight: "900", textAlign: rtl ? "right" : "left" }}>{eventTitle(item, locale)}</Text></View>
      </View>
      <View style={s.cardCopy}>
        <Text style={[s.section, textDirection]} numberOfLines={2}>{eventTitle(item, locale)}</Text>
        <Text style={[s.eyebrow, textDirection]}>{(rtl ? item.organizerNameAr : null) || item.organizerName || item.companyName}</Text>
        {item.shortDescription ? <Text style={[s.meta, textDirection]} numberOfLines={2}>{(rtl ? item.shortDescriptionAr : null) || item.shortDescription}</Text> : null}
        <View style={[s.row, rtl && s.reverse]}><Feather name="calendar" size={15} color="#2563EB" /><Text style={s.meta}>{date(item)}</Text></View>
        <Text style={[s.meta, textDirection]} numberOfLines={1}>{(rtl ? item.venueNameAr : null) || item.venueName || item.companyName}</Text>
        <View style={{ backgroundColor: "#2563EB", borderRadius: 999, paddingVertical: 11, marginTop: 12, alignItems: "center" }}><Text style={{ color: "white", fontSize: 14, fontWeight: "900" }}>{rtl ? "شراء التذاكر" : "Buy tickets"}</Text></View>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={saved.includes(item.id) ? c.unsave : c.save} accessibilityState={{ selected: saved.includes(item.id) }} style={s.heart} onPress={() => toggleSaved(item.id)}><Feather name="heart" size={20} color={saved.includes(item.id) ? "#DB2777" : "#475569"} /></Pressable>
    </View>;
  };

  return <View style={s.root} onLayout={(event) => { if (onHome) setRootHeight(event.nativeEvent.layout.height + (immersive ? 0 : insets.top)); }}>
    {immersive ? null : <View style={s.header}>
      {selected ? <Pressable accessibilityRole="button" style={s.smallButton} onPress={() => setSelected(null)}><Text style={s.link}>‹ {c.back}</Text></Pressable> : <BrandWordmark />}
      <View style={s.row}>
        <Pressable accessibilityRole="button" accessibilityLabel={locale === "ar" ? "تبديل الوضع الفاتح والداكن" : "Toggle light and dark mode"} style={s.circleButton} onPress={appearance.toggle}><Feather name={appearance.dark ? "sun" : "moon"} size={17} color={s.link.color} /></Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={c.account} style={customer.session ? s.circleButton : s.loginButton} onPress={() => openPage("/account")}>{customer.session ? <Text style={s.link}>{customer.session.name?.slice(0, 1).toUpperCase() || "M"}</Text> : <><Feather name="user" size={16} color="white" /><Text style={{ color: "white", fontSize: 12, fontWeight: "900" }}>{rtl ? "دخول" : "Login"}</Text></>}</Pressable>
        <Pressable accessibilityRole="button" style={s.smallButton} onPress={switchLanguage}><Text style={[s.link, { fontSize: 12 }]}>{c.language}</Text></Pressable>
      </View>
    </View>}
    {selected ? <NativeEventScreen key={selected.id} event={selected} locale={locale} saved={saved.includes(selected.id)} onSave={() => toggleSaved(selected.id)} onSignIn={() => setScreen("account")} onTickets={(eventId) => { if (eventId) { setWalletEventId(eventId); setSelected(null); } else setWalletEventId(null); setScreen("wallet"); }} onOpenPage={openPage} relatedEvents={events.filter((event) => event.id !== selected.id && event.companyName === selected.companyName).slice(0, 3)} onSelectRelated={setSelected} quantities={cartDrafts[selected.id] || {}} onQuantitiesChange={(next) => setCartDrafts((previous) => ({ ...previous, [selected.id]: next }))} /> : <Animated.FlatList
      key={tab}
      data={rows}
      keyExtractor={(item) => item.key}
      initialNumToRender={8}
      windowSize={9}
      contentContainerStyle={[s.content, immersive && { paddingTop: 0 }]}
      onScroll={immersive ? onHomeScroll : undefined}
      scrollEventThrottle={16}
      progressViewOffset={immersive ? insets.top + 60 : 0}
      refreshing={busy}
      onRefresh={() => void load(true)}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={<View style={{ marginBottom: 9, paddingHorizontal: tab === "saved" ? 16 : 0 }}>
        {tab === "home" ? <View style={{ gap: 14 }}>{immersive ? <FeaturedEvents items={featured} guide={whatsOn} locale={locale} height={heroHeight} top={insets.top + 60} saved={saved} onSave={toggleSaved} onEvent={setSelected} onGuide={setGuideEvent} /> : null}<CategoryCircles locale={locale} categories={categories} onPress={openSearch} /></View> : tab === "search" ? <SearchHeader events={events} guide={whatsOn} locale={locale} query={query} onQuery={setQuery} filters={filters} onFilters={setFilters} found={listed.length + guideResults.length} loading={busy} /> : <Text style={[s.title, textDirection]}>{rtl ? "المفضلة" : "Favourite"}</Text>}
        {error ? <View accessibilityRole="alert" style={s.notice}><Text style={[s.body, textDirection]}>{c.error}</Text><Pressable accessibilityRole="button" style={s.smallButton} onPress={() => void load()}><Text style={s.link}>{c.retry}</Text></Pressable></View> : null}
        {storageError ? <Text accessibilityRole="alert" style={s.meta}>{rtl ? "تعذر حفظ التفضيلات على الجهاز" : "Preferences could not be saved on this device."}</Text> : null}
      </View>}
      ListEmptyComponent={tab === "home" ? <View style={{ gap: 26 }}>{events.length ? <DiscoveryShelves events={events} locale={locale} saved={saved} onSave={toggleSaved} onOpen={setSelected} onViewAll={openSearch} /> : null}<WhatsOnSection onOpen={setGuideEvent} guide={whatsOn} locale={locale} refreshing={busy} showEmpty={!events.length} onViewAll={openSearch} onListEvent={listEvent} /></View> : busy ? <ActivityIndicator color="#235CF5" accessibilityLabel={rtl ? "جار التحميل" : "Loading events"} /> : listed.length + guideResults.length ? null : <View style={{ paddingHorizontal: 16, gap: 14, alignItems: rtl ? "flex-end" : "flex-start" }}><Text style={[s.body, textDirection]}>{tab === "saved" ? c.emptySaved : c.empty}</Text>{tab === "search" && (query || filterCount(filters)) ? <Pressable accessibilityRole="button" onPress={() => openSearch("")} style={s.smallButton}><Text style={s.link}>{rtl ? "عرض جميع الفعاليات" : "Show all events"}</Text></Pressable> : null}</View>}
      ListFooterComponent={week ? listed.length + guideResults.length ? <EventTimeline days={week} events={listed} items={guideResults} locale={locale} onEvent={setSelected} onGuide={setGuideEvent} /> : null : null}
      renderItem={({ item: line }) => "cells" in line
        ? <View style={{ flexDirection: rtl ? "row-reverse" : "row", paddingHorizontal: 8 }}>
          {"heading" in line.cells[0] ? <View style={{ flex: 1, marginHorizontal: -8 }}>{listItem(line.cells[0])}</View> : Array.from({ length: columns }, (_, index) => <View key={line.cells[index]?.key ?? index} style={{ flex: 1, marginHorizontal: -8 }}>{line.cells[index] ? listItem(line.cells[index]) : null}</View>)}
        </View>
        : listItem(line)}
    />}
    {immersive ? <HomeTopBar scrollY={scrollY} fade={fade} topInset={insets.top} locale={locale} dark={appearance.dark} userInitial={customer.session ? customer.session.name?.slice(0, 1).toUpperCase() || "M" : null}
      colors={{ background: s.root.backgroundColor, border: s.header.borderColor, icon: s.link.color }} onAppearance={appearance.toggle} onLanguage={switchLanguage} onAccount={() => openPage("/account")} /> : null}
    <WhatsOnDetails guide={whatsOn} item={guideEvent} locale={locale} drawOpen={!!drawEvent && drawEvent.id === guideEvent?.id} onSignIn={(item) => { setGuideEvent(null); setDrawEvent(item); setScreen("account"); }} onClose={() => { setGuideEvent(null); setDrawEvent(null); }} />
    <MarketplaceDock s={s} rtl={rtl} active={selected ? null : tab} onNavigate={navigateDock} />
  </View>;
});

function MarketplaceDock({ s, rtl, active, onNavigate }: { s: typeof baseStyles; rtl: boolean; active: "home" | "search" | "saved" | "private" | "tickets" | null; onNavigate: (target: "home" | "search" | "saved" | "private" | "tickets") => void }) {
  const { width } = useScreen();
  return <View accessibilityRole="tablist" style={[s.tabs, rtl && s.reverse, width > 712 && { paddingHorizontal: (width - 700) / 2 }]}>
    {(["home", "search", "saved", "private", "tickets"] as const).map((key) => {
      const selected = active === key;
      const label = { home: rtl ? "الرئيسية" : "Home", search: rtl ? "بحث" : "Search", saved: rtl ? "المفضلة" : "Favourite", private: rtl ? "فعالية خاصة" : "Private Event", tickets: rtl ? "تذاكري" : "My Tickets" }[key];
      return <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => onNavigate(key)} style={[s.tab, key === "private" && { flex: 1.4 }, key === "tickets" && { flex: 1.2 }, selected && s.activeTab]}>
        {key === "tickets" ? <Ionicons name="ticket-outline" size={20} color={selected ? s.active.color : s.tabIcon.color} /> : <Feather name={key === "home" ? "home" : key === "search" ? "search" : key === "private" ? "calendar" : "heart"} size={20} color={selected ? s.active.color : s.tabIcon.color} />}
        <Text style={[s.tabText, selected && s.active]}>{label}</Text>
      </Pressable>;
    })}
  </View>;
}

const baseStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#FFFFFF" },
  header: { minHeight: 56, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: 12, backgroundColor: "white", borderBottomWidth: 1, borderColor: "#E2E8F0" },
  row: { flexDirection: "row", alignItems: "center", gap: 6 }, reverse: { flexDirection: "row-reverse" },
  circleButton: { width: 36, height: 36, borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0", alignItems: "center", justifyContent: "center" },
  loginButton: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 12, height: 36, backgroundColor: "#0891B2", borderRadius: 999 },
  smallButton: { minHeight: 36, paddingHorizontal: 12, justifyContent: "center", borderRadius: 999, borderWidth: 1, borderColor: "#E2E8F0" }, link: { color: "#334155", fontWeight: "700", fontSize: 13 },
  content: { paddingVertical: 8, paddingBottom: 100, gap: 9, width: "100%" },
  title: { fontSize: 29, fontWeight: "900", color: "#0F172A", lineHeight: 37 },
  meta: { color: "#53647A", fontSize: 14, lineHeight: 23, marginVertical: 6 },
  body: { color: "#334155", fontSize: 16, lineHeight: 27 },
  card: { marginHorizontal: 16, marginBottom: 9, backgroundColor: "white", borderRadius: 26, overflow: "hidden", borderWidth: 1, borderColor: "#E2E8F0" },
  cover: { width: "100%", aspectRatio: 16 / 11 }, placeholder: { alignItems: "center", justifyContent: "center", backgroundColor: "#E8EAFD" },
  cardCopy: { padding: 16 }, eyebrow: { color: "#007F99", fontWeight: "700", fontSize: 13 },
  section: { fontSize: 19, color: "#101B32", fontWeight: "700", lineHeight: 29 },
  heart: { position: "absolute", right: 12, top: 12, borderRadius: 24, backgroundColor: "white", width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  notice: { padding: 14, borderRadius: 16, backgroundColor: "#FFF1E5", marginVertical: 12 },
  tabs: { position: "absolute", bottom: 0, left: 0, right: 0, flexDirection: "row", backgroundColor: "#FFFFFF", borderTopWidth: 1, borderColor: "#E2E8F0", padding: 6, elevation: 8, shadowColor: "#0F172A", shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.18, shadowRadius: 18 }, tab: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48, gap: 3, paddingHorizontal: 2, borderRadius: 12 },
  activeTab: { backgroundColor: "#ECFEFF" }, tabIcon: { fontSize: 20, color: "#1E293B" }, tabText: { fontSize: 9, color: "#334155", fontWeight: "900", textAlign: "center" }, active: { color: "#2563EB" },
});
const darkStyles = StyleSheet.create({ ...baseStyles,
  root: { ...baseStyles.root, backgroundColor: "#000000" }, header: { ...baseStyles.header, backgroundColor: "#000000", borderColor: "#292929" },
  card: { ...baseStyles.card, backgroundColor: "#111111", borderColor: "#292929" },
  circleButton: { ...baseStyles.circleButton, borderColor: "#292929" }, smallButton: { ...baseStyles.smallButton, borderColor: "#292929" },
  title: { ...baseStyles.title, color: "#F1F5F9" }, section: { ...baseStyles.section, color: "#F1F5F9" }, body: { ...baseStyles.body, color: "#CBD5E1" }, meta: { ...baseStyles.meta, color: "#A4B4CB" },
  link: { ...baseStyles.link, color: "#E2E8F0" }, eyebrow: { ...baseStyles.eyebrow, color: "#67E8F9" },
  tabs: { ...baseStyles.tabs, backgroundColor: "#000000", borderColor: "#292929" }, activeTab: { backgroundColor: "#67E8F91A" },
  tabIcon: { ...baseStyles.tabIcon, color: "#E2E8F0" }, tabText: { ...baseStyles.tabText, color: "#E2E8F0" }, active: { color: "#67E8F9" },
  cardCopy: { ...baseStyles.cardCopy, backgroundColor: "#111111" },
  notice: { ...baseStyles.notice, backgroundColor: "#3C231C" }, placeholder: { ...baseStyles.placeholder, backgroundColor: "#182E4B" },
});
