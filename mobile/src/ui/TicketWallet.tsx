import React, { useState } from "react";
import { ActivityIndicator, Alert, FlatList, Image, KeyboardAvoidingView, Linking, Modal, Platform, Pressable, ScrollView, Share, TextInput, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./typography";
import { QrCode } from "./QrCode";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";
import { isTransferredOut, walletGroupEnded, walletTicketLabel, type WalletEventGroup } from "../features/walletGroups";
import type { IncomingTransfer, WalletEvent, WalletTicket } from "../api/nativeCustomer";
import { getApiBaseUrl } from "../config";

// Native version of the website's My Tickets (src/components/account/event-ticket-groups.tsx):
// an event slider, then each event's tickets as the classic iTicket ticket card in a ticket slider.

const TIME_ZONE = "Asia/Bahrain";

/** Ticket transfer calls; each one reloads My Tickets when it succeeds. */
export type TransferActions = {
  send: (ticketId: string, email: string) => Promise<void>;
  answer: (transferId: string, action: "accept" | "decline" | "cancel") => Promise<void>;
};
const GAP = 16;

function first<T>(value: T | T[] | null | undefined): T | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}
function formatDate(value: string | null | undefined, locale: AppLocale, options: Intl.DateTimeFormatOptions) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try { return new Intl.DateTimeFormat(locale === "ar" ? "ar-BH" : "en-GB", { timeZone: TIME_ZONE, ...options }).format(date); }
  catch { return ""; }
}
function eventInfo(event: WalletEvent | null, locale: AppLocale) {
  const page = event?.settings?.publicPage ?? {};
  const venue = [page.venueName, page.locationText].filter((value, index, list): value is string => typeof value === "string" && Boolean(value.trim()) && list.indexOf(value) === index).join(" · ");
  return {
    image: event?.cover_image_url || page.coverImage || page.heroImage || "",
    venue,
    day: formatDate(event?.starts_at, locale, { day: "numeric" }),
    month: formatDate(event?.starts_at, locale, { month: "short" }),
    shortDate: formatDate(event?.starts_at, locale, { weekday: "short", day: "numeric", month: "short" }),
    time: formatDate(event?.starts_at, locale, { hour: "numeric", minute: "2-digit" }),
  };
}
export function walletEventUrl(event: WalletEvent | null) {
  const company = first(event?.companies);
  return company?.slug && event?.slug ? `/e/${company.slug}/${event.slug}` : "/events";
}
function count(n: number, ar: boolean) {
  return ar ? `${n.toLocaleString("ar-BH")} ${n === 1 ? "تذكرة" : "تذاكر"}` : `${n} ${n === 1 ? "ticket" : "tickets"}`;
}
function usePalette() {
  const { dark } = useAppAppearance();
  return {
    dark,
    ink: dark ? "#FFFFFF" : "#020617",
    text: dark ? "#CBD5E1" : "#475569",
    muted: dark ? "#94A3B8" : "#64748B",
    surface: dark ? "#0F172A" : "#FFFFFF",
    border: dark ? "#1E293B" : "#E2E8F0",
    cyan: dark ? "#67E8F9" : "#0E7490",
    pill: dark ? "#1E293B" : "rgba(226,232,240,0.7)",
  };
}

/** Swipeable row that snaps card by card, with page dots and an optional "1 / 3" counter. */
function Slider<T>({ items, itemWidth, render, keyOf, label, showCounter, ar }: { items: T[]; itemWidth: number; render: (item: T) => React.ReactElement; keyOf: (item: T) => string; label: string; showCounter?: boolean; ar: boolean }) {
  const p = usePalette();
  const [active, setActive] = useState(0);
  const list = React.useRef<FlatList<T>>(null);
  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(Math.abs(event.nativeEvent.contentOffset.x) / (itemWidth + GAP));
    setActive(Math.min(items.length - 1, Math.max(0, index)));
  };
  return <View style={{ gap: 8 }}>
    {showCounter && items.length > 1 ? <Text style={{ textAlign: ar ? "left" : "right", color: p.muted, fontWeight: "700", fontSize: 13 }}>{`${active + 1} / ${items.length}`}</Text> : null}
    <FlatList
      ref={list}
      accessibilityLabel={label}
      horizontal
      inverted={ar}
      data={items}
      keyExtractor={keyOf}
      // Each ticket card draws a QR code, so draw only the cards near the screen
      // instead of the first ten at once (much faster to open on phones).
      initialNumToRender={2}
      maxToRenderPerBatch={2}
      windowSize={3}
      renderItem={({ item }) => <View style={{ width: itemWidth }}>{render(item)}</View>}
      ItemSeparatorComponent={() => <View style={{ width: GAP }} />}
      showsHorizontalScrollIndicator={false}
      snapToInterval={itemWidth + GAP}
      snapToAlignment="start"
      decelerationRate="fast"
      disableIntervalMomentum
      onScroll={onScroll}
      scrollEventThrottle={32}
      style={{ marginHorizontal: -16 }}
      contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 6 }}
    />
    {items.length > 1 ? <View style={{ flexDirection: "row", justifyContent: "center", gap: 8 }}>
      {items.map((item, index) => <Pressable key={keyOf(item)} accessibilityRole="button" accessibilityLabel={`${index + 1} / ${items.length}`} accessibilityState={{ selected: index === active }} hitSlop={8} onPress={() => { list.current?.scrollToIndex({ index, animated: true }); setActive(index); }} style={{ height: 8, width: index === active ? 24 : 8, borderRadius: 4, backgroundColor: index === active ? p.ink : p.dark ? "#334155" : "#CBD5E1" }} />)}
    </View> : null}
  </View>;
}

