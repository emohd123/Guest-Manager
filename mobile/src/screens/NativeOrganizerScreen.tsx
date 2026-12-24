import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, BackHandler, Pressable, RefreshControl, ScrollView, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { useCustomer } from "../features/customerContext";
import { customerSummary, nativeRequest } from "../api/nativeCustomer";
import { hasOrganizerAccess } from "../features/organizerAccess";
import { nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import { Picture } from "../ui/Picture";
import { Text } from "../ui/typography";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import {
  AttendeesList, BRAND, Chip, GREEN, money, OrdersList, OrganizerTotals, ReportLoading, ReportOverview, SearchBox,
  useEventReport, usePalette, Bar, type OrganizerEventStats,
} from "./organizer/OrganizerReport";
import { OrganizerTables } from "./organizer/OrganizerTables";

type OrganizerEvent = {
  id: string;
  title: string;
  status: string;
  starts_at: string;
  ends_at?: string | null;
  timezone?: string | null;
  description?: string | null;
  short_description?: string | null;
  settings?: { publicPage?: { venueName?: string; locationText?: string }; localized?: { title?: { ar?: string }; description?: { ar?: string } } } | null;
  cover_image_url?: string;
  stats?: OrganizerEventStats;
};
type Overview = { company: string; eventCount: number; totals?: OrganizerEventStats; events: OrganizerEvent[] };
type Phase = "live" | "upcoming" | "draft" | "finished" | "cancelled";

const DAY = 86_400_000;

function toDate(value?: string | null) {
  if (!value) return null;
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Upcoming or finished, from the event's own dates (an event with no end date lasts 6 hours). */
function phaseOf(event: OrganizerEvent, now: number): Phase {
  if (event.status === "cancelled") return "cancelled";
  const start = toDate(event.starts_at)?.getTime();
  const end = toDate(event.ends_at)?.getTime() ?? (start ? start + 6 * 3_600_000 : undefined);
  if (event.status === "completed" || (end && end < now)) return "finished";
  if (event.status === "draft") return "draft";
  if (start && start <= now) return "live";
  return "upcoming";
}

function relative(event: OrganizerEvent, phase: Phase, now: number, ar: boolean) {
  const start = toDate(event.starts_at)?.getTime();
  const end = toDate(event.ends_at)?.getTime() ?? (start ? start + 6 * 3_600_000 : undefined);
  if (phase === "live") return ar ? "الفعالية جارية الآن" : "Happening now";
  if (phase === "cancelled") return ar ? "تم إلغاء الفعالية" : "Event cancelled";
  if (phase === "finished") {
    if (!end) return ar ? "انتهت" : "Finished";
    const days = Math.floor((now + 3 * 3_600_000) / DAY) - Math.floor((end + 3 * 3_600_000) / DAY);
    if (days < 1) return ar ? "انتهت اليوم" : "Ended today";
    if (days === 1) return ar ? "انتهت أمس" : "Ended yesterday";
    return ar ? `انتهت قبل ${days} يوم` : `Ended ${days} days ago`;
  }
  if (!start) return ar ? "سيتم الإعلان عن الموعد" : "Date to be announced";
  // Whole calendar days in Bahrain time (UTC+3).
  const bahrainDay = (time: number) => Math.floor((time + 3 * 3_600_000) / DAY);
  const days = bahrainDay(start) - bahrainDay(now);
  if (days <= 0) return ar ? "تبدأ اليوم" : "Starts today";
  if (days === 1) return ar ? "تبدأ غداً" : "Starts tomorrow";
  return ar ? `تبدأ بعد ${days} يوم` : `Starts in ${days} days`;
}

function PhaseChip({ phase, ar }: { phase: Phase; ar: boolean }) {
  const p = usePalette();
  const map: Record<Phase, { en: string; ar: string; color: string; bg: string; icon: "radio" | "calendar" | "edit-3" | "check-circle" | "x-circle" }> = {
    live: { en: "Live now", ar: "مباشر الآن", color: "#DC2626", bg: p.redSoft, icon: "radio" },
    upcoming: { en: "Upcoming", ar: "قادمة", color: BRAND, bg: p.brandSoft, icon: "calendar" },
    draft: { en: "Draft", ar: "مسودة", color: "#B45309", bg: p.amberSoft, icon: "edit-3" },
    finished: { en: "Finished", ar: "انتهت", color: p.sub, bg: p.soft, icon: "check-circle" },
    cancelled: { en: "Cancelled", ar: "ملغاة", color: "#DC2626", bg: p.redSoft, icon: "x-circle" },
  };
  const tone = map[phase];
  return <Chip icon={tone.icon} label={ar ? tone.ar : tone.en} color={tone.color} background={tone.bg} />;
}

function titleOf(event: OrganizerEvent, ar: boolean) {
  return (ar && event.settings?.localized?.title?.ar) || event.title;
}
function venueOf(event: OrganizerEvent) {
  return [event.settings?.publicPage?.venueName, event.settings?.publicPage?.locationText].filter(Boolean).join(" · ");
}

function Cover({ event, aspect, children }: { event: OrganizerEvent; aspect: number; children?: React.ReactNode }) {
  return (
    <View style={{ width: "100%", aspectRatio: aspect, borderRadius: 16, overflow: "hidden", backgroundColor: "#0E3A47" }}>
      {event.cover_image_url
        ? <Picture uri={event.cover_image_url} width={600} style={{ width: "100%", height: "100%" }} resizeMode="cover" />
        : <LinearGradient colors={["#0E7490", "#0F172A"]} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><Feather name="calendar" size={34} color="#A5F3FC" /></LinearGradient>}
      {children}
    </View>
  );
}

function DateBadge({ event, ar }: { event: OrganizerEvent; ar: boolean }) {
  const date = toDate(event.starts_at);
  if (!date) return null;
  const zone = event.timezone || "Asia/Bahrain";
  const part = (options: Intl.DateTimeFormatOptions) => { try { return date.toLocaleString(ar ? "ar-BH" : "en-GB", { ...options, timeZone: zone }); } catch { return date.toLocaleString("en-GB", options); } };
  return (
    <View style={{ position: "absolute", top: 10, [ar ? "left" : "right"]: 10, backgroundColor: "white", borderRadius: 12, paddingHorizontal: 10, paddingVertical: 6, alignItems: "center", minWidth: 52 }}>
      <Text style={{ fontSize: 11, fontWeight: "900", color: BRAND }}>{part({ month: "short" }).toUpperCase()}</Text>
      <Text style={{ fontSize: 20, fontWeight: "900", color: "#0F172A", lineHeight: 24 }}>{part({ day: "numeric" })}</Text>
    </View>
  );
}

function StatStrip({ stats, ar }: { stats?: OrganizerEventStats; ar: boolean }) {
  const s = useNativeStyles();
  const p = usePalette();
  if (!stats) return null;
  const cells = [
    { label: ar ? "الإيرادات" : "Revenue", value: money(stats.revenue, stats.currency), color: BRAND },
    { label: ar ? "مباعة" : "Sold", value: stats.ticketsSold.toLocaleString("en-US"), color: p.text },
    { label: ar ? "حضروا" : "Checked in", value: `${stats.checkedIn}${stats.guests ? ` / ${stats.guests}` : ""}`, color: GREEN },
  ];
  return (
    <View style={{ flexDirection: ar ? "row-reverse" : "row", backgroundColor: p.soft, borderRadius: 14, paddingVertical: 10 }}>
      {cells.map((cell, index) => (
        <View key={cell.label} style={{ flex: 1, alignItems: "center", gap: 2, borderLeftWidth: index && !ar ? 1 : 0, borderRightWidth: index && ar ? 1 : 0, borderColor: p.line, paddingHorizontal: 4 }}>
          <Text style={[s.muted, { fontSize: 11, lineHeight: 16, fontWeight: "800" }]}>{cell.label}</Text>
          <Text style={{ fontSize: 15, fontWeight: "900", color: cell.color }} numberOfLines={1} adjustsFontSizeToFit>{cell.value}</Text>
        </View>
      ))}
    </View>
  );
}

function EventCard({ event, phase, now, locale, onOpen }: { event: OrganizerEvent; phase: Phase; now: number; locale: AppLocale; onOpen: () => void }) {
  const s = useNativeStyles();
  const p = usePalette();
  const ar = locale === "ar";
  const venue = venueOf(event);
  const stats = event.stats;
  const attendance = stats?.guests ? Math.round((stats.checkedIn / stats.guests) * 100) : 0;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${titleOf(event, ar)}. ${ar ? "عرض التفاصيل" : "View details"}`} onPress={onOpen} style={({ pressed }) => [s.card, { padding: 12, gap: 12, opacity: pressed ? 0.85 : 1 }]}>
      <Cover event={event} aspect={2.2}>
        <DateBadge event={event} ar={ar} />
        <View style={{ position: "absolute", bottom: 10, [ar ? "right" : "left"]: 10 }}><PhaseChip phase={phase} ar={ar} /></View>
      </Cover>
      <View style={{ gap: 6, paddingHorizontal: 4 }}>
        <Text style={[s.heading, { fontSize: 18, lineHeight: 25 }, direction(locale)]} numberOfLines={2}>{titleOf(event, ar)}</Text>
        <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6 }}>
          <Feather name="clock" size={13} color={p.sub} />
          <Text style={[s.muted, { flexShrink: 1 }]} numberOfLines={1}>{nativeEventDate(event.starts_at, locale, event.timezone, true)}</Text>
        </View>
        {venue ? (
          <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6 }}>
            <Feather name="map-pin" size={13} color={p.sub} />
            <Text style={[s.muted, { flexShrink: 1 }]} numberOfLines={1}>{venue}</Text>
          </View>
        ) : null}
      </View>
      <StatStrip stats={stats} ar={ar} />
      {stats?.guests ? (
        <View style={{ gap: 5, paddingHorizontal: 4 }}>
          <View style={{ flexDirection: ar ? "row-reverse" : "row", justifyContent: "space-between" }}>
            <Text style={[s.muted, { fontSize: 12, lineHeight: 16 }]}>{ar ? "نسبة الحضور" : "Attendance"}</Text>
            <Text style={[s.muted, { fontSize: 12, lineHeight: 16, fontWeight: "800", color: GREEN }]}>{attendance}%</Text>
          </View>
          <Bar pct={attendance} color={GREEN} />
        </View>
      ) : null}
      <View style={{ flexDirection: ar ? "row-reverse" : "row", justifyContent: "space-between", alignItems: "center", paddingHorizontal: 4 }}>
        <Text style={[s.muted, { fontWeight: "800", color: phase === "live" ? "#DC2626" : p.sub }]}>{relative(event, phase, now, ar)}</Text>
        <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 4 }}>
          <Text style={{ color: BRAND, fontWeight: "900", fontSize: 14 }}>{ar ? "عرض التفاصيل" : "View details"}</Text>
          <Feather name={ar ? "chevron-left" : "chevron-right"} size={16} color={BRAND} />
        </View>
      </View>
    </Pressable>
  );
}

function Segments<T extends string>({ items, value, onChange, ar, scroll }: { items: { id: T; label: string; count?: number; icon?: keyof typeof Feather.glyphMap }[]; value: T; onChange: (id: T) => void; ar: boolean; scroll?: boolean }) {
  const p = usePalette();
  const body = items.map((item) => {
    const active = item.id === value;
    return (
      <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => onChange(item.id)}
        style={{ flex: scroll ? undefined : 1, flexDirection: ar ? "row-reverse" : "row", alignItems: "center", justifyContent: "center", gap: 6, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 12, backgroundColor: active ? (p.dark ? "#262626" : "white") : "transparent", ...(active ? { shadowColor: "#0F172A", shadowOpacity: 0.08, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 2 } : null) }}>
        {item.icon ? <Feather name={item.icon} size={14} color={active ? BRAND : p.sub} /> : null}
        <Text style={{ fontSize: 14, fontWeight: "900", color: active ? p.text : p.sub }}>{item.label}</Text>
        {item.count !== undefined ? (
          <View style={{ minWidth: 22, paddingHorizontal: 6, height: 20, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: active ? BRAND : p.track }}>
            <Text style={{ fontSize: 11, fontWeight: "900", color: active ? "white" : p.sub }}>{item.count}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  });
  const box = { flexDirection: ar ? "row-reverse" as const : "row" as const, backgroundColor: p.soft, borderRadius: 14, padding: 4, gap: 4 };
  return scroll ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={box}>{body}</ScrollView> : <View style={box}>{body}</View>;
}

function EmptyState({ icon, title, note }: { icon: keyof typeof Feather.glyphMap; title: string; note: string }) {
  const s = useNativeStyles();
  const p = usePalette();
  return (
    <View style={[s.card, { alignItems: "center", paddingVertical: 32 }]}>
      <View style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: p.brandSoft, alignItems: "center", justifyContent: "center" }}><Feather name={icon} size={24} color={BRAND} /></View>
      <Text style={[s.heading, { fontSize: 17, textAlign: "center" }]}>{title}</Text>
      <Text style={[s.muted, { textAlign: "center" }]}>{note}</Text>
    </View>
  );
}

type DetailTab = "overview" | "tables" | "attendees" | "orders" | "guest" | "info";

function EventDetails({ event, phase, now, locale, onStaff }: { event: OrganizerEvent; phase: Phase; now: number; locale: AppLocale; onStaff: (eventId: string) => void }) {
  const s = useNativeStyles();
  const p = usePalette();
  const customer = useCustomer();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [tab, setTab] = useState<DetailTab>("overview");
  const { report, error, loading, reload } = useEventReport(event.id, customer.token, locale);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [guestMessage, setGuestMessage] = useState("");
  const venue = venueOf(event);
  const closed = phase === "finished" || phase === "cancelled";
  // Events with a seat map get a Tables tab, for closing tables sold at the door.
  const [hasSeatMap, setHasSeatMap] = useState(false);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const map = await nativeRequest<{ hasMap: boolean }>(`/api/mobile/v1/organizer/events/${encodeURIComponent(event.id)}/seats`, await customer.token());
        if (live) setHasSeatMap(Boolean(map.hasMap));
      } catch { if (live) setHasSeatMap(false); }
    })();
    return () => { live = false; };
  }, [event.id, customer.token]);

  async function addGuest() {
    if (issuing) return;
    setIssuing(true); setGuestMessage("");
    try {
      await nativeRequest("/api/mobile/v1/organizer/guests", await customer.token(), { method: "POST", body: JSON.stringify({ eventId: event.id, name: guestName, email: guestEmail, phone: guestPhone }) });
      setGuestMessage(tr("Ticket created. It will appear in the customer's account with the same email.", "تم إنشاء التذكرة. ستظهر في حساب العميل عند استخدام نفس البريد الإلكتروني."));
      setGuestName(""); setGuestEmail(""); setGuestPhone("");
      void reload();
    } catch (cause) { setGuestMessage(cause instanceof Error ? cause.message : tr("Unable to issue ticket.", "تعذر إنشاء التذكرة.")); }
    finally { setIssuing(false); }
  }

  const tabs: { id: DetailTab; label: string; icon: keyof typeof Feather.glyphMap; count?: number }[] = [
    { id: "overview", label: tr("Overview", "نظرة عامة"), icon: "bar-chart-2" },
    ...(hasSeatMap ? [{ id: "tables" as const, label: tr("Tables", "الطاولات"), icon: "grid" as const }] : []),
    { id: "attendees", label: tr("Attendees", "الحضور"), icon: "users", count: report?.attendees ? report.attendeeCount ?? report.attendees.length : undefined },
    { id: "orders", label: tr("Orders", "الطلبات"), icon: "shopping-bag", count: report?.recentOrders?.length },
    { id: "guest", label: tr("Add guest", "إضافة ضيف"), icon: "user-plus" },
    { id: "info", label: tr("Event info", "معلومات"), icon: "info" },
  ];

  return (
    <ScrollView contentContainerStyle={s.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={loading && Boolean(report)} onRefresh={() => void reload()} tintColor={BRAND} colors={[BRAND]} />}>
      <Cover event={event} aspect={1.9}>
        <View style={{ position: "absolute", top: 10, [ar ? "right" : "left"]: 10 }}><PhaseChip phase={phase} ar={ar} /></View>
      </Cover>
      <View style={{ gap: 6 }}>
        <Text style={[s.title, { fontSize: 24, lineHeight: 32 }, direction(locale)]}>{titleOf(event, ar)}</Text>
        <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6 }}>
          <Feather name="clock" size={14} color={p.sub} />
          <Text style={[s.body, { flexShrink: 1 }]}>{nativeEventDate(event.starts_at, locale, event.timezone, true)}</Text>
        </View>
        {venue ? (
          <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6 }}>
            <Feather name="map-pin" size={14} color={p.sub} />
            <Text style={[s.body, { flexShrink: 1 }]}>{venue}</Text>
          </View>
        ) : null}
        <Text style={[s.muted, { fontWeight: "800", color: phase === "live" ? "#DC2626" : BRAND }, direction(locale)]}>{relative(event, phase, now, ar)}</Text>
      </View>
      <StatStrip stats={event.stats} ar={ar} />
      {!closed ? (
        <Pressable accessibilityRole="button" onPress={() => onStaff(event.id)} style={({ pressed }) => [{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, padding: 14, borderRadius: 16, backgroundColor: p.brandSoft, opacity: pressed ? 0.8 : 1 }]}>
          <View style={{ width: 38, height: 38, borderRadius: 19, backgroundColor: BRAND, alignItems: "center", justifyContent: "center" }}><Feather name="maximize" size={18} color="white" /></View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontWeight: "900", color: p.text, fontSize: 15 }}>{tr("Open door scanner", "فتح ماسح الدخول")}</Text>
            <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{tr("Scan tickets for this event, no code needed", "امسح تذاكر هذه الفعالية بدون رمز")}</Text>
          </View>
          <Feather name={ar ? "chevron-left" : "chevron-right"} size={18} color={BRAND} />
        </Pressable>
      ) : null}

      <Segments scroll items={tabs} value={tab} onChange={setTab} ar={ar} />

      {tab === "tables" ? (
        <OrganizerTables eventId={event.id} token={customer.token} locale={locale} closedEvent={closed} />
      ) : tab === "info" ? (
        <View style={s.card}>
          <Text style={[s.heading, { fontSize: 16 }, direction(locale)]}>{tr("Date and time", "التاريخ والوقت")}</Text>
          <Text style={[s.body, direction(locale)]}>{nativeEventDate(event.starts_at, locale, event.timezone, true)}{event.ends_at ? ` – ${nativeEventDate(event.ends_at, locale, event.timezone, true)}` : ""}</Text>
          {venue ? <><Text style={[s.heading, { fontSize: 16 }, direction(locale)]}>{tr("Location", "الموقع")}</Text><Text style={[s.body, direction(locale)]}>{venue}</Text></> : null}
          <Text style={[s.heading, { fontSize: 16 }, direction(locale)]}>{tr("About the event", "عن الفعالية")}</Text>
          <Text style={[s.body, direction(locale)]}>{(ar && event.settings?.localized?.description?.ar) || event.description || event.short_description || tr("No description provided.", "لا يوجد وصف.")}</Text>
          <Text style={[s.muted, direction(locale)]}>{tr("To change event details, contact the iTicket team.", "لتعديل تفاصيل الفعالية، تواصل مع فريق iTicket.")}</Text>
        </View>
      ) : tab === "guest" ? (
        <View style={s.card}>
          <Text style={[s.heading, { fontSize: 17 }, direction(locale)]}>{tr("Add a guest", "إضافة ضيف")}</Text>
          {closed ? (
            <Text style={[s.body, direction(locale)]}>{tr("This event has finished, so new guests can't be added.", "انتهت هذه الفعالية، لذلك لا يمكن إضافة ضيوف جدد.")}</Text>
          ) : (<>
            <Text style={[s.muted, direction(locale)]}>{tr("Issue a free ticket. Use the guest's account email so it appears in their My Tickets.", "أصدر تذكرة مجانية. استخدم بريد حساب الضيف لتظهر التذكرة في حسابه.")}</Text>
            <NativeField locale={locale} label={tr("Name", "الاسم")} value={guestName} onChangeText={setGuestName} />
            <NativeField locale={locale} label={tr("Email", "البريد الإلكتروني")} value={guestEmail} onChangeText={setGuestEmail} keyboardType="email-address" autoCapitalize="none" />
            <NativeField locale={locale} label={tr("Mobile number", "رقم الهاتف")} value={guestPhone} onChangeText={setGuestPhone} keyboardType="phone-pad" />
            <NativeButton title={tr("Add guest and issue ticket", "إضافة الضيف وإنشاء التذكرة")} busy={issuing} disabled={!guestName.trim() || !guestEmail.trim() || !guestPhone.trim()} onPress={() => void addGuest()} />
            {guestMessage ? <Text accessibilityLiveRegion="polite" style={[s.body, direction(locale)]}>{guestMessage}</Text> : null}
          </>)}
        </View>
      ) : error && !report ? (
        <View style={s.card}>
          <Text accessibilityRole="alert" style={s.error}>{error}</Text>
          <NativeButton title={tr("Retry", "إعادة المحاولة")} onPress={() => void reload()} />
        </View>
      ) : !report ? (
        <ReportLoading locale={locale} />
      ) : tab === "overview" ? (
        <ReportOverview report={report} eventId={event.id} token={customer.token} locale={locale} />
      ) : tab === "attendees" ? (
        <AttendeesList report={report} locale={locale} />
      ) : (
        <OrdersList report={report} locale={locale} />
      )}
    </ScrollView>
  );
}

export function NativeOrganizerScreen({ locale, onBack, onStaff, initialEventId = null }: { locale: AppLocale; onBack: () => void; onStaff: (eventId: string) => void; initialEventId?: string | null }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  // Coming back from the door scanner reopens the same event.
  const [selectedId, setSelectedId] = useState<string | null>(initialEventId);
  const [tab, setTab] = useState<"upcoming" | "finished" | null>(null);
  const [query, setQuery] = useState("");
  const [now, setNow] = useState(Date.now());

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setBusy(true);
    setError("");
    try {
      const token = await customer.token();
      const summary = await customerSummary(token);
      if (!hasOrganizerAccess(summary)) throw Error(ar ? "هذا الحساب غير مسجل كمنظم." : "This account does not have organiser access.");
      setData(await nativeRequest<Overview>("/api/mobile/v1/organizer/overview", token));
      setNow(Date.now());
    } catch (cause) {
      if (!quiet) setData(null);
      setError(cause instanceof Error ? cause.message : ar ? "تعذر تحميل لوحة التحكم." : "Unable to load dashboard.");
    } finally { setBusy(false); setRefreshing(false); }
  }, [customer.token, ar]);
  useEffect(() => { void load(); }, [load]);

  // Android back button closes the event first, then leaves the dashboard.
  useEffect(() => {
    if (!selectedId) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setSelectedId(null); return true; });
    return () => sub.remove();
  }, [selectedId]);

  const groups = useMemo(() => {
    const upcoming: { event: OrganizerEvent; phase: Phase }[] = [];
    const finished: { event: OrganizerEvent; phase: Phase }[] = [];
    for (const event of data?.events ?? []) {
      const phase = phaseOf(event, now);
      (phase === "finished" || phase === "cancelled" ? finished : upcoming).push({ event, phase });
    }
    const time = (event: OrganizerEvent) => toDate(event.starts_at)?.getTime() ?? 0;
    upcoming.sort((a, b) => (a.phase === "live" ? -1 : 0) - (b.phase === "live" ? -1 : 0) || time(a.event) - time(b.event));
    finished.sort((a, b) => time(b.event) - time(a.event));
    return { upcoming, finished };
  }, [data, now]);

  const activeTab = tab ?? (groups.upcoming.length || !groups.finished.length ? "upcoming" : "finished");
  const q = query.trim().toLowerCase();
  const list = groups[activeTab].filter(({ event }) => !q || `${event.title} ${event.settings?.localized?.title?.ar ?? ""} ${venueOf(event)}`.toLowerCase().includes(q));
  const selected = selectedId ? [...groups.upcoming, ...groups.finished].find((row) => row.event.id === selectedId) : undefined;
  const liveCount = groups.upcoming.filter((row) => row.phase === "live").length;

  return (
    <View style={s.root}>
      <View style={s.header}>
        <NativeButton secondary title={selected ? tr("All events", "كل الفعاليات") : tr("Back", "العودة")} onPress={() => selected ? setSelectedId(null) : onBack()} />
        <Text style={s.heading}>{selected ? tr("Event", "الفعالية") : tr("Dashboard", "لوحة التحكم")}</Text>
      </View>
      {selected ? <EventDetails key={selected.event.id} event={selected.event} phase={selected.phase} now={now} locale={locale} onStaff={onStaff} /> : null}
      {/* The list stays mounted while an event is open, so Back returns to the same place. */}
      <ScrollView style={selected ? { display: "none" } : null} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(true); }} tintColor={BRAND} colors={[BRAND]} />}>
        {busy ? <View style={{ paddingVertical: 40 }}><ActivityIndicator color={BRAND} accessibilityLabel={tr("Loading dashboard", "جار التحميل")} /></View> : null}
        {error ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>{error}</Text>
            <NativeButton title={tr("Retry", "إعادة المحاولة")} onPress={() => void load()} />
          </View>
        ) : null}
        {data && !busy ? (
          <>
            <LinearGradient colors={["#0E7490", "#0B1F33"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ borderRadius: 24, padding: 20, gap: 6 }}>
              <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8 }}>
                <Feather name="briefcase" size={14} color="#A5F3FC" />
                <Text style={{ color: "#CFFAFE", fontSize: 12, fontWeight: "900" }}>{tr("ORGANIZER DASHBOARD", "لوحة تحكم المنظم")}</Text>
              </View>
              <Text style={[{ color: "white", fontSize: 26, lineHeight: 34, fontWeight: "900" }, direction(locale)]}>{data.company}</Text>
              <Text style={[{ color: "#E2E8F0", fontSize: 14, lineHeight: 22 }, direction(locale)]}>
                {liveCount
                  ? tr(`${liveCount} event live now · ${groups.upcoming.length - liveCount} upcoming · ${groups.finished.length} past`, `${liveCount} مباشرة الآن · ${groups.upcoming.length - liveCount} قادمة · ${groups.finished.length} سابقة`)
                  : tr(`${groups.upcoming.length} upcoming · ${groups.finished.length} past`, `${groups.upcoming.length} قادمة · ${groups.finished.length} سابقة`)}
              </Text>
            </LinearGradient>
            <OrganizerTotals totals={data.totals} eventCount={data.eventCount} locale={locale} />

            <Text style={[s.heading, direction(locale)]}>{tr("Your events", "فعالياتك")}</Text>
            <Segments ar={ar} value={activeTab} onChange={(id) => setTab(id)} items={[
              { id: "upcoming", label: tr("Upcoming events", "الفعاليات القادمة"), count: groups.upcoming.length },
              { id: "finished", label: tr("Past events", "الفعاليات السابقة"), count: groups.finished.length },
            ]} />
            {groups[activeTab].length > 3 ? <SearchBox value={query} onChange={setQuery} placeholder={tr("Search events", "ابحث في الفعاليات")} locale={locale} /> : null}

            {list.map(({ event, phase }) => (
              <EventCard key={event.id} event={event} phase={phase} now={now} locale={locale} onOpen={() => setSelectedId(event.id)} />
            ))}
            {!groups[activeTab].length ? (
              activeTab === "upcoming"
                ? <EmptyState icon="calendar" title={tr("No upcoming events", "لا توجد فعاليات قادمة")} note={tr("New events will show here as soon as they are set up.", "ستظهر الفعاليات الجديدة هنا فور إعدادها.")} />
                : <EmptyState icon="archive" title={tr("No past events yet", "لا توجد فعاليات سابقة")} note={tr("After an event ends, its final report stays here.", "بعد انتهاء الفعالية يبقى تقريرها النهائي هنا.")} />
            ) : !list.length ? <Text style={[s.muted, { textAlign: "center" }]}>{tr("No events match your search.", "لا توجد فعاليات مطابقة.")}</Text> : null}
            {data.eventCount > data.events.length ? <Text style={[s.muted, { textAlign: "center" }]}>{tr("Showing the latest 50 events.", "نعرض أحدث ٥٠ فعالية.")}</Text> : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
