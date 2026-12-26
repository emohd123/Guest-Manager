import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, Image, Linking, Modal, Platform, Pressable, ScrollView, Share, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import * as DocumentPicker from "expo-document-picker";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { page } from "../ui/page";
import { Text, TextInput } from "../ui/typography";
import { LinearGradient } from "expo-linear-gradient";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { useCustomer } from "../features/customerContext";
import { useAppAppearance } from "../features/appAppearance";
import { getApiBaseUrl } from "../config";
import { GuestListVideo } from "../ui/GuestListVideo";
import type { AppLocale } from "../features/nativeMarketplace";
import {
  createGuestList, deleteGuestList, editGuestList, finishVideoUpload, removeGuestListVideo, startVideoUpload, guestListDetail, guestListDownloadLink, hostGuestList, joinGuestList, myGuestLists,
  openGuestLists, removeGuest, removeMyName, setGuestListStatus,
  type Gender, type GuestListDetail, type GuestListState, type HostEntry, type HostGuestList, type PublicGuestList,
} from "../api/guestLists";

type Tr = (en: string, ar: string) => string;
type View_ = { kind: "detail"; code: string } | { kind: "mine" } | { kind: "create" } | { kind: "manage"; id: string } | { kind: "edit"; list: HostGuestList };

function when(value: string | null | undefined, locale: AppLocale) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString(locale === "ar" ? "ar-BH" : "en-BH", { timeZone: "Asia/Bahrain", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function StateBadge({ state, tr }: { state: GuestListState; tr: Tr }) {
  const colors = { open: ["#D1FAE5", "#065F46"], full: ["#FEF3C7", "#92400E"], closed: ["#E2E8F0", "#334155"] }[state];
  const label = { open: tr("Open now", "مفتوحة"), full: tr("Full", "مكتملة"), closed: tr("Closed", "مغلقة") }[state];
  return <View style={{ alignSelf: "flex-start", backgroundColor: colors[0], borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: colors[1], fontSize: 12, fontWeight: "900" }}>{label}</Text></View>;
}

function LadiesBadge({ tr }: { tr: Tr }) {
  return <View style={{ alignSelf: "flex-start", backgroundColor: "#FCE7F3", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Text style={{ color: "#9D174D", fontSize: 12, fontWeight: "900" }}>{tr("Ladies only", "للسيدات فقط")}</Text></View>;
}

function CodeBadge({ tr }: { tr: Tr }) {
  return <View style={{ alignSelf: "flex-start", flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: "rgba(15,23,42,0.82)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}><Feather name="key" size={11} color="#FFFFFF" /><Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "900" }}>{tr("Code required", "تحتاج رمز")}</Text></View>;
}

/** Access codes this person already entered, so they don't type them again while the app is open. */
const enteredCodes = new Map<string, string>();

function randomAccessCode() {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}
const cleanCode = (value: string) => value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20);

/** The whole picture, never cropped: its own shape, on a blurred copy of itself. */
function FullImage({ uri, height, radius = 24 }: { uri: string; height?: number; radius?: number }) {
  const [ratio, setRatio] = useState<number | null>(null);
  useEffect(() => { let live = true; Image.getSize(uri, (w, h) => { if (live && w > 0 && h > 0) setRatio(w / h); }, () => undefined); return () => { live = false; }; }, [uri]);
  const box = height ? { height } : { aspectRatio: Math.max(ratio ?? 16 / 9, 0.6) };
  return <View style={[{ width: "100%", borderRadius: radius, overflow: "hidden", backgroundColor: "#0B0D14" }, box]}>
    <Image source={{ uri }} blurRadius={24} style={{ position: "absolute", width: "100%", height: "100%", opacity: 0.6 }} resizeMode="cover" />
    <Image source={{ uri }} style={{ width: "100%", height: "100%" }} resizeMode="contain" />
  </View>;
}

/** "28 for ladies · 11 for men", "12 spots left", or "" when there is no limit. */
/** Overall spots left, or null when there is no overall limit. */
function overallLeft(list: PublicGuestList) {
  return list.spotsUnlimited ? null : list.spotsLeft;
}

function spotsText(full: PublicGuestList, tr: Tr) {
  const o = overallLeft(full), f = full.femaleLeft ?? null, m = full.maleLeft ?? null;
  if (full.audience === "female") {
    const v = f === null ? o : o === null ? f : Math.min(f, o);
    return v === null ? tr("Unlimited spots", "أماكن غير محدودة") : `${v} ${tr("spots left", "أماكن متبقية")}`;
  }
  if (o !== null && (f === null || m === null || o < f + m)) return `${o} ${tr("spots left", "أماكن متبقية")}`;
  if (f === null && m === null) return tr("Unlimited spots", "أماكن غير محدودة");
  const ladies = f === null ? tr("Unlimited for ladies", "غير محدود للسيدات") : `${f} ${tr("for ladies", "للسيدات")}`;
  const men = m === null ? tr("Unlimited for men", "غير محدود للرجال") : `${m} ${tr("for men", "للرجال")}`;
  return `${ladies} · ${men}`;
}

/** Place name plus Instagram and Google Maps buttons. */
function VenueLinks({ list, locale, tr }: { list: PublicGuestList; locale: AppLocale; tr: Tr }) {
  const s = useNativeStyles();
  if (!list.venue && !list.venueInstagram && !list.venueMapUrl) return null;
  const chip = (key: string, label: string, icon: React.ComponentProps<typeof Feather>["name"], url: string, colors: [string, string, string]) =>
    <Pressable key={key} accessibilityRole="link" onPress={() => void Linking.openURL(url)} style={{ flexDirection: "row", alignItems: "center", gap: 6, borderRadius: 999, borderWidth: 1, borderColor: colors[0], backgroundColor: colors[1], paddingHorizontal: 14, minHeight: 40 }}>
      <Feather name={icon} size={15} color={colors[2]} /><Text style={{ color: colors[2], fontWeight: "900" }}>{label}</Text>
    </Pressable>;
  return <View style={{ gap: 8 }}>
    {list.venue ? <View style={s.row}><Feather name="map-pin" size={15} color="#0891B2" /><Text style={[s.body, direction(locale)]}>{list.venue}</Text></View> : null}
    {list.venueInstagram || list.venueMapUrl ? <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {list.venueInstagram ? chip("ig", tr("Instagram", "إنستغرام"), "instagram", list.venueInstagram, ["#FBCFE8", "#FDF2F8", "#9D174D"]) : null}
      {list.venueMapUrl ? chip("map", tr("Open in Google Maps", "افتح في خرائط Google"), "navigation", list.venueMapUrl, ["#A7F3D0", "#ECFDF5", "#065F46"]) : null}
    </View> : null}
  </View>;
}

/** A number of guests, or Unlimited (sent as "unlimited"). */
function LimitField({ label, value, onChange, unlimited, onUnlimited, locale, tr, pink }: { label: string; value: string; onChange: (value: string) => void; unlimited: boolean; onUnlimited: (value: boolean) => void; locale: AppLocale; tr: Tr; pink?: boolean }) {
  const s = useNativeStyles();
  const on = pink ? ["#F472B6", "#FDF2F8", "#9D174D"] : ["#22D3EE", "#ECFEFF", "#164E63"];
  return <View style={{ flexDirection: "row", gap: 8, alignItems: "flex-end" }}>
    <View style={{ flex: 1 }}><NativeField label={label} locale={locale} value={unlimited ? "" : value} placeholder={unlimited ? tr("Unlimited", "بلا حد") : ""} editable={!unlimited} onChangeText={onChange} keyboardType="number-pad" /></View>
    <Pressable accessibilityRole="switch" accessibilityState={{ checked: unlimited }} onPress={() => onUnlimited(!unlimited)} style={{ minHeight: 48, borderRadius: 14, borderWidth: 1, borderColor: unlimited ? on[0] : "#E2E8F0", backgroundColor: unlimited ? on[1] : "transparent", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 }}>
      <Text style={{ fontSize: 18, fontWeight: "900", color: unlimited ? on[2] : s.body.color }}>∞</Text><Text style={{ fontWeight: "900", color: unlimited ? on[2] : s.body.color }}>{tr("Unlimited", "بلا حد")}</Text>
    </Pressable>
  </View>;
}

function Choice<T extends string>({ options, value, onChange }: { options: Array<{ value: T; label: string; hint?: string; pink?: boolean }>; value: T | ""; onChange: (value: T) => void }) {
  const s = useNativeStyles();
  return <View style={{ flexDirection: "row", gap: 8 }}>
    {options.map((option) => {
      const selected = value === option.value;
      const color = option.pink ? ["#F472B6", "#FDF2F8", "#9D174D"] : ["#22D3EE", "#ECFEFF", "#164E63"];
      return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: selected }} onPress={() => onChange(option.value)} style={{ flex: 1, minHeight: 44, borderRadius: 14, borderWidth: 1, borderColor: selected ? color[0] : "#E2E8F0", backgroundColor: selected ? color[1] : "transparent", padding: 10, justifyContent: "center" }}>
        <Text style={{ fontWeight: "900", textAlign: option.hint ? "left" : "center", color: selected ? color[2] : s.body.color }}>{option.label}</Text>
        {option.hint ? <Text style={[s.muted, { fontSize: 12, lineHeight: 17 }]}>{option.hint}</Text> : null}
      </Pressable>;
    })}
  </View>;
}

/** "By <name>" line for the optional promoter / host name. */
function ByLine({ name, locale, tr, color = "#0891B2", textColor, size = 13 }: { name: string; locale: AppLocale; tr: Tr; color?: string; textColor?: string; size?: number }) {
  const s = useNativeStyles();
  return <View style={[s.row, { gap: 6 }]}><Feather name="user" size={size} color={color} /><Text numberOfLines={1} style={[s.muted, { flexShrink: 1, fontSize: size }, textColor ? { color: textColor } : null, direction(locale)]}>{tr("By", "بواسطة")} <Text style={{ fontWeight: "900" }}>{name}</Text></Text></View>;
}

/** Section heading used on the Private events page: title, a thin accent line and an optional count. */
export function SectionTitle({ title, count, locale }: { title: string; count?: string; locale: AppLocale }) {
  const L = useLux();
  return <View style={{ gap: 8 }}>
    <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
      <Text style={[{ color: L.text, fontSize: 24, fontWeight: "900", letterSpacing: -0.4 }, direction(locale)]}>{title}</Text>
      {count ? <Text style={{ color: L.label, fontSize: 12, fontWeight: "900", letterSpacing: 0.6, paddingBottom: 4 }}>{count}</Text> : null}
    </View>
    <LinearGradient colors={[L.gold, "rgba(8,145,178,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 2, width: 64, borderRadius: 2 }} />
  </View>;
}

/** Small see-through label on the picture. */
function GlassChip({ icon, label, tone = "#FFFFFF", dot }: { icon?: React.ComponentProps<typeof Feather>["name"]; label: string; tone?: string; dot?: string }) {
  return <View style={{ flexDirection: "row", alignItems: "center", gap: 5, backgroundColor: "rgba(8,10,16,0.58)", borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 }}>
    {dot ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: dot }} /> : null}
    {icon ? <Feather name={icon} size={11} color={tone} /> : null}
    <Text style={{ color: tone, fontSize: 11, fontWeight: "800", letterSpacing: 0.4 }}>{label}</Text>
  </View>;
}

/** Guest list card: the full poster, then the name, date and the few details guests need. */
function ListCard({ list, locale, tr, onPress, footer }: { list: PublicGuestList; locale: AppLocale; tr: Tr; onPress: () => void; footer?: string }) {
  const L = useLux();
  const state = { open: { label: tr("Open", "مفتوحة"), dot: "#34D399" }, full: { label: tr("Full", "مكتملة"), dot: "#FBBF24" }, closed: { label: tr("Closed", "مغلقة"), dot: "#94A3B8" } }[list.state];
  const spots = list.state === "open" && !list.locked ? spotsText(list, tr) : "";
  return <Pressable accessibilityRole="button" onPress={onPress} style={({ pressed }) => ({ borderRadius: 28, backgroundColor: L.card, borderWidth: 1, borderColor: L.hairline, overflow: "hidden", transform: [{ scale: pressed ? 0.985 : 1 }], shadowColor: "#000", shadowOpacity: L.dark ? 0 : 0.08, shadowRadius: 18, shadowOffset: { width: 0, height: 8 }, elevation: L.dark ? 0 : 3 })}>
    <View style={{ height: 240, backgroundColor: "#0B0D14" }}>
      {list.imageUrl ? <FullImage uri={list.imageUrl} height={240} radius={0} /> : <LinearGradient colors={["#0E7490", "#0B1A1F", "#05070B"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Feather name="star" size={34} color="rgba(255,255,255,0.35)" /></LinearGradient>}
      <View style={{ position: "absolute", top: 14, left: 14, right: 14, flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
        <GlassChip label={state.label} dot={state.dot} />
        {list.audience === "female" ? <GlassChip label={tr("Ladies only", "للسيدات فقط")} tone="#FBCFE8" /> : null}
        {list.accessMode === "code" ? <GlassChip icon="lock" label={tr("Code", "برمز")} /> : null}
        {list.videoUrl ? <GlassChip icon="play" label={tr("Video", "فيديو")} /> : null}
      </View>
    </View>
    <View style={{ paddingHorizontal: 20, paddingTop: 18, paddingBottom: 20, gap: 10 }}>
      {list.startsAt ? <Text style={[{ color: L.label, fontSize: 11, fontWeight: "900", letterSpacing: 1.6 }, direction(locale)]}>{when(list.startsAt, locale).toUpperCase()}</Text> : null}
      <Text numberOfLines={2} style={[{ color: L.text, fontSize: 22, lineHeight: 28, fontWeight: "900", letterSpacing: -0.3 }, direction(locale)]}>{list.title}</Text>
      {list.venue || list.byName ? <View style={{ gap: 6 }}>
        {list.venue ? <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><Feather name="map-pin" size={13} color={L.label} /><Text numberOfLines={1} style={[{ flexShrink: 1, color: L.muted, fontSize: 14 }, direction(locale)]}>{list.venue}</Text></View> : null}
        {list.byName ? <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><Feather name="user" size={13} color={L.label} /><Text numberOfLines={1} style={[{ flexShrink: 1, color: L.muted, fontSize: 14 }, direction(locale)]}>{tr("By", "بواسطة")} <Text style={{ color: L.text, fontWeight: "800" }}>{list.byName}</Text></Text></View> : null}
      </View> : null}
      {list.benefit ? <View style={{ flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", maxWidth: "100%", backgroundColor: L.selBg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}><Feather name="gift" size={14} color={L.label} /><Text numberOfLines={1} style={[{ flexShrink: 1, color: L.text, fontSize: 13, fontWeight: "800" }, direction(locale)]}>{list.benefit}</Text></View> : null}
      <View style={{ height: 1, backgroundColor: L.hairline, marginTop: 4 }} />
      <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={[{ color: L.muted, fontSize: 12 }, direction(locale)]}>{tr("Closes", "تُغلق")} {when(list.closesAt, locale)}</Text>
          {footer ? <Text style={[{ color: L.label, fontSize: 13, fontWeight: "900" }, direction(locale)]}>{footer}</Text> : spots ? <Text style={[{ color: L.text, fontSize: 13, fontWeight: "800" }, direction(locale)]}>{spots}</Text> : null}
        </View>
        <LinearGradient colors={[L.gold, L.goldDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" }}><Feather name={locale === "ar" ? "arrow-left" : "arrow-right"} size={18} color="#FFFFFF" /></LinearGradient>
      </View>
    </View>
  </Pressable>;
}

/** The "Guest lists" part of the Private events tab: open lists, plus host buttons for people the admin allowed. */
export function GuestListsSection({ locale, onSignIn, onCount }: { locale: AppLocale; onSignIn?: () => void; onCount?: (count: number) => void }) {
  const s = useNativeStyles();
  const L = useLux();
  const customer = useCustomer();
  const tr: Tr = useCallback((en: string, ar: string) => locale === "ar" ? ar : en, [locale]);
  const [lists, setLists] = useState<PublicGuestList[]>([]);
  const [canHost, setCanHost] = useState(false);
  const [view, setView] = useState<View_ | null>(null);
  const refresh = useCallback(async () => {
    openGuestLists().then((result) => { setLists(result.guestLists); onCount?.(result.guestLists.length); }).catch(() => undefined);
    if (customer.session) customer.token().then(myGuestLists).then((result) => setCanHost(result.canHost || result.guestLists.length > 0)).catch(() => setCanHost(false));
    else setCanHost(false);
  }, [customer, onCount]);
  useEffect(() => { void refresh(); }, [refresh]);
  if (lists.length === 0 && !canHost && !view) return null;
  return <View style={{ gap: 16 }}>
    <SectionTitle title={tr("Guest lists", "قوائم الضيوف")} count={lists.length ? `${lists.length} ${tr("open", "مفتوحة")}` : ""} locale={locale} />
    {canHost ? <View style={{ flexDirection: "row", gap: 8 }}>
      <Pressable accessibilityRole="button" onPress={() => setView({ kind: "mine" })} style={{ flex: 1, height: 44, borderRadius: 999, borderWidth: 1, borderColor: L.goldSoft, backgroundColor: L.card, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}><Feather name="list" size={15} color={L.accent} /><Text style={{ color: L.accent, fontWeight: "900", fontSize: 14 }}>{tr("My lists", "قوائمي")}</Text></Pressable>
      <Pressable accessibilityRole="button" onPress={() => setView({ kind: "create" })} style={{ flex: 1, borderRadius: 999, overflow: "hidden" }}><LinearGradient colors={[L.gold, L.goldDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 44, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 }}><Feather name="plus" size={16} color="#FFFFFF" /><Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>{tr("New list", "قائمة جديدة")}</Text></LinearGradient></Pressable>
    </View> : null}
    {lists.map((list) => <ListCard key={list.code} list={list} locale={locale} tr={tr} onPress={() => setView({ kind: "detail", code: list.code })} />)}
    {lists.length === 0 ? <Text style={[{ color: L.muted, fontSize: 14 }, direction(locale)]}>{tr("No guest lists are open right now.", "لا توجد قوائم ضيوف مفتوحة حالياً.")}</Text> : null}
    <GuestListModal view={view} setView={setView} locale={locale} tr={tr} onSignIn={onSignIn} onChanged={() => void refresh()} />
  </View>;
}

function GuestListModal({ view, setView, locale, tr, onSignIn, onChanged }: { view: View_ | null; setView: (view: View_ | null) => void; locale: AppLocale; tr: Tr; onSignIn?: () => void; onChanged: () => void }) {
  const s = useNativeStyles();
  const insets = useSafeAreaInsets();
  const close = () => { setView(null); onChanged(); };
  const back = () => {
    if (!view) return;
    if (view.kind === "manage" || view.kind === "create") setView({ kind: "mine" });
    else if (view.kind === "edit") setView({ kind: "manage", id: view.list.id });
    else close();
  };
  return <Modal visible={Boolean(view)} animationType="slide" onRequestClose={back}>
    <View style={[s.root, { paddingTop: insets.top }]}>
      <View style={s.header}>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Back", "رجوع")} onPress={back} style={{ paddingVertical: 16, paddingRight: 8 }}><Feather name={locale === "ar" ? "arrow-right" : "arrow-left"} size={20} color={s.body.color} /></Pressable>
        <Text style={[s.heading, { fontSize: 15, flex: 1 }]} numberOfLines={1}>{view?.kind === "mine" ? tr("My guest lists", "قوائم ضيوفي") : view?.kind === "create" ? tr("Create guest list", "إنشاء قائمة ضيوف") : view?.kind === "edit" ? tr("Edit details", "تعديل التفاصيل") : tr("Guest list", "قائمة الضيوف")}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Close", "إغلاق")} onPress={close} style={{ paddingVertical: 16, paddingLeft: 8 }}><Feather name="x" size={20} color={s.body.color} /></Pressable>
      </View>
      {view?.kind === "detail" ? <DetailView code={view.code} locale={locale} tr={tr} onSignIn={() => { close(); onSignIn?.(); }} onManage={(id) => setView({ kind: "manage", id })} /> : null}
      {view?.kind === "mine" ? <MineView locale={locale} tr={tr} onOpen={(id) => setView({ kind: "manage", id })} onCreate={() => setView({ kind: "create" })} /> : null}
      {view?.kind === "create" ? <HostForm locale={locale} tr={tr} onSaved={(list) => { onChanged(); setView({ kind: "manage", id: list.id }); }} /> : null}
      {view?.kind === "edit" ? <HostForm locale={locale} tr={tr} initial={view.list} onSaved={(list) => setView({ kind: "manage", id: list.id })} /> : null}
      {view?.kind === "manage" ? <ManageView id={view.id} locale={locale} tr={tr} onEdit={(list) => setView({ kind: "edit", list })} onDeleted={() => { onChanged(); setView({ kind: "mine" }); }} /> : null}
    </View>
  </Modal>;
}

/** Guest list page colours: the app's own cyan accent on white (bright mode) or black (dark mode). */
const LUX_DARK = { dark: true, bg: "#000000", card: "#111111", text: "#F1F5F9", muted: "#A4B4CB", label: "#22D3EE", accent: "#67E8F9", gold: "#06B6D4", goldLight: "#67E8F9", goldDeep: "#0E7490", goldSoft: "rgba(34,211,238,0.4)", hairline: "#292929", iconBg: "rgba(34,211,238,0.1)", chipBg: "#161616", rowBg: "#0A0A0A", inputBg: "#161616", inputBorder: "#525252", placeholder: "#7E8EA7", benefitBg: ["#06303A", "#0B1A1F"] as readonly [string, string], selBg: "rgba(34,211,238,0.14)", live: "#34D399", pink: "#F9A8D4", pinkOn: "#FBCFE8", pinkBorder: "rgba(244,114,182,0.6)", okBg: "rgba(52,211,153,0.1)", okBorder: "rgba(52,211,153,0.4)", okIcon: "#34D399", okText: "#A7F3D0", errBg: "rgba(248,113,113,0.1)", errBorder: "rgba(248,113,113,0.4)", errText: "#FECACA" };
const LUX_LIGHT: typeof LUX_DARK = { dark: false, bg: "#F8FAFC", card: "#FFFFFF", text: "#0F172A", muted: "#64748B", label: "#0891B2", accent: "#0E7490", gold: "#0891B2", goldLight: "#22D3EE", goldDeep: "#0E7490", goldSoft: "rgba(8,145,178,0.35)", hairline: "#E2E8F0", iconBg: "#ECFEFF", chipBg: "#FFFFFF", rowBg: "#F8FAFC", inputBg: "#FFFFFF", inputBorder: "#E2E8F0", placeholder: "#7E8EA7", benefitBg: ["#ECFEFF", "#CFFAFE"], selBg: "rgba(8,145,178,0.1)", live: "#10B981", pink: "#DB2777", pinkOn: "#BE185D", pinkBorder: "rgba(219,39,119,0.5)", okBg: "rgba(16,185,129,0.1)", okBorder: "rgba(16,185,129,0.4)", okIcon: "#059669", okText: "#047857", errBg: "#FFF1E5", errBorder: "rgba(220,38,38,0.25)", errText: "#8C2D13" };
const useLux = () => (useAppAppearance().dark ? LUX_DARK : LUX_LIGHT);

function LuxButton({ title, onPress, busy, outline }: { title: string; onPress: () => void; busy?: boolean; outline?: boolean }) {
  const L = useLux();
  if (outline) return <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 52, borderRadius: 999, borderWidth: 1, borderColor: L.gold, backgroundColor: L.card, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }}><Text style={{ color: L.accent, fontWeight: "900", fontSize: 15, letterSpacing: 0.3 }}>{title}</Text></Pressable>;
  return <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} style={{ borderRadius: 999, overflow: "hidden", opacity: busy ? 0.7 : 1 }}>
    <LinearGradient colors={[L.gold, L.goldDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ minHeight: 54, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 }}>
      {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 16, letterSpacing: 0.3 }}>{title}</Text>}
    </LinearGradient>
  </Pressable>;
}

function LuxInput({ locale, ...props }: React.ComponentProps<typeof TextInput> & { locale: AppLocale }) {
  const L = useLux();
  return <TextInput placeholderTextColor={L.placeholder} style={[{ color: L.text, fontSize: 15, minHeight: 50, paddingHorizontal: 16, borderRadius: 14, borderWidth: 1, borderColor: L.inputBorder, backgroundColor: L.inputBg }, direction(locale)]} {...props} />;
}

function DetailView({ code, locale, tr, onSignIn, onManage }: { code: string; locale: AppLocale; tr: Tr; onSignIn: () => void; onManage: (id: string) => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const [data, setData] = useState<GuestListDetail | null>(null);
  const [rows, setRows] = useState<Array<{ name: string; phone: string; gender: Gender | "" }>>([{ name: "", phone: "", gender: "" }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [accessCode, setAccessCode] = useState(enteredCodes.get(code) ?? "");
  const [codeInput, setCodeInput] = useState("");
  const [codeError, setCodeError] = useState("");
  const [checking, setChecking] = useState(false);
  // Keeps the code box above the keyboard when it opens.
  const scrollRef = useRef<ScrollView>(null);
  const showCodeBox = () => { setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 250); };
  const load = useCallback(async () => {
    try {
      const token = customer.session ? await customer.token().catch(() => undefined) : undefined;
      setData(await guestListDetail(code, token, accessCode || undefined));
    } catch (cause) { setError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
  }, [code, customer, tr, accessCode]);
  useEffect(() => { void load(); }, [load]);
  async function unlock() {
    const value = cleanCode(codeInput);
    if (!value) { setCodeError(tr("Please enter the access code.", "يرجى إدخال رمز الدخول.")); return; }
    setChecking(true); setCodeError("");
    try {
      const token = customer.session ? await customer.token().catch(() => undefined) : undefined;
      const result = await guestListDetail(code, token, value);
      if (result.guestList.locked) { setCodeError(tr("That code isn't right. Please check it with the host.", "الرمز غير صحيح. يرجى التأكد منه مع المنظم.")); return; }
      enteredCodes.set(code, value); setAccessCode(value); setData(result);
    } catch (cause) { setCodeError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
    finally { setChecking(false); }
  }
  if (!data) return error ? <Text style={[s.error, { margin: 16 }]}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} />;
  const list = data.guestList;
  const canAdd = Math.min(list.maxPerPerson - data.myEntries.length, overallLeft(list) ?? Infinity);
  async function submit() {
    setBusy(true); setError(""); setMessage("");
    try {
      const people = rows.filter((row) => row.name.trim() || row.phone.trim()).map((row) => ({ name: row.name, phone: row.phone, gender: (list.audience === "female" ? "female" : row.gender) as Gender | "" }));
      if (people.some((row) => !row.gender)) { setError(tr("Please choose male or female for every person.", "يرجى اختيار ذكر أو أنثى لكل شخص.")); return; }
      await joinGuestList(code, await customer.token(), people as Array<{ name: string; phone: string; gender: Gender }>, accessCode || undefined);
      setRows([{ name: "", phone: "", gender: "" }]);
      setMessage(people.length === 1 ? tr("You're on the guest list!", "أنت الآن في قائمة الضيوف!") : `${people.length} ${tr("names added to the guest list!", "أسماء أُضيفت إلى قائمة الضيوف!")}`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
    finally { setBusy(false); }
  }
  function removeMine(entryId: string) {
    Alert.alert(tr("Remove this name from the guest list?", "إزالة هذا الاسم من قائمة الضيوف؟"), "", [
      { text: tr("Cancel", "إلغاء"), style: "cancel" },
      { text: tr("Remove", "إزالة"), style: "destructive", onPress: () => void customer.token().then((token) => removeMyName(code, token, entryId)).then(load).catch((cause) => setError(cause.message)) },
    ]);
  }
  const L = useLux();
  const spots = list.state === "open" ? (spotsText(list, tr) || tr("Open now", "مفتوحة")) : list.state === "full" ? tr("The guest list is full", "قائمة الضيوف مكتملة") : tr("The guest list is closed", "قائمة الضيوف مغلقة");
  const stateLabel = { open: tr("OPEN NOW", "مفتوحة الآن"), full: tr("FULL", "مكتملة"), closed: tr("CLOSED", "مغلقة") }[list.state];
  const infoRow = (icon: React.ComponentProps<typeof Feather>["name"], label: string, value: string, last?: boolean) =>
    <View style={{ flexDirection: "row", alignItems: "center", gap: 14, paddingVertical: 14, borderBottomWidth: last ? 0 : 1, borderColor: L.hairline }}>
      <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: L.goldSoft, alignItems: "center", justifyContent: "center", backgroundColor: L.iconBg }}><Feather name={icon} size={16} color={L.gold} /></View>
      <View style={{ flex: 1 }}><Text style={[{ color: L.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }, direction(locale)]}>{label}</Text><Text style={[{ color: L.text, fontSize: 16, fontWeight: "700", marginTop: 2 }, direction(locale)]}>{value}</Text></View>
    </View>;
  return <ScrollView ref={scrollRef} automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" style={{ flex: 1, backgroundColor: L.bg }} contentContainerStyle={{ ...page(), padding: 18, paddingBottom: 110, gap: 18 }} keyboardShouldPersistTaps="handled">
    {list.imageUrl ? <View style={{ borderRadius: 28, padding: 1.5, overflow: "hidden" }}>
      <LinearGradient colors={[L.goldLight, L.gold, L.goldDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <View style={{ borderRadius: 27, overflow: "hidden" }}><FullImage uri={list.imageUrl} radius={27} /></View>
    </View> : null}
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: list.state === "open" ? L.gold : L.hairline, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: list.state === "open" ? L.live : L.muted }} />
        <Text style={{ color: list.state === "open" ? L.accent : L.muted, fontSize: 11, fontWeight: "900", letterSpacing: 1.6 }}>{stateLabel}</Text>
      </View>
      {list.audience === "female" ? <View style={{ borderWidth: 1, borderColor: L.pinkBorder, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}><Text style={{ color: L.pink, fontSize: 11, fontWeight: "900", letterSpacing: 1.6 }}>{tr("LADIES ONLY", "للسيدات فقط")}</Text></View> : null}
      {list.accessMode === "code" ? <View style={{ flexDirection: "row", alignItems: "center", gap: 5, borderWidth: 1, borderColor: L.goldSoft, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 }}><Feather name="key" size={11} color={L.accent} /><Text style={{ color: L.accent, fontSize: 11, fontWeight: "900", letterSpacing: 1.6 }}>{tr("CODE REQUIRED", "تحتاج رمز")}</Text></View> : null}
    </View>
    <View style={{ gap: 10 }}>
      <Text style={[{ color: L.label, fontSize: 11, fontWeight: "900", letterSpacing: 3 }, direction(locale)]}>{tr("EXCLUSIVE GUEST LIST", "قائمة ضيوف حصرية")}</Text>
      <Text style={[{ color: L.text, fontSize: 34, lineHeight: 42, fontWeight: "900", letterSpacing: -0.5 }, direction(locale)]}>{list.title}</Text>
      {list.byName ? <ByLine name={list.byName} locale={locale} tr={tr} color={L.accent} textColor={L.muted} size={14} /> : null}
      <LinearGradient colors={[L.gold, "rgba(8,145,178,0)"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 2, width: 90, borderRadius: 2 }} />
    </View>
    {list.locked ? <View style={{ backgroundColor: L.card, borderRadius: 26, borderWidth: 1, borderColor: L.goldSoft, padding: 20, gap: 12 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <LinearGradient colors={[L.gold, L.goldDeep]} style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center" }}><Feather name="key" size={19} color="#FFFFFF" /></LinearGradient>
        <Text style={[{ flex: 1, color: L.text, fontSize: 20, fontWeight: "900" }, direction(locale)]}>{tr("This guest list needs a code", "قائمة الضيوف هذه تحتاج رمزاً")}</Text>
      </View>
      <Text style={[{ color: L.muted, fontSize: 14, lineHeight: 22 }, direction(locale)]}>{tr("Enter the access code you got from the host to see the details and join.", "أدخل رمز الدخول الذي حصلت عليه من المنظم لرؤية التفاصيل والانضمام.")}</Text>
      <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
        <LuxInput locale="en" accessibilityLabel={tr("Access code", "رمز الدخول")} placeholder={tr("Access code", "رمز الدخول")} value={codeInput} onChangeText={(value) => setCodeInput(cleanCode(value))} autoCapitalize="characters" autoCorrect={false} maxLength={20} onFocus={showCodeBox} onSubmitEditing={() => void unlock()} style={{ flex: 1, minWidth: 0, color: L.text, fontSize: codeInput ? 18 : 15, fontWeight: codeInput ? "900" : "600", letterSpacing: codeInput ? 4 : 0, minHeight: 48, paddingHorizontal: 14, borderRadius: 14, borderWidth: 1, borderColor: L.inputBorder, backgroundColor: L.inputBg, textAlign: "center" }} />
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Unlock", "فتح")} disabled={checking} onPress={() => void unlock()} style={{ borderRadius: 14, overflow: "hidden", opacity: checking ? 0.7 : 1 }}>
          <LinearGradient colors={[L.gold, L.goldDeep]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ height: 48, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", gap: 6 }}>
            {checking ? <ActivityIndicator color="#FFFFFF" size="small" /> : <Feather name="unlock" size={15} color="#FFFFFF" />}
            <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>{tr("Unlock", "فتح")}</Text>
          </LinearGradient>
        </Pressable>
      </View>
      {codeError || data.wrongCode ? <Text style={{ backgroundColor: L.errBg, borderWidth: 1, borderColor: L.errBorder, color: L.errText, padding: 12, borderRadius: 14, lineHeight: 21 }}>{codeError || tr("That code isn't right. Please check it with the host.", "الرمز غير صحيح. يرجى التأكد منه مع المنظم.")}</Text> : null}
    </View> : <>
    {list.benefit ? <View style={{ borderRadius: 24, padding: 1.5, overflow: "hidden" }}>
      <LinearGradient colors={[L.goldLight, L.goldDeep, L.gold]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }} />
      <LinearGradient colors={L.benefitBg} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 23, padding: 20, flexDirection: "row", gap: 14, alignItems: "center" }}>
        <LinearGradient colors={[L.gold, L.goldDeep]} style={{ width: 46, height: 46, borderRadius: 23, alignItems: "center", justifyContent: "center" }}><Feather name="gift" size={21} color="#FFFFFF" /></LinearGradient>
        <View style={{ flex: 1 }}>
          <Text style={[{ color: L.label, fontSize: 11, fontWeight: "900", letterSpacing: 2 }, direction(locale)]}>{tr("GUEST LIST BENEFIT", "ميزة قائمة الضيوف")}</Text>
          <Text style={[{ color: L.text, fontSize: 21, lineHeight: 28, fontWeight: "900", marginTop: 4 }, direction(locale)]}>{list.benefit}</Text>
        </View>
      </LinearGradient>
    </View> : null}
    {list.videoUrl ? <GuestListVideo src={list.videoUrl} poster={list.imageUrl} radius={24} /> : null}
    <View style={{ backgroundColor: L.card, borderRadius: 24, borderWidth: 1, borderColor: L.hairline, paddingHorizontal: 18, paddingVertical: 4 }}>
      {list.startsAt ? infoRow("calendar", tr("EVENT", "الفعالية"), when(list.startsAt, locale)) : null}
      {infoRow("clock", tr("LIST CLOSES", "تُغلق القائمة"), when(list.closesAt, locale))}
      {infoRow("users", tr("SPOTS", "الأماكن"), spots, !list.venue && !list.venueInstagram && !list.venueMapUrl)}
      {list.venue || list.venueInstagram || list.venueMapUrl ? <View style={{ paddingVertical: 14, gap: 12 }}>
        {list.venue ? <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
          <View style={{ width: 38, height: 38, borderRadius: 19, borderWidth: 1, borderColor: L.goldSoft, alignItems: "center", justifyContent: "center", backgroundColor: L.iconBg }}><Feather name="map-pin" size={16} color={L.gold} /></View>
          <View style={{ flex: 1 }}><Text style={[{ color: L.muted, fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }, direction(locale)]}>{tr("PLACE", "المكان")}</Text><Text style={[{ color: L.text, fontSize: 16, fontWeight: "700", marginTop: 2 }, direction(locale)]}>{list.venue}</Text></View>
        </View> : null}
        {list.venueInstagram || list.venueMapUrl ? <View style={{ flexDirection: "row", gap: 10 }}>
          {list.venueInstagram ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(list.venueInstagram!)} style={{ flex: 1, minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: L.goldSoft, backgroundColor: L.chipBg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}><Feather name="instagram" size={17} color={L.accent} /><Text style={{ color: L.text, fontWeight: "800" }}>{tr("Instagram", "إنستغرام")}</Text></Pressable> : null}
          {list.venueMapUrl ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(list.venueMapUrl!)} style={{ flex: 1, minHeight: 48, borderRadius: 16, borderWidth: 1, borderColor: L.goldSoft, backgroundColor: L.chipBg, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}><Feather name="navigation" size={17} color={L.accent} /><Text style={{ color: L.text, fontWeight: "800" }}>{tr("Directions", "الاتجاهات")}</Text></Pressable> : null}
        </View> : null}
      </View> : null}
    </View>
    {list.description ? <Text style={[{ color: L.muted, fontSize: 15, lineHeight: 25 }, direction(locale)]}>{list.description}</Text> : null}
    {data.isHost && data.hostListId ? <LuxButton outline title={tr("Manage this guest list", "إدارة قائمة الضيوف هذه")} onPress={() => onManage(data.hostListId!)} /> : null}
    {message ? <View style={{ flexDirection: "row", gap: 10, alignItems: "center", backgroundColor: L.okBg, borderWidth: 1, borderColor: L.okBorder, padding: 14, borderRadius: 16 }}><Feather name="check-circle" size={18} color={L.okIcon} /><Text style={{ color: L.okText, fontWeight: "800", flex: 1 }}>{message}</Text></View> : null}
    {data.myEntries.length > 0 ? <View style={{ backgroundColor: L.card, borderRadius: 24, borderWidth: 1, borderColor: L.hairline, padding: 18, gap: 4 }}>
      <Text style={[{ color: L.label, fontSize: 11, fontWeight: "900", letterSpacing: 2, marginBottom: 6 }, direction(locale)]}>{tr("NAMES YOU ADDED", "الأسماء التي أضفتها")}</Text>
      {data.myEntries.map((entry, i) => <View key={entry.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: L.hairline }}>
        <View style={{ flex: 1 }}><Text style={{ fontWeight: "800", color: L.text, fontSize: 15 }}>{entry.name}{entry.gender ? <Text style={{ color: entry.gender === "female" ? L.pink : L.accent, fontWeight: "700" }}>{`  ·  ${entry.gender === "female" ? tr("Female", "أنثى") : tr("Male", "ذكر")}`}</Text> : null}</Text><Text style={{ color: L.muted, fontSize: 13, marginTop: 2 }}>{entry.phone}</Text></View>
        {list.state !== "closed" ? <Pressable accessibilityRole="button" accessibilityLabel={tr("Remove", "إزالة")} onPress={() => removeMine(entry.id)} style={{ padding: 8 }}><Feather name="trash-2" size={18} color={L.muted} /></Pressable> : null}
      </View>)}
    </View> : null}
    <View style={{ backgroundColor: L.card, borderRadius: 26, borderWidth: 1, borderColor: L.goldSoft, padding: 20, gap: 14 }}>
      {list.state !== "open" ? <Text style={{ color: L.muted, fontSize: 15, textAlign: "center" }}>{list.state === "full" ? tr("Sorry, this guest list is full.", "عذراً، قائمة الضيوف هذه مكتملة.") : tr("Sorry, this guest list is closed.", "عذراً، قائمة الضيوف هذه مغلقة.")}</Text>
        : !data.signedIn ? <>
          <Text style={[{ color: L.text, fontSize: 22, fontWeight: "900" }, direction(locale)]}>{tr("Join the guest list", "انضم إلى قائمة الضيوف")}</Text>
          <Text style={[{ color: L.muted, fontSize: 14, lineHeight: 22 }, direction(locale)]}>{tr("Sign in or create a free iTicket account to add your name.", "سجّل الدخول أو أنشئ حساب iTicket مجاني لإضافة اسمك.")}</Text>
          <LuxButton title={tr("Sign in to join", "سجّل الدخول للانضمام")} onPress={onSignIn} />
        </> : canAdd <= 0 ? <Text style={{ color: L.muted, fontSize: 15, textAlign: "center" }}>{tr("You've added the most names allowed for one person.", "لقد أضفت الحد الأقصى من الأسماء المسموح بها لكل شخص.")}</Text>
        : <>
          <Text style={[{ color: L.text, fontSize: 22, fontWeight: "900" }, direction(locale)]}>{data.myEntries.length > 0 ? tr("Add more names", "أضف أسماء أخرى") : tr("Join the guest list", "انضم إلى قائمة الضيوف")}</Text>
          <Text style={[{ color: L.muted, fontSize: 13, lineHeight: 21 }, direction(locale)]}>{list.audience === "female" ? `${tr("This guest list is for ladies only.", "قائمة الضيوف هذه للسيدات فقط.")} ` : ""}{tr("Add a name and phone number for each person.", "أضف اسماً ورقم هاتف لكل شخص.")} {Number.isFinite(canAdd) ? `${tr("You can add up to", "يمكنك إضافة حتى")} ${canAdd}.` : ""}</Text>
          {rows.map((row, index) => <View key={index} style={{ gap: 10, borderWidth: 1, borderColor: L.hairline, backgroundColor: L.rowBg, borderRadius: 20, padding: 14 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 11, fontWeight: "900", color: L.label, letterSpacing: 2 }}>{tr("GUEST", "الضيف")} {index + 1}</Text>
              {rows.length > 1 ? <Pressable onPress={() => setRows((all) => all.filter((_, i) => i !== index))} style={{ padding: 4 }}><Text style={{ fontSize: 12, fontWeight: "800", color: L.muted }}>✕ {tr("Remove", "إزالة")}</Text></Pressable> : null}
            </View>
            <LuxInput placeholder={tr("Full name", "الاسم الكامل")} locale={locale} value={row.name} onChangeText={(value) => setRows((all) => all.map((item, i) => i === index ? { ...item, name: value } : item))} />
            <LuxInput placeholder={tr("Phone number", "رقم الهاتف")} locale={locale} value={row.phone} keyboardType="phone-pad" onChangeText={(value) => setRows((all) => all.map((item, i) => i === index ? { ...item, phone: value } : item))} />
            {list.audience === "female" ? null : <View style={{ flexDirection: "row", gap: 10 }}>
              {(["male", "female"] as const).map((g) => {
                const on = row.gender === g;
                const isFull = (g === "male" ? list.maleLeft : list.femaleLeft) === 0;
                return <Pressable key={g} disabled={isFull} accessibilityRole="radio" accessibilityState={{ checked: on, disabled: isFull }} onPress={() => setRows((all) => all.map((item, i) => i === index ? { ...item, gender: g } : item))} style={{ flex: 1, minHeight: 46, borderRadius: 14, borderWidth: 1, alignItems: "center", justifyContent: "center", opacity: isFull ? 0.4 : 1, borderColor: on ? (g === "female" ? "#F472B6" : L.gold) : L.hairline, backgroundColor: on ? (g === "female" ? "rgba(244,114,182,0.14)" : L.selBg) : "transparent" }}>
                  <Text style={{ fontWeight: "900", color: on ? (g === "female" ? L.pinkOn : L.accent) : L.muted }}>{g === "male" ? tr("Male", "ذكر") : tr("Female", "أنثى")}{isFull ? ` · ${tr("Full", "مكتمل")}` : ""}</Text>
                </Pressable>;
              })}
            </View>}
          </View>)}
          {rows.length < canAdd ? <Pressable onPress={() => setRows((all) => [...all, { name: "", phone: "", gender: "" }])} style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, minHeight: 46, borderRadius: 14, borderWidth: 1, borderStyle: "dashed", borderColor: L.goldSoft }}><Feather name="plus" size={16} color={L.accent} /><Text style={{ color: L.accent, fontWeight: "800" }}>{tr("Add another guest", "أضف ضيفاً آخر")}</Text></Pressable> : null}
          {error ? <Text style={{ backgroundColor: L.errBg, borderWidth: 1, borderColor: L.errBorder, color: L.errText, padding: 14, borderRadius: 14, lineHeight: 22 }}>{error}</Text> : null}
          <LuxButton title={rows.length > 1 ? `${tr("Add", "أضف")} ${rows.length} ${tr("names", "أسماء")}` : tr("Add me to the guest list", "أضفني إلى قائمة الضيوف")} busy={busy} onPress={() => void submit()} />
        </>}
    </View>
    </>}
  </ScrollView>;
}

function MineView({ locale, tr, onOpen, onCreate }: { locale: AppLocale; tr: Tr; onOpen: (id: string) => void; onCreate: () => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const [data, setData] = useState<{ canHost: boolean; guestLists: HostGuestList[] } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { void customer.token().then(myGuestLists).then(setData).catch((cause) => setError(cause.message)); }, [customer]);
  return <ScrollView style={s.root} contentContainerStyle={s.content}>
    {error ? <Text style={s.error}>{error}</Text> : null}
    {!data && !error ? <ActivityIndicator /> : null}
    {data?.canHost ? <NativeButton title={tr("+ Create guest list", "+ إنشاء قائمة ضيوف")} onPress={onCreate} /> : null}
    {data && !data.canHost ? <Text style={s.body}>{tr("Your account can't create guest lists yet. Ask iTicket to give you access.", "لا يمكن لحسابك إنشاء قوائم ضيوف بعد. اطلب من iTicket منحك الصلاحية.")}</Text> : null}
    {data && data.guestLists.length === 0 && data.canHost ? <Text style={s.body}>{tr("You haven't created a guest list yet.", "لم تنشئ قائمة ضيوف بعد.")}</Text> : null}
    {data?.guestLists.map((list) => <ListCard key={list.id} list={list} locale={locale} tr={tr} onPress={() => onOpen(list.id)} footer={`${list.guestCount}${list.maxGuests !== null ? ` / ${list.maxGuests}` : ""} ${tr("registered", "مسجّل")} · ${tr("Manage", "إدارة")} ›`} />)}
  </ScrollView>;
}

function ManageView({ id, locale, tr, onEdit, onDeleted }: { id: string; locale: AppLocale; tr: Tr; onEdit: (list: HostGuestList) => void; onDeleted: () => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const [list, setList] = useState<HostGuestList | null>(null);
  const [entries, setEntries] = useState<HostEntry[]>([]);
  const [error, setError] = useState("");
  const [action, setAction] = useState("");
  const [tab, setTab] = useState<Gender>("female");
  const load = useCallback(async () => {
    try { const result = await hostGuestList(await customer.token(), id); setList(result.guestList); setEntries(result.entries); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
  }, [customer, id, tr]);
  useEffect(() => { void load(); const timer = setInterval(() => void load(), 20000); return () => clearInterval(timer); }, [load]);
  async function run(name: string, work: (token: string) => Promise<unknown>) {
    setAction(name); setError("");
    try { await work(await customer.token()); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
    finally { setAction(""); }
  }
  if (!list) return error ? <Text style={[s.error, { margin: 16 }]}>{error}</Text> : <ActivityIndicator style={{ marginTop: 40 }} />;
  const shareUrl = `${getApiBaseUrl()}/guest-list/${list.code}`;
  const female = entries.filter((entry) => entry.gender === "female");
  const male = entries.filter((entry) => entry.gender !== "female");
  const shown = tab === "female" ? female : male;
  const bars = [
    { key: "female", label: tr("Ladies", "السيدات"), count: list.femaleCount ?? female.length, max: list.maxFemale ?? null, color: "#F472B6" },
    ...(list.audience === "female" ? [] : [{ key: "male", label: tr("Men", "الرجال"), count: list.maleCount ?? male.length, max: list.maxMale ?? null, color: "#22D3EE" }]),
  ];
  return <ScrollView style={s.root} contentContainerStyle={s.content}>
    {list.imageUrl ? <FullImage uri={list.imageUrl} /> : null}
    <View style={{ flexDirection: "row", gap: 6 }}><StateBadge state={list.state} tr={tr} />{list.audience === "female" ? <LadiesBadge tr={tr} /> : null}{list.accessMode === "code" ? <CodeBadge tr={tr} /> : null}</View>
    <Text style={[s.title, direction(locale)]}>{list.title}</Text>
    {list.benefit ? <Text style={{ color: "#0891B2", fontWeight: "900" }}>{list.benefit}</Text> : null}
    <VenueLinks list={list} locale={locale} tr={tr} />
    <Text style={s.muted}>{tr("List closes", "تُغلق القائمة")} {when(list.closesAt, locale)} · {tr("Up to", "حتى")} {list.maxPerPerson} {tr("names per person", "أسماء لكل شخص")}</Text>
    <View style={s.card}>
      <Text style={{ fontWeight: "900", color: s.heading.color }}>{list.guestCount}{list.maxGuests !== null ? ` / ${list.maxGuests}` : ""} {tr("registered", "مسجّل")}</Text>
      {bars.map((bar) => <View key={bar.key} style={{ gap: 6 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between" }}><Text style={s.body}>{bar.label}</Text><Text style={{ fontWeight: "900", color: s.heading.color }}>{bar.count} / {bar.max === null ? tr("Unlimited", "بلا حد") : bar.max}</Text></View>
        {bar.max ? <View style={{ height: 8, borderRadius: 999, backgroundColor: "#E2E8F0", overflow: "hidden" }}><View style={{ width: `${Math.min(100, Math.round((bar.count / bar.max) * 100))}%`, height: 8, backgroundColor: bar.color }} /></View> : null}
      </View>)}
    </View>
    {list.accessMode === "code" && list.accessCode ? <View style={[s.card, { borderColor: "#22D3EE", gap: 4 }]}>
      <View style={s.row}><Feather name="key" size={15} color="#0891B2" /><Text style={{ fontWeight: "900", color: "#0891B2" }}>{tr("Access code", "رمز الدخول")}</Text></View>
      <Text selectable style={{ fontSize: 30, fontWeight: "900", letterSpacing: 6, color: s.heading.color }}>{list.accessCode}</Text>
      <Text style={[s.muted, direction(locale)]}>{tr("Give this code to your customers. They need it to see and join the list.", "أعطِ هذا الرمز لعملائك. يحتاجونه لرؤية القائمة والانضمام إليها.")}</Text>
    </View> : null}
    <NativeButton title={tr("Share link", "مشاركة الرابط")} onPress={() => void Share.share({ message: `${list.title}${list.benefit ? ` (${list.benefit})` : ""}\n${shareUrl}${list.accessMode === "code" && list.accessCode ? `\n${tr("Access code", "رمز الدخول")}: ${list.accessCode}` : ""}` })} />
    <NativeButton secondary title={tr("Download list (Excel)", "تنزيل القائمة (Excel)")} busy={action === "download"} onPress={() => void run("download", async (token) => { const { url } = await guestListDownloadLink(token, list.id); await Linking.openURL(url); })} />
    <View style={{ flexDirection: "row", gap: 8 }}>
      <View style={{ flex: 1 }}>{list.status === "open" ? <NativeButton secondary title={tr("Close list now", "إغلاق القائمة الآن")} busy={action === "status"} onPress={() => void run("status", (token) => setGuestListStatus(token, list.id, "closed"))} /> : <NativeButton secondary title={tr("Open list again", "فتح القائمة مجدداً")} busy={action === "status"} onPress={() => void run("status", (token) => setGuestListStatus(token, list.id, "open"))} />}</View>
      <View style={{ flex: 1 }}><NativeButton secondary title={tr("Edit details", "تعديل التفاصيل")} onPress={() => onEdit(list)} /></View>
    </View>
    {error ? <Text style={s.error}>{error}</Text> : null}
    <View style={s.card}>
      <Choice<Gender> value={tab} onChange={setTab} options={[{ value: "female", label: `${tr("Female list", "قائمة السيدات")} (${female.length})`, pink: true }, ...(list.audience === "female" && male.length === 0 ? [] : [{ value: "male" as Gender, label: `${tr("Male list", "قائمة الرجال")} (${male.length})` }])]} />
      {shown.length === 0 ? <Text style={s.body}>{entries.length === 0 ? tr("No one has joined yet. Share the link to get started.", "لم ينضم أحد بعد. شارك الرابط للبدء.") : tr("No names on this list yet.", "لا توجد أسماء في هذه القائمة بعد.")}</Text> : null}
      {shown.map((entry, index) => <View key={entry.id} style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8, borderTopWidth: index ? 1 : 0, borderColor: "#E2E8F0" }}>
        <Text style={{ width: 26, color: "#94A3B8", fontWeight: "700" }}>{index + 1}</Text>
        <Pressable style={{ flex: 1 }} onPress={() => void Linking.openURL(`tel:${entry.phone.replace(/[^\d+]/g, "")}`)}>
          <Text style={{ fontWeight: "800", color: s.heading.color }}>{entry.name}</Text>
          <Text style={s.muted}>{entry.phone}</Text>
          {entry.addedBy ? <Text numberOfLines={1} style={[s.muted, { fontSize: 11 }]}>{tr("Added by", "أضافه")} {entry.addedBy}</Text> : null}
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={tr("Remove", "إزالة")} style={{ padding: 8 }} onPress={() => Alert.alert(`${tr("Remove", "إزالة")} ${entry.name}?`, "", [{ text: tr("Cancel", "إلغاء"), style: "cancel" }, { text: tr("Remove", "إزالة"), style: "destructive", onPress: () => void run(entry.id, (token) => removeGuest(token, list.id, entry.id)) }])}><Feather name="trash-2" size={18} color="#94A3B8" /></Pressable>
      </View>)}
    </View>
    <NativeButton secondary title={tr("Delete guest list", "حذف قائمة الضيوف")} onPress={() => Alert.alert(tr("Delete this guest list and all its names? This can't be undone.", "حذف قائمة الضيوف هذه وكل الأسماء فيها؟ لا يمكن التراجع عن ذلك."), "", [{ text: tr("Cancel", "إلغاء"), style: "cancel" }, { text: tr("Delete", "حذف"), style: "destructive", onPress: () => void customer.token().then((token) => deleteGuestList(token, list.id)).then(onDeleted).catch((cause) => setError(cause.message)) }])} />
  </ScrollView>;
}

/** Day + time chooser made of chips, so no extra native date-picker module is needed. */
function DateTimeChips({ value, onChange, locale, tr, optional }: { value: Date | null; onChange: (value: Date | null) => void; locale: AppLocale; tr: Tr; optional?: boolean }) {
  const s = useNativeStyles();
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 21 }, (_, i) => { const d = new Date(today); d.setDate(today.getDate() + i); return d; });
  // Evening first, since most guest-list events are at night.
  const times = Array.from({ length: 48 }, (_, i) => { const slot = (i + 36) % 48; return { h: Math.floor(slot / 2), m: (slot % 2) * 30 }; });
  const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const set = (day: Date, h: number, m: number) => { const next = new Date(day); next.setHours(h, m, 0, 0); onChange(next); };
  const chip = (selected: boolean) => ({ paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999, borderWidth: 1, borderColor: selected ? "#0891B2" : "#E2E8F0", backgroundColor: selected ? "#0891B2" : "transparent" });
  const chipText = (selected: boolean) => ({ fontWeight: "800" as const, fontSize: 13, color: selected ? "white" : s.body.color });
  const dayLabel = (d: Date, i: number) => i === 0 ? tr("Today", "اليوم") : i === 1 ? tr("Tomorrow", "غداً") : d.toLocaleDateString(locale === "ar" ? "ar-BH" : "en-BH", { weekday: "short", day: "numeric", month: "short" });
  const timeLabel = (h: number, m: number) => { const d = new Date(2000, 0, 1, h, m); return d.toLocaleTimeString(locale === "ar" ? "ar-BH" : "en-BH", { hour: "numeric", minute: "2-digit" }); };
  return <View style={{ gap: 8 }}>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {optional ? <Pressable onPress={() => onChange(null)} style={chip(!value)}><Text style={chipText(!value)}>{tr("Not set", "بدون")}</Text></Pressable> : null}
      {days.map((d, i) => { const selected = Boolean(value && sameDay(value, d)); return <Pressable key={i} onPress={() => set(d, value?.getHours() ?? 23, value?.getMinutes() ?? 0)} style={chip(selected)}><Text style={chipText(selected)}>{dayLabel(d, i)}</Text></Pressable>; })}
    </ScrollView>
    {value ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
      {times.map((t) => { const selected = value.getHours() === t.h && value.getMinutes() === t.m; return <Pressable key={`${t.h}:${t.m}`} onPress={() => set(value, t.h, t.m)} style={chip(selected)}><Text style={chipText(selected)}>{timeLabel(t.h, t.m)}</Text></Pressable>; })}
    </ScrollView> : null}
    {value ? <Text style={s.muted}>{value.toLocaleString(locale === "ar" ? "ar-BH" : "en-BH", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}</Text> : null}
  </View>;
}

function HostForm({ locale, tr, initial, onSaved }: { locale: AppLocale; tr: Tr; initial?: HostGuestList; onSaved: (list: HostGuestList) => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const [image, setImage] = useState<{ uri: string; name: string; type: string; file?: File } | null>(null);
  const [title, setTitle] = useState(initial?.title ?? "");
  const [benefit, setBenefit] = useState(initial?.benefit ?? "");
  const [venue, setVenue] = useState(initial?.venue ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [startsAt, setStartsAt] = useState<Date | null>(initial?.startsAt ? new Date(initial.startsAt) : null);
  const [closesAt, setClosesAt] = useState<Date | null>(initial?.closesAt ? new Date(initial.closesAt) : null);
  const [venueInstagram, setVenueInstagram] = useState(initial?.venueInstagram ? initial.venueInstagram.replace(/^https:\/\/www\.instagram\.com\/([^/]+)\/?$/, "@$1") : "");
  const [venueMapUrl, setVenueMapUrl] = useState(initial?.venueMapUrl ?? "");
  const [byName, setByName] = useState(initial?.byName ?? "");
  const [maxFemale, setMaxFemale] = useState(String(initial?.maxFemale ?? 50));
  const [femaleUnlimited, setFemaleUnlimited] = useState(initial ? initial.maxFemale === null || initial.maxFemale === undefined : false);
  const [maxMale, setMaxMale] = useState(String(initial?.maxMale ?? 50));
  const [maleUnlimited, setMaleUnlimited] = useState(initial ? initial.maxMale === null || initial.maxMale === undefined : false);
  const [maxPerPerson, setMaxPerPerson] = useState(String(initial?.maxPerPerson ?? 5));
  const [audience, setAudience] = useState<"mixed" | "female">(initial?.audience ?? "mixed");
  const [accessMode, setAccessMode] = useState<"open" | "code">(initial?.accessMode ?? "open");
  const [accessCode, setAccessCode] = useState(initial?.accessCode ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [video, setVideo] = useState<{ uri: string; name: string; type: string; size: number; file?: File } | null>(null);
  const [removeVideo, setRemoveVideo] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  async function pickVideo() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["video/mp4", "video/quicktime", "video/webm", "video/x-m4v", "video/*"], copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const file = result.assets[0];
    if (file.size && file.size > 50 * 1024 * 1024) { setError(tr("The video must be 50 MB or smaller. Try a shorter clip.", "يجب أن يكون الفيديو 50 ميغابايت أو أقل. جرّب مقطعاً أقصر.")); return; }
    const type = file.mimeType && file.mimeType.startsWith("video/") ? file.mimeType : /\.mov$/i.test(file.name) ? "video/quicktime" : /\.webm$/i.test(file.name) ? "video/webm" : "video/mp4";
    setError(""); setRemoveVideo(false);
    setVideo({ uri: file.uri, name: file.name, type, size: file.size ?? 0, file: file.file });
  }
  /** Sends the video straight to storage with a one-time link (too big for the website's server). */
  async function uploadVideo(token: string, listId: string, chosen: NonNullable<typeof video>) {
    const link = await startVideoUpload(token, listId, chosen.type, chosen.size || 1);
    await new Promise<void>((resolve, reject) => {
      const body = new FormData();
      if (Platform.OS === "web" && chosen.file) body.append("file", chosen.file);
      else body.append("file", { uri: chosen.uri, name: chosen.name, type: chosen.type } as unknown as Blob);
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", link.uploadUrl);
      xhr.upload.onprogress = (event) => { if (event.lengthComputable) setProgress(Math.round((event.loaded / event.total) * 100)); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(tr("The video upload failed. Please try again.", "فشل رفع الفيديو. يرجى المحاولة مرة أخرى."))));
      xhr.onerror = () => reject(new Error(tr("The video upload failed. Please check your internet and try again.", "فشل رفع الفيديو. تحقق من الإنترنت وحاول مرة أخرى.")));
      xhr.send(body);
    });
    return (await finishVideoUpload(token, listId, link.path)).guestList;
  }
  async function pick() {
    const result = await DocumentPicker.getDocumentAsync({ type: ["image/jpeg", "image/png", "image/webp"], copyToCacheDirectory: true, multiple: false });
    if (result.canceled) return;
    const file = result.assets[0];
    if (file.size && file.size > 8 * 1024 * 1024) { setError(tr("The picture must be 8 MB or smaller.", "يجب ألا تتجاوز الصورة ٨ ميغابايت")); return; }
    setImage({ uri: file.uri, name: file.name, type: file.mimeType || "image/jpeg", file: file.file });
  }
  async function save() {
    if (!closesAt) { setError(tr("Please choose when the guest list closes.", "يرجى اختيار وقت إغلاق قائمة الضيوف.")); return; }
    setBusy(true); setError("");
    try {
      const form = new FormData();
      form.append("title", title.trim()); form.append("benefit", benefit.trim()); form.append("venue", venue.trim()); form.append("venueInstagram", venueInstagram.trim()); form.append("venueMapUrl", venueMapUrl.trim()); form.append("byName", byName.trim()); form.append("description", description.trim());
      form.append("startsAt", startsAt ? startsAt.toISOString() : ""); form.append("closesAt", closesAt.toISOString());
      form.append("maxFemale", femaleUnlimited ? "unlimited" : maxFemale.trim());
      if (audience === "mixed") form.append("maxMale", maleUnlimited ? "unlimited" : maxMale.trim());
      form.append("maxPerPerson", maxPerPerson.trim()); form.append("audience", audience);
      form.append("accessMode", accessMode); form.append("accessCode", accessMode === "code" ? accessCode.trim() : "");
      if (image) {
        if (Platform.OS === "web" && image.file) form.append("image", image.file);
        else form.append("image", { uri: image.uri, name: image.name, type: image.type } as unknown as Blob);
      }
      const token = await customer.token();
      const result = initial ? await editGuestList(token, initial.id, form) : await createGuestList(token, form);
      let saved = result.guestList;
      try {
        if (video) { setProgress(0); saved = await uploadVideo(token, saved.id, video); }
        else if (removeVideo && initial?.videoUrl) saved = (await removeGuestListVideo(token, saved.id)).guestList;
      } catch (cause) {
        // The details are saved; only the video failed, so stay here to try again.
        setProgress(null);
        setError(cause instanceof Error ? cause.message : tr("Could not upload the video.", "تعذّر رفع الفيديو."));
        return;
      }
      setProgress(null);
      onSaved(saved);
    } catch (cause) { setError(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى.")); }
    finally { setBusy(false); }
  }
  const preview = image?.uri ?? initial?.imageUrl ?? null;
  return <ScrollView automaticallyAdjustKeyboardInsets keyboardDismissMode="interactive" style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    <Pressable accessibilityRole="button" onPress={() => void pick().catch((cause) => setError(cause.message))} style={{ aspectRatio: 16 / 9, borderRadius: 20, borderWidth: 2, borderStyle: "dashed", borderColor: "#CBD5E1", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
      {preview ? <View style={{ position: "absolute", width: "100%", height: "100%", backgroundColor: "#0B0D14" }}><Image source={{ uri: preview }} blurRadius={24} resizeMode="cover" style={{ position: "absolute", width: "100%", height: "100%", opacity: 0.6 }} /><Image source={{ uri: preview }} resizeMode="contain" style={{ width: "100%", height: "100%" }} /></View> : <><Feather name="image" size={30} color="#94A3B8" /><Text style={s.muted}>{tr("Tap to add a picture", "اضغط لإضافة صورة")}</Text></>}
    </Pressable>
    <Text style={[s.body, direction(locale)]}>{tr("Video (optional)", "فيديو (اختياري)")}</Text>
    {video || (initial?.videoUrl && !removeVideo) ? <View style={[s.card, { gap: 10 }]}>
      {video ? <View style={[s.row, { gap: 10 }]}><Feather name="film" size={20} color="#0891B2" /><Text numberOfLines={1} style={[s.body, { flex: 1 }]}>{video.name}</Text></View> : <GuestListVideo src={initial!.videoUrl!} poster={initial?.imageUrl} radius={16} />}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable accessibilityRole="button" onPress={() => void pickVideo().catch((cause) => setError(cause.message))} style={{ height: 34, borderRadius: 999, backgroundColor: "#ECFEFF", borderWidth: 1, borderColor: "#A5F3FC", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 }}><Feather name="film" size={13} color="#0E7490" /><Text style={{ color: "#0E7490", fontWeight: "800", fontSize: 13 }}>{tr("Change video", "تغيير الفيديو")}</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => { setVideo(null); setRemoveVideo(true); }} style={{ height: 34, borderRadius: 999, borderWidth: 1, borderColor: "#CBD5E1", paddingHorizontal: 12, flexDirection: "row", alignItems: "center" }}><Text style={{ color: "#64748B", fontWeight: "800", fontSize: 13 }}>{tr("Remove video", "حذف الفيديو")}</Text></Pressable>
      </View>
    </View> : <Pressable accessibilityRole="button" onPress={() => void pickVideo().catch((cause) => setError(cause.message))} style={{ height: 84, borderRadius: 20, borderWidth: 2, borderStyle: "dashed", borderColor: "#CBD5E1", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }}>
      <Feather name="film" size={24} color="#94A3B8" /><Text style={s.muted}>{tr("Tap to add a video", "اضغط لإضافة فيديو")}</Text>
    </Pressable>}
    <Text style={[s.muted, direction(locale), { marginTop: -4 }]}>{tr("A short clip, up to 50 MB (about 30 to 60 seconds). Guests see it on the guest list page.", "مقطع قصير حتى 50 ميغابايت (حوالي 30 إلى 60 ثانية). يظهر للضيوف في صفحة قائمة الضيوف.")}</Text>
    <Text style={[s.body, direction(locale)]}>{tr("Who can join", "من يمكنه الانضمام")}</Text>
    <Choice<"mixed" | "female"> value={audience} onChange={setAudience} options={[{ value: "mixed", label: tr("Mixed", "مختلط"), hint: tr("Men and women can join", "يمكن للرجال والنساء الانضمام") }, { value: "female", label: tr("Ladies only", "للسيدات فقط"), hint: tr("Only women can join", "يمكن للنساء فقط الانضمام"), pink: true }]} />
    <LimitField label={tr("How many ladies", "عدد السيدات")} value={maxFemale} onChange={setMaxFemale} unlimited={femaleUnlimited} onUnlimited={setFemaleUnlimited} locale={locale} tr={tr} pink />
    {audience === "mixed" ? <LimitField label={tr("How many men", "عدد الرجال")} value={maxMale} onChange={setMaxMale} unlimited={maleUnlimited} onUnlimited={setMaleUnlimited} locale={locale} tr={tr} /> : null}
    <Text style={[s.body, direction(locale)]}>{tr("Who can see the guest list", "من يمكنه رؤية قائمة الضيوف")}</Text>
    <Choice<"open" | "code"> value={accessMode} onChange={(mode) => { setAccessMode(mode); if (mode === "code" && !accessCode) setAccessCode(randomAccessCode()); }} options={[{ value: "open", label: tr("Open to everyone", "مفتوحة للجميع"), hint: tr("Anyone can register", "يمكن لأي شخص التسجيل") }, { value: "code", label: tr("Code required", "تحتاج رمز"), hint: tr("Only people with your code can join", "فقط من لديه الرمز يمكنه الانضمام") }]} />
    {accessMode === "code" ? <View style={{ gap: 7 }}>
      <Text style={[s.body, direction(locale)]}>{tr("Access code", "رمز الدخول")}</Text>
      <View style={{ gap: 8 }}>
        <TextInput accessibilityLabel={tr("Access code", "رمز الدخول")} value={accessCode} onChangeText={(value) => setAccessCode(cleanCode(value))} autoCapitalize="characters" autoCorrect={false} maxLength={20} style={[s.input, { fontSize: 18, fontWeight: "900", letterSpacing: 4, textAlign: "center" }]} />
        <Pressable accessibilityRole="button" onPress={() => setAccessCode(randomAccessCode())} hitSlop={8} style={({ pressed }) => ({ alignSelf: "flex-start", height: 34, borderRadius: 999, backgroundColor: pressed ? "#CFFAFE" : "#ECFEFF", borderWidth: 1, borderColor: "#A5F3FC", paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 })}><Feather name="refresh-cw" size={13} color="#0E7490" /><Text style={{ color: "#0E7490", fontWeight: "800", fontSize: 13 }}>{tr("Create code", "إنشاء رمز")}</Text></Pressable>
      </View>
      <Text style={[s.muted, direction(locale)]}>{tr("Type your own code or tap Create code. Give it to your customers. They enter it to see and join the list.", "اكتب رمزك أو اضغط إنشاء رمز. أعطه لعملائك ليدخلوه ويروا القائمة وينضموا إليها.")}</Text>
    </View> : null}
    <NativeField label={tr("Event name", "اسم الفعالية")} locale={locale} value={title} onChangeText={setTitle} maxLength={160} />
    <NativeField label={tr("By (optional)", "بواسطة (اختياري)")} locale={locale} value={byName} onChangeText={setByName} placeholder={tr("e.g. your name or the promoter's name", "مثلاً اسمك أو اسم المنظّم")} maxLength={80} />
    <Text style={[s.muted, direction(locale), { marginTop: -6 }]}>{tr("Shown on the guest list card as \"By ...\". Leave empty to hide it.", "يظهر على بطاقة قائمة الضيوف بعبارة \"بواسطة ...\". اتركه فارغاً لإخفائه.")}</Text>
    <NativeField label={tr("Guest list benefit", "ميزة قائمة الضيوف")} locale={locale} value={benefit} onChangeText={setBenefit} placeholder={tr("e.g. Free entry before 11pm", "مثال: دخول مجاني قبل الساعة 11 مساءً")} maxLength={240} />
    <Text style={[s.body, direction(locale)]}>{tr("Event date and time", "تاريخ ووقت الفعالية")}</Text>
    <DateTimeChips value={startsAt} onChange={setStartsAt} locale={locale} tr={tr} optional />
    <View style={[s.card, { gap: 10 }]}>
      <Text style={[s.heading, direction(locale)]}>{tr("Place", "المكان")}</Text>
      <NativeField label={tr("Place name", "اسم المكان")} locale={locale} value={venue} onChangeText={setVenue} maxLength={160} />
      <NativeField label={tr("Instagram page (optional)", "صفحة إنستغرام (اختياري)")} locale={locale} value={venueInstagram} onChangeText={setVenueInstagram} placeholder="@placename" autoCapitalize="none" autoCorrect={false} maxLength={300} />
      <NativeField label={tr("Google Maps link (optional)", "رابط خرائط Google (اختياري)")} locale={locale} value={venueMapUrl} onChangeText={setVenueMapUrl} placeholder="https://maps.app.goo.gl/..." autoCapitalize="none" autoCorrect={false} keyboardType="url" maxLength={600} />
      <Text style={[s.muted, direction(locale)]}>{tr("In Google Maps, open the place, tap Share, then Copy link and paste it here.", "في خرائط Google افتح المكان، اضغط مشاركة ثم نسخ الرابط والصقه هنا.")}</Text>
    </View>
    <NativeField label={tr("Description", "الوصف")} locale={locale} value={description} onChangeText={setDescription} multiline maxLength={4000} style={[s.input, direction(locale), { borderRadius: 18, minHeight: 100, textAlignVertical: "top" }]} />
    <Text style={[s.body, direction(locale)]}>{tr("List closes at", "وقت إغلاق القائمة")}</Text>
    <DateTimeChips value={closesAt} onChange={setClosesAt} locale={locale} tr={tr} />
    <View style={{ flexDirection: "row", gap: 10 }}>
      <View style={{ flex: 1 }}><NativeField label={tr("Names per person", "أسماء لكل شخص")} locale={locale} value={maxPerPerson} onChangeText={setMaxPerPerson} keyboardType="number-pad" /></View>
    </View>
    {error ? <Text style={s.error}>{error}</Text> : null}
    {progress !== null ? <View style={{ gap: 6 }}><Text style={[s.muted, direction(locale)]}>{tr("Uploading video...", "جارٍ رفع الفيديو...")} {progress}%</Text><View style={{ height: 6, borderRadius: 3, backgroundColor: "#E2E8F0", overflow: "hidden" }}><View style={{ width: `${progress}%`, height: 6, backgroundColor: "#0891B2" }} /></View></View> : null}
    <NativeButton title={initial ? tr("Save changes", "حفظ التغييرات") : tr("Create guest list", "إنشاء قائمة ضيوف")} busy={busy} disabled={!title.trim()} onPress={() => void save()} />
  </ScrollView>;
}