function EventImage({ image, title, past, style }: { image: string; title: string; past: boolean; style: object }) {
  return <View style={[{ overflow: "hidden", backgroundColor: "#0F172A" }, style]}>
    {image ? <Image accessible={false} source={{ uri: image }} resizeMode="cover" style={{ width: "100%", height: "100%" }} />
      : <LinearGradient colors={["#06B6D4", "#1D4ED8"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Text style={{ color: "white", fontSize: 44, fontWeight: "900" }}>{(title || "E").slice(0, 1).toUpperCase()}</Text></LinearGradient>}
    {past ? <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: "rgba(15,23,42,0.45)" }} /> : null}
  </View>;
}

function SectionHeading({ title, total }: { title: string; total: number }) {
  const p = usePalette();
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
    <Text accessibilityRole="header" style={{ fontSize: 21, fontWeight: "900", color: p.ink }}>{title}</Text>
    <View style={{ borderRadius: 999, backgroundColor: p.pill, paddingHorizontal: 10, paddingVertical: 2 }}><Text style={{ fontSize: 12, fontWeight: "900", color: p.text }}>{total}</Text></View>
  </View>;
}

/** Big image card for the event slider. Tapping it opens that event's tickets. */
export function EventSlideCard({ group, locale, onOpen }: { group: WalletEventGroup; locale: AppLocale; onOpen: () => void }) {
  const p = usePalette();
  const ar = locale === "ar";
  const past = walletGroupEnded(group);
  const title = group.event?.title || (ar ? "الفعالية" : "Event");
  const info = eventInfo(group.event, locale);
  const align = ar ? "right" as const : "left" as const;
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${count(group.tickets.length, ar)}`} accessibilityHint={ar ? "عرض التذاكر" : "View tickets"} onPress={onOpen} style={({ pressed }) => ({ opacity: pressed ? 0.88 : 1 })}>
    <View style={{ borderRadius: 24, overflow: "hidden", elevation: 4, shadowColor: "#94A3B8", shadowOpacity: 0.35, shadowRadius: 10, shadowOffset: { width: 0, height: 4 }, backgroundColor: "#0F172A" }}>
      <EventImage image={info.image} title={title} past={past} style={{ width: "100%", aspectRatio: 1 }} />
      <LinearGradient colors={past ? ["#334155", "#334155"] : ["#06B6D4", "#2563EB"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ position: "absolute", top: 12, [ar ? "right" : "left"]: 12, flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6 }}>
        <MaterialCommunityIcons name={group.transferred ? "send" : "ticket-confirmation-outline"} size={16} color="white" />
        <Text style={{ color: "white", fontWeight: "900", fontStyle: "italic", fontSize: 14 }}>{group.transferred ? (ar ? "تم التحويل" : "Transferred") : count(group.tickets.length, ar)}</Text>
      </LinearGradient>
      {info.day ? <View style={{ position: "absolute", top: 12, [ar ? "left" : "right"]: 12, width: 56, height: 56, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.95)", alignItems: "center", justifyContent: "center" }}>
        <Text style={{ fontSize: 20, fontWeight: "900", lineHeight: 22, color: "#020617" }}>{info.day}</Text>
        <Text style={{ fontSize: 11, fontWeight: "900", color: "#0E7490", textTransform: "uppercase" }}>{info.month}</Text>
      </View> : null}
    </View>
    <Text numberOfLines={2} style={{ marginTop: 12, fontSize: 20, lineHeight: 27, fontWeight: "900", color: p.ink, textAlign: align }}>{title}</Text>
    <Text style={{ marginTop: 2, fontSize: 14, color: p.text, textAlign: align }}>{info.shortDate}{info.time ? ` · ${info.time}` : ""}</Text>
    <Text numberOfLines={1} style={{ fontSize: 14, color: p.muted, textAlign: align }}>{info.venue || (ar ? "البحرين" : "Bahrain")}</Text>
    <View style={{ marginTop: 8, flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 4 }}>
      <Text style={{ fontSize: 14, fontWeight: "900", color: past ? "#64748B" : p.cyan }}>{ar ? "عرض التذاكر" : "View tickets"}</Text>
      <Feather name={ar ? "chevron-left" : "chevron-right"} size={16} color={past ? "#64748B" : p.cyan} />
    </View>
  </Pressable>;
}

/** Tickets other people sent to this account, each with Accept and Decline. */
function IncomingTransfers({ items, transfers, locale }: { items: IncomingTransfer[]; transfers?: TransferActions; locale: AppLocale }) {
  const p = usePalette();
  const ar = locale === "ar";
  const [busy, setBusy] = useState<string | null>(null);
  if (!items.length || !transfers) return null;
  const align = ar ? "right" as const : "left" as const;
  const row = ar ? "row-reverse" as const : "row" as const;
  const answer = async (id: string, action: "accept" | "decline") => {
    if (busy) return;
    setBusy(`${id}:${action}`);
    try { await transfers.answer(id, action); }
    catch (cause) { Alert.alert(ar ? "تعذر إكمال الطلب" : "Could not finish", cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(null); }
  };
  return <View style={{ gap: 12 }}>
    <View style={{ flexDirection: row, alignItems: "center", gap: 8 }}>
      <MaterialCommunityIcons name="gift-outline" size={22} color={p.cyan} />
      <Text accessibilityRole="header" style={{ fontSize: 21, fontWeight: "900", color: p.ink }}>{ar ? "تذاكر مرسلة إليك" : "Tickets sent to you"}</Text>
    </View>
    {items.map((item) => {
      const seat = item.seat ? [item.seat.section && `${ar ? "القسم" : "Section"} ${item.seat.section}`, item.seat.row && `${ar ? "الصف" : "Row"} ${item.seat.row}`, item.seat.seat && `${ar ? "المقعد" : "Seat"} ${item.seat.seat}`].filter(Boolean).join(" · ") : "";
      return <View key={item.id} style={{ borderRadius: 24, borderWidth: 2, borderColor: "#06B6D4", backgroundColor: p.surface, overflow: "hidden" }}>
        <View style={{ flexDirection: row, gap: 14, padding: 14 }}>
          <EventImage image={item.event.cover_image_url ?? ""} title={item.event.title} past={false} style={{ width: 72, height: 72, borderRadius: 16 }} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontSize: 14, color: p.text, textAlign: align }}><Text style={{ fontWeight: "900", color: p.ink }}>{item.from_name || item.from_email}</Text>{ar ? " أرسل لك تذكرة" : " sent you a ticket"}</Text>
            <Text numberOfLines={2} style={{ marginTop: 4, fontSize: 17, lineHeight: 23, fontWeight: "900", color: p.ink, textAlign: align }}>{item.event.title}</Text>
            <Text style={{ marginTop: 2, fontSize: 13, color: p.text, textAlign: align }}>{formatDate(item.event.starts_at, locale, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</Text>
            <Text style={{ marginTop: 2, fontSize: 13, fontWeight: "800", color: "#2563EB", textAlign: align }}>{[item.ticket_label, seat].filter(Boolean).join(" · ")}</Text>
          </View>
        </View>
        <View style={{ flexDirection: row, gap: 10, borderTopWidth: 1, borderTopColor: p.border, padding: 12 }}>
          <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={() => void answer(item.id, "decline")} style={{ flex: 1, minHeight: 46, borderRadius: 999, borderWidth: 1, borderColor: p.border, alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}>
            {busy === `${item.id}:decline` ? <ActivityIndicator color={p.text} /> : <Text style={{ fontWeight: "900", color: p.ink, fontSize: 15 }}>{ar ? "رفض" : "Decline"}</Text>}
          </Pressable>
          <Pressable accessibilityRole="button" disabled={Boolean(busy)} onPress={() => void answer(item.id, "accept")} style={{ flex: 1.4, minHeight: 46, borderRadius: 999, backgroundColor: "#0891B2", alignItems: "center", justifyContent: "center", opacity: busy ? 0.6 : 1 }}>
            {busy === `${item.id}:accept` ? <ActivityIndicator color="white" /> : <Text style={{ fontWeight: "900", color: "white", fontSize: 15 }}>{ar ? "قبول التذكرة" : "Accept ticket"}</Text>}
          </Pressable>
        </View>
      </View>;
    })}
  </View>;
}

/** My Tickets home: upcoming and past events as swipeable sliders. */
export function EventSliders({ upcoming, past, incoming = [], transfers, locale, onOpen, onBrowse }: { upcoming: WalletEventGroup[]; past: WalletEventGroup[]; incoming?: IncomingTransfer[]; transfers?: TransferActions; locale: AppLocale; onOpen: (key: string) => void; onBrowse: () => void }) {
  const p = usePalette();
  const ar = locale === "ar";
  const { width } = useWindowDimensions();
  const cardWidth = Math.min(320, Math.round((width - 32) * 0.82));
  const slider = (groups: WalletEventGroup[], label: string) => <Slider ar={ar} label={label} items={groups} itemWidth={cardWidth} keyOf={(group) => group.key} render={(group) => <EventSlideCard group={group} locale={locale} onOpen={() => onOpen(group.key)} />} />;
  return <View style={{ gap: 28 }}>
    <IncomingTransfers items={incoming} transfers={transfers} locale={locale} />
    <View style={{ gap: 14 }}>
      <SectionHeading title={ar ? "الفعاليات القادمة" : "Upcoming events"} total={upcoming.length} />
      {upcoming.length ? slider(upcoming, ar ? "الفعاليات القادمة" : "Upcoming events") : <View style={{ borderRadius: 24, borderWidth: 1, borderStyle: "dashed", borderColor: p.dark ? "#334155" : "#CBD5E1", backgroundColor: p.surface, padding: 28, alignItems: "center", gap: 10 }}>
        <MaterialCommunityIcons name="ticket-outline" size={32} color="#94A3B8" />
        <Text style={{ fontWeight: "900", color: p.ink, fontSize: 15 }}>{ar ? "لا توجد تذاكر قادمة" : "No upcoming tickets"}</Text>
        <Pressable accessibilityRole="button" onPress={onBrowse} style={{ borderRadius: 999, backgroundColor: p.ink, paddingHorizontal: 20, paddingVertical: 10 }}><Text style={{ color: p.dark ? "#020617" : "white", fontWeight: "900", fontSize: 14 }}>{ar ? "تصفح الفعاليات" : "Browse events"}</Text></Pressable>
      </View>}
    </View>
    {past.length ? <View style={{ gap: 14 }}>
      <SectionHeading title={ar ? "الفعاليات السابقة" : "Past events"} total={past.length} />
      {slider(past, ar ? "الفعاليات السابقة" : "Past events")}
    </View> : null}
  </View>;
}

type TicketState = "valid" | "used" | "expired" | "voided" | "transferred";
function ticketState(ticket: WalletTicket, expiresAt: string | null): TicketState {
  if (isTransferredOut(ticket)) return "transferred";
  if (ticket.status === "voided") return "voided";
  if (ticket.checked_in || ticket.status === "used" || ticket.status === "checked_in") return "used";
  const expiry = expiresAt ? Date.parse(expiresAt) : NaN;
  if (ticket.status === "expired" || (Number.isFinite(expiry) && expiry <= Date.now())) return "expired";
  return "valid";
}
function money(amount: number, currency: string, ar: boolean) {
  if (amount <= 0) return ar ? "مجاني" : "Free";
  try { return new Intl.NumberFormat(ar ? "ar-BH" : "en-BH", { style: "currency", currency: currency || "BHD" }).format(amount / 100); }
  catch { return `${currency} ${(amount / 100).toFixed(3)}`; }
}

/** Downloads the ticket PDF (same file as the website's "Download PDF") and opens the share sheet,
 *  where the person can Save to Files, print or send it. Falls back to opening the PDF in the browser. */
async function downloadTicketPdf(ticket: WalletTicket, ar: boolean) {
  const url = `${getApiBaseUrl()}/api/tickets/${encodeURIComponent(ticket.id)}/pdf`;
  if (Platform.OS !== "ios") { await Linking.openURL(url); return; }
  try {
    // Loaded only on iPhone, so Android never needs this native module.
    const { File, Paths } = require("expo-file-system") as typeof import("expo-file-system");
    const file = await File.downloadFileAsync(url, new File(Paths.cache, `iTicket-${ticket.barcode || ticket.id}.pdf`), { idempotent: true });
    await Share.share({ url: file.uri });
  } catch {
    try { await Linking.openURL(url); }
    catch { Alert.alert(ar ? "تعذر تنزيل التذكرة" : "Could not download the ticket", ar ? "تحقق من الاتصال وحاول مرة أخرى" : "Check your connection and try again."); }
  }
}

/** The original iTicket ticket card: dark header with the event, white body with details and QR. */
/** Ask for the other person's email and send them the ticket. */
function TransferSheet({ visible, title, subtitle, locale, onClose, onSend }: { visible: boolean; title: string; subtitle: string; locale: AppLocale; onClose: () => void; onSend: (email: string) => Promise<void> }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const align = ar ? "right" as const : "left" as const;
  const close = () => { if (busy) return; setEmail(""); setError(""); onClose(); };
  const submit = async () => {
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError(tr("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا")); return; }
    setBusy(true); setError("");
    try { await onSend(email.trim()); setEmail(""); onClose(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  };
  const bullet = (text: string) => <Text style={{ fontSize: 13, lineHeight: 19, color: "#475569", textAlign: align }}>• {text}</Text>;
  return <Modal visible={visible} transparent animationType="slide" onRequestClose={close}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <Pressable accessibilityLabel={tr("Close", "إغلاق")} onPress={close} style={{ flex: 1, backgroundColor: "rgba(2,6,23,0.7)", justifyContent: "flex-end" }}>
        <Pressable onPress={() => undefined} style={{ backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 36, gap: 12 }}>
          <Text style={{ fontSize: 21, fontWeight: "900", color: "#020617", textAlign: align }}>{tr("Transfer ticket", "تحويل التذكرة")}</Text>
          <Text style={{ fontSize: 14, color: "#475569", textAlign: align }}>{[title, subtitle].filter(Boolean).join(" · ")}</Text>
          <Text style={{ marginTop: 4, fontSize: 14, fontWeight: "800", color: "#334155", textAlign: align }}>{tr("Their email address", "بريده الإلكتروني")}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoFocus
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            returnKeyType="send"
            onSubmitEditing={() => void submit()}
            placeholder="name@example.com"
            placeholderTextColor="#94A3B8"
            style={{ minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: "#CBD5E1", paddingHorizontal: 16, fontSize: 16, color: "#020617", textAlign: "left" }}
          />
          {bullet(tr("They'll get an email and see the ticket in My Tickets. If they don't have an account, it will be waiting when they sign up with this email.", "سيصله بريد إلكتروني وسيرى التذكرة في تذاكري. إذا لم يكن لديه حساب، ستكون التذكرة بانتظاره عند التسجيل بهذا البريد."))}
          {bullet(tr("When they accept, they get a new QR code and your QR code stops working.", "عند القبول يحصل على رمز QR جديد ويتوقف رمزك عن العمل."))}
          {bullet(tr("You can cancel until they accept. The request expires after 3 days.", "يمكنك الإلغاء قبل أن يقبل. ينتهي الطلب بعد 3 أيام."))}
          {error ? <Text accessibilityRole="alert" style={{ borderRadius: 14, backgroundColor: "#FEF2F2", padding: 12, color: "#B91C1C", fontWeight: "700", textAlign: align }}>{error}</Text> : null}
          <Pressable accessibilityRole="button" disabled={busy} onPress={() => void submit()} style={{ marginTop: 4, minHeight: 52, borderRadius: 999, backgroundColor: "#020617", flexDirection: ar ? "row-reverse" : "row", alignItems: "center", justifyContent: "center", gap: 8, opacity: busy ? 0.6 : 1 }}>
            {busy ? <ActivityIndicator color="white" /> : <Feather name="send" size={17} color="white" />}
            <Text style={{ color: "white", fontWeight: "900", fontSize: 16 }}>{tr("Send ticket", "إرسال التذكرة")}</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  </Modal>;
}

export function ClassicTicketCard({ ticket, event, expiresAt, locale, transfers }: { ticket: WalletTicket; event: WalletEvent | null; expiresAt: string | null; locale: AppLocale; transfers?: TransferActions }) {
  const p = usePalette();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [enlarged, setEnlarged] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const download = async () => { if (downloading) return; setDownloading(true); try { await downloadTicketPdf(ticket, ar); } finally { setDownloading(false); } };
  const [transferOpen, setTransferOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const page = event?.settings?.publicPage ?? {};
  const metadata = ticket.metadata ?? {};
  const type = first(ticket.ticket_types);
  const image = event?.cover_image_url || page.coverImage || page.heroImage || "";
  const venueName = page.venueName || page.locationText || tr("Venue TBA", "المكان يحدد لاحقًا");
  const location = page.locationText || tr("Bahrain", "البحرين");
  const label = walletTicketLabel(ticket);
  const state = ticketState(ticket, expiresAt);
  const scannable = state === "valid";
  const statusLabel = { valid: tr("Available", "متاحة"), used: tr("Checked in", "تم الدخول"), expired: tr("Expired", "منتهية"), voided: tr("Cancelled", "ملغاة"), transferred: tr("Transferred", "تم التحويل") }[state];
  const headline = { valid: tr("Available ticket", "تذكرة متاحة"), used: tr("Used ticket", "تذكرة مستخدمة"), expired: tr("Expired ticket", "تذكرة منتهية"), voided: tr("Cancelled", "ملغاة"), transferred: tr("Transferred ticket", "تذكرة محوّلة") }[state];
  const transferredTo = state === "transferred" ? metadata.transferredTo ?? {} : null;
  const pending = state === "valid" ? ticket.pending_transfer ?? null : null;
  const canTransfer = Boolean(transfers) && state === "valid" && !pending && event?.transfers_enabled !== false;
  const cancelTransfer = () => {
    if (!pending || !transfers || cancelling) return;
    Alert.alert(tr("Cancel transfer?", "إلغاء التحويل؟"), tr(`The ticket stays yours and ${pending.to_email} can no longer accept it.`, `تبقى التذكرة لك ولن يتمكن ${pending.to_email} من قبولها.`), [
      { text: tr("Keep it", "إبقاء"), style: "cancel" },
      { text: tr("Cancel transfer", "إلغاء التحويل"), style: "destructive", onPress: () => {
        setCancelling(true);
        transfers.answer(pending.id, "cancel")
          .catch((cause) => Alert.alert(tr("Could not cancel", "تعذر الإلغاء"), cause instanceof Error ? cause.message : String(cause)))
          .finally(() => setCancelling(false));
      } },
    ]);
  };
  const paid = page.isPaidEvent !== false;
  const price = paid ? Number(metadata.seat?.price ?? metadata.price ?? type?.price ?? 0) : 0;
  const currency = metadata.currency ?? type?.currency ?? "BHD";
  const seat = metadata.seat ? [metadata.seat.section ? `${tr("Section", "القسم")} ${metadata.seat.section}` : "", metadata.seat.row ? `${tr("Row", "الصف")} ${metadata.seat.row}` : "", metadata.seat.seat ? `${tr("Seat", "المقعد")} ${metadata.seat.seat}` : ""].filter(Boolean).join(" · ") : "";
  const starts = formatDate(event?.starts_at, locale, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const validUntil = formatDate(expiresAt, locale, { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const qrValue = ticket.barcode ? JSON.stringify({ v: 1, ticket: ticket.barcode, ...(expiresAt ? { expiresAt } : {}) }) : "";
  const align = ar ? "right" as const : "left" as const;
  const row = ar ? "row-reverse" as const : "row" as const;
  const field = (name: string, value: string, wide = false, mono = false) => <View style={{ width: wide ? "100%" : "47%", gap: 2 }}>
    <Text style={{ fontSize: 13, color: p.muted, textAlign: align }}>{name}</Text>
    <Text numberOfLines={mono ? 1 : 2} style={{ fontSize: mono ? 12 : 14, fontWeight: "900", color: p.ink, textAlign: align, fontFamily: mono ? "monospace" : undefined }}>{value}</Text>
  </View>;
  return <View style={{ borderRadius: 24, borderWidth: 1, borderColor: p.border, backgroundColor: p.surface, overflow: "hidden" }}>
    <View style={{ backgroundColor: "#020617", paddingHorizontal: 18, paddingVertical: 16, flexDirection: row, gap: 14, alignItems: "flex-start" }}>
      {image ? <Image accessible={false} source={{ uri: image }} style={{ width: 64, height: 64, borderRadius: 14, borderWidth: 1, borderColor: "rgba(255,255,255,0.15)" }} />
        : <View style={{ width: 64, height: 64, borderRadius: 14, backgroundColor: "rgba(255,255,255,0.1)", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#A5F3FC", fontSize: 28, fontWeight: "900" }}>{(event?.title || "E").slice(0, 1).toUpperCase()}</Text></View>}
      <View style={{ flex: 1, minWidth: 0 }}>
        {!scannable ? <View style={{ alignSelf: align === "right" ? "flex-end" : "flex-start", marginBottom: 8, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.15)", paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ fontSize: 12, fontWeight: "900", color: "#FDE68A" }}>{statusLabel}</Text></View> : null}
        <Text style={{ fontSize: 11, fontWeight: "900", letterSpacing: 2.4, textTransform: "uppercase", color: scannable ? "#6EE7B7" : "#FCD34D", textAlign: align }}>{headline}</Text>
        <Text numberOfLines={3} textBreakStrategy="simple" style={{ marginTop: 6, fontSize: 19, lineHeight: 25, fontWeight: "900", color: "white", textAlign: align }}>{event?.title || tr("Event", "الفعالية")}</Text>
        <Text numberOfLines={2} style={{ marginTop: 4, fontSize: 14, lineHeight: 20, color: "#CBD5E1", textAlign: align }}>{venueName}</Text>
        <Text numberOfLines={2} style={{ fontSize: 12, lineHeight: 18, color: "#94A3B8", textAlign: align }}>{location}</Text>
      </View>
    </View>
    <View style={{ padding: 18, gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Text style={{ fontSize: 11, fontWeight: "900", letterSpacing: 2.4, textTransform: "uppercase", color: "#2563EB", textAlign: align }}>{label}</Text>
        {starts ? <View style={{ flexDirection: row, alignItems: "center", gap: 8 }}><Feather name="calendar" size={15} color={p.text} /><Text style={{ fontSize: 14, color: p.text }}>{starts}</Text></View> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={tr("Show QR code", "عرض رمز QR")} disabled={!scannable} onPress={() => setEnlarged(true)} style={{ alignSelf: "center", borderRadius: 16, borderWidth: 1, borderColor: p.border, backgroundColor: "white", padding: 6 }}>
        <View style={{ opacity: scannable ? 1 : 0.2 }}>{qrValue ? <QrCode value={qrValue} size={180} /> : <View style={{ width: 180, height: 180 }} />}</View>
        {!scannable ? <View style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, alignItems: "center", justifyContent: "center" }}><View style={{ borderRadius: 999, backgroundColor: "#0F172A", paddingHorizontal: 16, paddingVertical: 8 }}><Text style={{ fontWeight: "900", color: "#FFFFFF", fontSize: 15 }}>{statusLabel}</Text></View></View> : null}
      </Pressable>
      {scannable ? <Text style={{ textAlign: "center", fontSize: 12, color: p.muted }}>{tr("Tap the code to enlarge it", "اضغط على الرمز لتكبيره")}</Text> : null}
      <View style={{ flexDirection: row, flexWrap: "wrap", justifyContent: "space-between", rowGap: 12 }}>
        {field(tr("Ticket type", "نوع التذكرة"), label)}
        {field(tr("Status", "الحالة"), statusLabel)}
        {field(tr("Price", "السعر"), paid ? money(price, currency, ar) : tr("Free", "مجاني"))}
        {field(tr("Ticket number", "رقم التذكرة"), ticket.barcode, false, true)}
        {seat ? field(tr("Seat", "المقعد"), seat, true) : null}
        {validUntil && state !== "transferred" ? field(tr("Valid until", "صالحة حتى"), validUntil, true) : null}
        {transferredTo ? field(tr("Transferred to", "تم التحويل إلى"), [transferredTo.name, transferredTo.email ? `(${transferredTo.email})` : ""].filter(Boolean).join(" "), true) : null}
      </View>
      {pending ? <View style={{ borderRadius: 16, backgroundColor: p.dark ? "rgba(120,53,15,0.35)" : "#FFFBEB", borderWidth: 1, borderColor: p.dark ? "#78350F" : "#FDE68A", padding: 12, gap: 10 }}>
        <View style={{ flexDirection: row, alignItems: "center", gap: 8 }}>
          <Feather name="clock" size={16} color="#D97706" />
          <Text style={{ flex: 1, fontSize: 14, color: p.dark ? "#FDE68A" : "#78350F", textAlign: align }}>{tr("Waiting for ", "بانتظار ")}<Text style={{ fontWeight: "900" }}>{pending.to_email}</Text>{tr(" to accept", " للقبول")}</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={cancelTransfer} disabled={cancelling} style={{ minHeight: 40, borderRadius: 999, borderWidth: 1, borderColor: "#FCD34D", backgroundColor: p.dark ? "transparent" : "white", alignItems: "center", justifyContent: "center", opacity: cancelling ? 0.6 : 1 }}>
          {cancelling ? <ActivityIndicator color="#B45309" /> : <Text style={{ fontWeight: "900", color: p.dark ? "#FDE68A" : "#92400E", fontSize: 14 }}>{tr("Cancel transfer", "إلغاء التحويل")}</Text>}
        </Pressable>
      </View> : null}
      {canTransfer ? <Pressable accessibilityRole="button" onPress={() => setTransferOpen(true)} style={({ pressed }) => ({ minHeight: 48, borderRadius: 14, backgroundColor: pressed ? "#1E293B" : p.dark ? "#1E293B" : "#020617", flexDirection: row, alignItems: "center", justifyContent: "center", gap: 8 })}>
        <Feather name="send" size={17} color="white" />
        <Text style={{ fontSize: 15, fontWeight: "900", color: "white" }}>{tr("Transfer ticket", "تحويل التذكرة")}</Text>
      </Pressable> : null}
      {state !== "voided" && state !== "transferred" ? <Pressable accessibilityRole="button" accessibilityLabel={tr("Download ticket", "تنزيل التذكرة")} onPress={() => void download()} disabled={downloading} style={({ pressed }) => ({ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: p.border, backgroundColor: pressed ? p.pill : "transparent", flexDirection: row, alignItems: "center", justifyContent: "center", gap: 8, opacity: downloading ? 0.6 : 1 })}>
        {downloading ? <ActivityIndicator color={p.cyan} /> : <Feather name="download" size={18} color={p.cyan} />}
        <Text style={{ fontSize: 15, fontWeight: "900", color: p.cyan }}>{downloading ? tr("Preparing ticket…", "جارٍ تجهيز التذكرة…") : tr("Download ticket (PDF)", "تنزيل التذكرة (PDF)")}</Text>
      </Pressable> : null}
    </View>
    {transfers && canTransfer ? <TransferSheet visible={transferOpen} title={event?.title || tr("Event", "الفعالية")} subtitle={[label, seat].filter(Boolean).join(" · ")} locale={locale} onClose={() => setTransferOpen(false)} onSend={(email) => transfers.send(ticket.id, email)} /> : null}
    <Modal visible={enlarged} transparent animationType="fade" onRequestClose={() => setEnlarged(false)}>
      <Pressable accessibilityLabel={tr("Close", "إغلاق")} onPress={() => setEnlarged(false)} style={{ flex: 1, backgroundColor: "rgba(2,6,23,0.8)", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <View style={{ width: "100%", maxWidth: 380, borderRadius: 24, backgroundColor: "white", padding: 24, alignItems: "center" }}>
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Close", "إغلاق")} onPress={() => setEnlarged(false)} hitSlop={10} style={{ position: "absolute", top: 12, [ar ? "left" : "right"]: 12, padding: 6 }}><Feather name="x" size={20} color="#64748B" /></Pressable>
          <Text style={{ fontSize: 18, fontWeight: "900", color: "#020617", textAlign: "center", paddingHorizontal: 28 }}>{event?.title || tr("Event", "الفعالية")}</Text>
          <Text style={{ marginTop: 4, fontSize: 14, color: "#475569", textAlign: "center" }}>{[label, seat].filter(Boolean).join(" · ")}</Text>
          <View style={{ marginTop: 18, borderRadius: 16, borderWidth: 1, borderColor: "#E2E8F0", padding: 6 }}>{qrValue ? <QrCode value={qrValue} size={272} /> : null}</View>
          <Text selectable style={{ marginTop: 14, fontFamily: "monospace", fontSize: 13, fontWeight: "700", color: "#334155" }}>#{ticket.barcode}</Text>
        </View>
      </Pressable>
    </Modal>
  </View>;
}

/** Everything for one event: a short heading, then its tickets in a ticket slider. */
export function EventTicketsDetail({ group, locale, offline, transfers, onBack }: { group: WalletEventGroup; locale: AppLocale; offline: boolean; transfers?: TransferActions; onBack: () => void; onOpenPage: (path: string) => void }) {
  const p = usePalette();
  const ar = locale === "ar";
  const { width } = useWindowDimensions();
  const { event, tickets } = group;
  const expiresAt = event?.ends_at || event?.starts_at || null;
  const align = ar ? "right" as const : "left" as const;
  const card = (ticket: WalletTicket) => <ClassicTicketCard ticket={ticket} event={first(ticket.events) ?? event} expiresAt={expiresAt} locale={locale} transfers={offline ? undefined : transfers} />;
  return <ScrollView style={{ flex: 1, backgroundColor: p.dark ? "#000000" : "#F8FAFC" }} contentContainerStyle={{ padding: 16, paddingBottom: 96, gap: 16 }}>
    <Pressable accessibilityRole="button" onPress={onBack} hitSlop={8} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: ar ? "flex-end" : "flex-start" }}>
      <Feather name={ar ? "arrow-right" : "arrow-left"} size={18} color={p.cyan} />
      <Text style={{ color: p.cyan, fontWeight: "900", fontSize: 14 }}>{ar ? "كل الفعاليات" : "All events"}</Text>
    </Pressable>
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 11, fontWeight: "900", letterSpacing: 2.6, textTransform: "uppercase", color: "#0891B2", textAlign: align }}>{ar ? "تذاكري" : "My tickets"}</Text>
      <Text accessibilityRole="header" style={{ fontSize: 28, lineHeight: 34, fontWeight: "900", color: p.ink, textAlign: align }}>{event?.title || (ar ? "الفعالية" : "Event")}</Text>
      <Text style={{ fontSize: 14, fontWeight: "700", color: p.muted, textAlign: align }}>{count(tickets.length, ar)}</Text>
    </View>
    {offline ? <Text style={{ backgroundColor: "#FFF1E5", borderRadius: 14, padding: 14, color: "#8C2D13", lineHeight: 22 }}>{ar ? "نسخة محفوظة دون اتصال. يتحقق الماسح من صلاحية الدخول وقد تكون حالة التذكرة تغيرت" : "Offline copy. Entry is always verified by the event scanner; ticket status may have changed."}</Text> : null}
    {tickets.length > 1
      ? <Slider ar={ar} showCounter label={ar ? "التذاكر" : "Tickets"} items={tickets} itemWidth={Math.min(420, Math.round((width - 32) * 0.9))} keyOf={(ticket) => ticket.id} render={card} />
      : tickets.map((ticket) => <View key={ticket.id}>{card(ticket)}</View>)}
  </ScrollView>;
}
