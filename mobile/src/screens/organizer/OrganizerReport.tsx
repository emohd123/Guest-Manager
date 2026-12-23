import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { nativeRequest } from "../../api/nativeCustomer";
import type { AppLocale } from "../../features/nativeMarketplace";
import { useAppAppearance } from "../../features/appAppearance";
import { Text, TextInput } from "../../ui/typography";
import { direction, NativeButton, useNativeStyles } from "../../ui/native-kit";

export type OrganizerEventStats = { revenue: number; ticketsSold: number; orders: number; checkedIn: number; guests: number; currency: string };

export type Attendee = { name: string; email: string; ticketType: string; orderNumber: string; checkedIn: boolean; checkedInAt: string | null; code: string };
export type RecentOrder = { orderNumber: string; buyer: string; email: string; status: string; quantity: number; tickets: string; total: number; currency: string; paymentMethod: string; at: string };

export type Report = {
  summary: {
    currency: string; revenue: number; discounts: number; fees: number; refunded: number; averageOrder: number;
    ordersCompleted: number; ordersPending: number; ordersCancelled: number; ordersRefunded: number;
    ticketsSold: number; ticketsIssued: number; capacity: number; sellThrough: number;
    guests: number; checkedIn: number; notArrived: number; noShows: number; attendanceRate: number; scans: number; invalidScans: number;
  };
  byTicketType: { id: string; name: string; price: number; capacity: number | null; sold: number; revenue: number; checkedIn: number; arrivedPct: number }[];
  byPaymentMethod: { label: string; orders: number; amount: number }[];
  salesByDay: { day: string; orders: number; tickets: number; revenue: number }[];
  /** Added Dec 2026; older servers leave these out. */
  attendees?: Attendee[];
  attendeeCount?: number;
  recentOrders?: RecentOrder[];
};

export const BRAND = "#0891B2";
export const GREEN = "#16A34A";
const PAYMENT_AR: Record<string, string> = { "BENEFIT debit card": "بطاقة بنفت", "Visa / Mastercard": "فيزا / ماستركارد", "Free ticket": "تذكرة مجانية", "Card (Stripe)": "بطاقة", "Manual / cash": "يدوي / نقداً" };
const STATUS_AR: Record<string, string> = { completed: "مدفوع", pending: "قيد الانتظار", cancelled: "ملغى", refunded: "مسترد", failed: "فشل" };

/** Amounts are stored in hundredths, like the website. */
export function money(hundredths: number, currency = "BHD") {
  const digits = ["BHD", "KWD", "OMR", "JOD"].includes(currency.toUpperCase()) ? 3 : 2;
  return `${currency} ${(hundredths / 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

export function shortTime(value: string | null | undefined, locale: AppLocale) {
  if (!value) return "";
  const date = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(value) ? value : `${value}Z`);
  if (!Number.isFinite(date.getTime())) return "";
  return date.toLocaleString(locale === "ar" ? "ar-BH" : "en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Bahrain" });
}

/** Colours that follow the app's light or dark mode. */
export function usePalette() {
  const dark = useAppAppearance().dark;
  return {
    dark,
    soft: dark ? "#1A1A1A" : "#F1F5F9",
    line: dark ? "#292929" : "#E2E8F0",
    track: dark ? "#2A2A2A" : "#E2E8F0",
    text: dark ? "#F1F5F9" : "#0F172A",
    sub: dark ? "#A4B4CB" : "#64748B",
    brandSoft: dark ? "#0B3440" : "#E0F7FC",
    greenSoft: dark ? "#0D2E1A" : "#DCFCE7",
    amberSoft: dark ? "#3A2A0A" : "#FEF3C7",
    redSoft: dark ? "#3A1212" : "#FEE2E2",
  };
}

export function Chip({ label, color, background, icon }: { label: string; color: string; background: string; icon?: keyof typeof Feather.glyphMap }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, alignSelf: "flex-start", backgroundColor: background, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 }}>
      {icon ? <Feather name={icon} size={12} color={color} /> : null}
      <Text style={{ color, fontSize: 12, fontWeight: "800" }}>{label}</Text>
    </View>
  );
}

function Tile({ label, value, note, accent, icon }: { label: string; value: string; note?: string; accent?: string; icon?: keyof typeof Feather.glyphMap }) {
  const s = useNativeStyles();
  const p = usePalette();
  return (
    <View style={[s.card, { flexBasis: "47%", flexGrow: 1, padding: 14, gap: 4 }]}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
        {icon ? <Feather name={icon} size={13} color={accent ?? p.sub} /> : null}
        <Text style={[s.muted, { fontSize: 12, fontWeight: "800" }]}>{label}</Text>
      </View>
      <Text style={[s.heading, { fontSize: 20 }, accent ? { color: accent } : null]} numberOfLines={1} adjustsFontSizeToFit>{value}</Text>
      {note ? <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{note}</Text> : null}
    </View>
  );
}

export function Bar({ pct, color = BRAND }: { pct: number; color?: string }) {
  const p = usePalette();
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: p.track, overflow: "hidden" }}>
      <View style={{ height: 6, width: `${Math.max(0, Math.min(pct, 100))}%`, backgroundColor: color, borderRadius: 6 }} />
    </View>
  );
}

/** Totals across all of the client's events, shown above the events list. */
export function OrganizerTotals({ totals, eventCount, locale }: { totals?: OrganizerEventStats; eventCount: number; locale: AppLocale }) {
  const ar = locale === "ar";
  if (!totals) return null;
  return (
    <View style={{ flexDirection: ar ? "row-reverse" : "row", flexWrap: "wrap", gap: 10 }}>
      <Tile icon="calendar" label={ar ? "الفعاليات" : "Events"} value={String(eventCount)} />
      <Tile icon="trending-up" label={ar ? "إجمالي الإيرادات" : "Total revenue"} value={money(totals.revenue, totals.currency)} accent={BRAND} />
      <Tile icon="tag" label={ar ? "التذاكر المباعة" : "Tickets sold"} value={totals.ticketsSold.toLocaleString("en-US")} note={ar ? `${totals.orders} طلب مدفوع` : `${totals.orders} paid orders`} />
      <Tile icon="user-check" label={ar ? "تم تسجيل الدخول" : "Checked in"} value={totals.checkedIn.toLocaleString("en-US")} note={ar ? `من ${totals.guests} ضيف` : `of ${totals.guests} guests`} accent={GREEN} />
    </View>
  );
}

/** Loads one event's report (numbers, attendees and orders) for the details screen. */
export function useEventReport(eventId: string, token: () => Promise<string>, locale: AppLocale) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const load = useCallback(async () => {
    setLoading(true); setError("");
    try {
      setReport(await nativeRequest<Report>(`/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/report`, await token()));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : locale === "ar" ? "تعذر تحميل التقرير." : "Unable to load the report.");
    } finally { setLoading(false); }
  }, [eventId, token, locale]);
  useEffect(() => { setReport(null); void load(); }, [load]);
  return { report, error, loading, reload: load };
}

/** Sales, check-in and payment numbers for one event, with the Excel download. */
export function ReportOverview({ report, eventId, token, locale }: { report: Report; eventId: string; token: () => Promise<string>; locale: AppLocale }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");
  const r = report.summary;
  const m = (value: number) => money(value, r.currency);
  const rowDir = { flexDirection: ar ? "row-reverse" as const : "row" as const, justifyContent: "space-between" as const, gap: 10 };

  async function download() {
    setDownloading(true); setError("");
    try {
      const { url } = await nativeRequest<{ url: string }>(`/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/report/export-link`, await token(), { method: "POST" });
      await Linking.openURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("Download failed.", "تعذر التنزيل."));
    } finally { setDownloading(false); }
  }

  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: ar ? "row-reverse" : "row", flexWrap: "wrap", gap: 10 }}>
        <Tile icon="trending-up" label={tr("Revenue", "الإيرادات")} value={m(r.revenue)} accent={BRAND} note={r.discounts ? tr(`${m(r.discounts)} discounts`, `خصومات ${m(r.discounts)}`) : tr(`Avg order ${m(r.averageOrder)}`, `متوسط الطلب ${m(r.averageOrder)}`)} />
        <Tile icon="tag" label={tr("Tickets sold", "التذاكر المباعة")} value={r.capacity ? `${r.ticketsSold} / ${r.capacity}` : String(r.ticketsSold)} note={r.capacity ? tr(`${r.sellThrough}% sold`, `تم بيع ${r.sellThrough}%`) : tr(`${r.ticketsIssued} tickets issued`, `${r.ticketsIssued} تذكرة صادرة`)} />
        <Tile icon="shopping-bag" label={tr("Paid orders", "الطلبات المدفوعة")} value={String(r.ordersCompleted)} note={[r.ordersPending ? tr(`${r.ordersPending} pending`, `${r.ordersPending} قيد الانتظار`) : "", r.ordersCancelled ? tr(`${r.ordersCancelled} cancelled`, `${r.ordersCancelled} ملغى`) : ""].filter(Boolean).join(" · ") || undefined} />
        <Tile icon="user-check" label={tr("Checked in", "تم تسجيل الدخول")} value={String(r.checkedIn)} note={tr(`${r.attendanceRate}% attendance`, `نسبة الحضور ${r.attendanceRate}%`)} accent={GREEN} />
        <Tile icon="clock" label={tr("Not arrived yet", "لم يصلوا بعد")} value={String(r.notArrived)} note={r.noShows ? tr(`${r.noShows} no-shows`, `${r.noShows} لم يحضر`) : undefined} />
        <Tile icon="maximize" label={tr("Door scans", "عمليات المسح")} value={String(r.scans)} note={r.invalidScans ? tr(`${r.invalidScans} rejected`, `${r.invalidScans} مرفوض`) : undefined} />
      </View>

      <View style={[s.card, { gap: 8 }]}>
        <View style={rowDir}>
          <Text style={[s.heading, { fontSize: 16 }]}>{tr("Attendance", "الحضور")}</Text>
          <Text style={[s.heading, { fontSize: 16, color: GREEN }]}>{r.attendanceRate}%</Text>
        </View>
        <Bar pct={r.attendanceRate} color={GREEN} />
        {r.capacity ? (<>
          <View style={[rowDir, { marginTop: 6 }]}>
            <Text style={[s.heading, { fontSize: 16 }]}>{tr("Tickets sold", "نسبة البيع")}</Text>
            <Text style={[s.heading, { fontSize: 16, color: BRAND }]}>{r.sellThrough}%</Text>
          </View>
          <Bar pct={r.sellThrough} />
        </>) : null}
      </View>

      <NativeButton title={tr("Download full report (Excel)", "تنزيل التقرير الكامل (Excel)")} busy={downloading} onPress={() => void download()} />
      <Text style={[s.muted, direction(locale)]}>{tr("Includes orders and payments, tickets, guest list and check-in log.", "يشمل الطلبات والمدفوعات والتذاكر وقائمة الضيوف وسجل الدخول.")}</Text>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}

      <View style={s.card}>
        <Text style={[s.heading, direction(locale)]}>{tr("Sales by ticket type", "المبيعات حسب نوع التذكرة")}</Text>
        {report.byTicketType.length === 0 ? <Text style={s.muted}>{tr("No ticket types yet.", "لا توجد أنواع تذاكر بعد.")}</Text> : null}
        {report.byTicketType.map((row) => (
          <View key={row.id} style={{ gap: 6 }}>
            <View style={rowDir}>
              <Text style={[s.body, { fontWeight: "800", flexShrink: 1 }]}>{row.name}</Text>
              <Text style={[s.body, { fontWeight: "800" }]}>{m(row.revenue)}</Text>
            </View>
            <Bar pct={row.capacity ? (row.sold / row.capacity) * 100 : 0} />
            <Text style={[s.muted, direction(locale)]}>
              {tr(`${row.sold}${row.capacity ? ` of ${row.capacity}` : ""} sold · ${m(row.price)} each · ${row.checkedIn} checked in`, `تم بيع ${row.sold}${row.capacity ? ` من ${row.capacity}` : ""} · ${m(row.price)} للتذكرة · ${row.checkedIn} حضور`)}
            </Text>
          </View>
        ))}
      </View>

      <View style={s.card}>
        <Text style={[s.heading, direction(locale)]}>{tr("Payments", "المدفوعات")}</Text>
        {report.byPaymentMethod.length === 0 ? <Text style={s.muted}>{tr("No payments yet.", "لا توجد مدفوعات بعد.")}</Text> : null}
        {report.byPaymentMethod.map((row) => (
          <View key={row.label} style={{ gap: 6 }}>
            <View style={rowDir}>
              <Text style={[s.body, { fontWeight: "800", flexShrink: 1 }]}>{ar ? PAYMENT_AR[row.label] ?? row.label : row.label}</Text>
              <Text style={[s.body, { fontWeight: "800" }]}>{m(row.amount)}</Text>
            </View>
            <Bar pct={r.revenue > 0 ? (row.amount / r.revenue) * 100 : 0} color="#6366F1" />
            <Text style={[s.muted, direction(locale)]}>{tr(`${row.orders} orders`, `${row.orders} طلب`)}</Text>
          </View>
        ))}
        <Text style={[s.muted, direction(locale)]}>{tr(`Service fees ${m(r.fees)} · Refunded ${m(r.refunded)}`, `رسوم الخدمة ${m(r.fees)} · المسترد ${m(r.refunded)}`)}</Text>
      </View>

      {report.salesByDay.length ? (
        <View style={s.card}>
          <Text style={[s.heading, direction(locale)]}>{tr("Sales by day", "المبيعات اليومية")}</Text>
          {report.salesByDay.slice(-10).map((row) => {
            const max = Math.max(...report.salesByDay.map((day) => day.revenue), 1);
            return (
              <View key={row.day} style={{ gap: 4 }}>
                <View style={rowDir}>
                  <Text style={s.muted}>{row.day}</Text>
                  <Text style={[s.muted, { fontWeight: "800" }]}>{tr(`${row.tickets} tickets · ${m(row.revenue)}`, `${row.tickets} تذكرة · ${m(row.revenue)}`)}</Text>
                </View>
                <Bar pct={(row.revenue / max) * 100} color="#0EA5E9" />
              </View>
            );
          })}
        </View>
      ) : null}
    </View>
  );
}

export function SearchBox({ value, onChange, placeholder, locale }: { value: string; onChange: (value: string) => void; placeholder: string; locale: AppLocale }) {
  const s = useNativeStyles();
  const p = usePalette();
  return (
    <View style={[s.input, { flexDirection: locale === "ar" ? "row-reverse" : "row", alignItems: "center", gap: 8, paddingVertical: 0 }]}>
      <Feather name="search" size={16} color={p.sub} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor="#7E8EA7" autoCapitalize="none" autoCorrect={false} accessibilityLabel={placeholder} style={[{ flex: 1, color: p.text, fontSize: 14, minHeight: 46 }, direction(locale)]} />
      {value ? <Pressable accessibilityRole="button" accessibilityLabel={locale === "ar" ? "مسح" : "Clear"} onPress={() => onChange("")} hitSlop={10}><Feather name="x-circle" size={16} color={p.sub} /></Pressable> : null}
    </View>
  );
}

export function FilterPills<T extends string>({ options, value, onChange, locale }: { options: { id: T; label: string }[]; value: T; onChange: (id: T) => void; locale: AppLocale }) {
  const p = usePalette();
  return (
    <View style={{ flexDirection: locale === "ar" ? "row-reverse" : "row", flexWrap: "wrap", gap: 8 }}>
      {options.map((option) => {
        const active = option.id === value;
        return (
          <Pressable key={option.id} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => onChange(option.id)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999, backgroundColor: active ? BRAND : p.soft, borderWidth: 1, borderColor: active ? BRAND : p.line }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: active ? "white" : p.text }}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

function Initials({ name, done }: { name: string; done: boolean }) {
  const p = usePalette();
  const letters = name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] ?? "").join("").toUpperCase() || "?";
  return (
    <View style={{ width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center", backgroundColor: done ? p.greenSoft : p.brandSoft }}>
      <Text style={{ fontWeight: "900", fontSize: 14, color: done ? GREEN : BRAND }}>{letters}</Text>
    </View>
  );
}

const PAGE = 60;

/** Searchable list of everyone holding a ticket, with check-in status. */
export function AttendeesList({ report, locale }: { report: Report; locale: AppLocale }) {
  const s = useNativeStyles();
  const p = usePalette();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "in" | "out">("all");
  const [shown, setShown] = useState(PAGE);
  const all = useMemo(() => report.attendees ?? [], [report.attendees]);
  const inCount = all.filter((row) => row.checkedIn).length;
  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return all.filter((row) => (filter === "all" || (filter === "in") === row.checkedIn) && (!q || `${row.name} ${row.email} ${row.orderNumber} ${row.code} ${row.ticketType}`.toLowerCase().includes(q)));
  }, [all, query, filter]);
  useEffect(() => setShown(PAGE), [query, filter]);

  if (!report.attendees) return <View style={s.card}><Text style={s.body}>{tr("The attendee list will appear here shortly. Pull down to refresh.", "ستظهر قائمة الحضور هنا قريباً. اسحب للأسفل للتحديث.")}</Text></View>;
  return (
    <View style={{ gap: 12 }}>
      <SearchBox value={query} onChange={setQuery} placeholder={tr("Search name, email, order or ticket", "ابحث بالاسم أو البريد أو الطلب أو التذكرة")} locale={locale} />
      <FilterPills locale={locale} value={filter} onChange={setFilter} options={[
        { id: "all", label: tr(`All ${all.length}`, `الكل ${all.length}`) },
        { id: "in", label: tr(`Checked in ${inCount}`, `حضروا ${inCount}`) },
        { id: "out", label: tr(`Not arrived ${all.length - inCount}`, `لم يصلوا ${all.length - inCount}`) },
      ]} />
      <View style={[s.card, { padding: 0, gap: 0, overflow: "hidden" }]}>
        {rows.length === 0 ? <Text style={[s.muted, { padding: 18 }]}>{all.length ? tr("No one matches your search.", "لا توجد نتائج مطابقة.") : tr("No tickets issued yet.", "لم تصدر أي تذاكر بعد.")}</Text> : null}
        {rows.slice(0, shown).map((row, index) => (
          <View key={`${row.code}-${index}`} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 12, borderTopWidth: index ? 1 : 0, borderColor: p.line }}>
            <Initials name={row.name || row.email} done={row.checkedIn} />
            <View style={{ flex: 1, gap: 1 }}>
              <Text style={[s.body, { fontWeight: "800", color: p.text, lineHeight: 21 }, direction(locale)]} numberOfLines={1}>{row.name || tr("Guest", "ضيف")}</Text>
              <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }, direction(locale)]} numberOfLines={1}>{[row.ticketType, row.orderNumber ? `#${row.orderNumber}` : ""].filter(Boolean).join(" · ")}</Text>
              {row.email ? <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }, direction(locale)]} numberOfLines={1}>{row.email}</Text> : null}
            </View>
            {row.checkedIn
              ? <View style={{ alignItems: ar ? "flex-start" : "flex-end", gap: 2 }}><Chip icon="check" label={tr("In", "حضر")} color={GREEN} background={p.greenSoft} />{row.checkedInAt ? <Text style={[s.muted, { fontSize: 11, lineHeight: 15 }]}>{shortTime(row.checkedInAt, locale)}</Text> : null}</View>
              : <Chip label={tr("Not yet", "لم يصل")} color={p.sub} background={p.soft} />}
          </View>
        ))}
      </View>
      {rows.length > shown ? <NativeButton secondary title={tr(`Show more (${rows.length - shown} left)`, `عرض المزيد (${rows.length - shown})`)} onPress={() => setShown((value) => value + PAGE)} /> : null}
      {(report.attendeeCount ?? 0) > all.length ? <Text style={s.muted}>{tr(`Showing the first ${all.length}. Download the Excel report for the full list.`, `نعرض أول ${all.length}. نزّل تقرير Excel للقائمة الكاملة.`)}</Text> : null}
    </View>
  );
}

/** The latest orders with buyer, tickets, amount and payment status. */
export function OrdersList({ report, locale }: { report: Report; locale: AppLocale }) {
  const s = useNativeStyles();
  const p = usePalette();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [filter, setFilter] = useState<"all" | "completed" | "other">("all");
  const [shown, setShown] = useState(30);
  const all = report.recentOrders ?? [];
  const rows = all.filter((row) => filter === "all" || (filter === "completed") === (row.status === "completed"));
  if (!report.recentOrders) return <View style={s.card}><Text style={s.body}>{tr("Orders will appear here shortly. Pull down to refresh.", "ستظهر الطلبات هنا قريباً. اسحب للأسفل للتحديث.")}</Text></View>;
  const statusColor = (status: string) => status === "completed" ? { color: GREEN, background: p.greenSoft } : status === "pending" ? { color: "#B45309", background: p.amberSoft } : { color: "#DC2626", background: p.redSoft };
  const paid = all.filter((row) => row.status === "completed").length;
  return (
    <View style={{ gap: 12 }}>
      <FilterPills locale={locale} value={filter} onChange={setFilter} options={[
        { id: "all", label: tr(`All ${all.length}`, `الكل ${all.length}`) },
        { id: "completed", label: tr(`Paid ${paid}`, `مدفوع ${paid}`) },
        { id: "other", label: tr(`Pending / cancelled ${all.length - paid}`, `أخرى ${all.length - paid}`) },
      ]} />
      <View style={[s.card, { padding: 0, gap: 0, overflow: "hidden" }]}>
        {rows.length === 0 ? <Text style={[s.muted, { padding: 18 }]}>{tr("No orders yet.", "لا توجد طلبات بعد.")}</Text> : null}
        {rows.slice(0, shown).map((row, index) => {
          const tone = statusColor(row.status);
          return (
            <View key={`${row.orderNumber}-${index}`} style={{ paddingHorizontal: 14, paddingVertical: 12, gap: 4, borderTopWidth: index ? 1 : 0, borderColor: p.line }}>
              <View style={{ flexDirection: ar ? "row-reverse" : "row", justifyContent: "space-between", gap: 10 }}>
                <Text style={[s.body, { fontWeight: "800", color: p.text, flexShrink: 1, lineHeight: 21 }]} numberOfLines={1}>{row.buyer || row.email || tr("Customer", "عميل")}</Text>
                <Text style={[s.body, { fontWeight: "900", color: p.text, lineHeight: 21 }]}>{money(row.total, row.currency)}</Text>
              </View>
              <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }, direction(locale)]} numberOfLines={2}>{row.tickets || tr(`${row.quantity} tickets`, `${row.quantity} تذكرة`)}</Text>
              <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <Chip label={ar ? STATUS_AR[row.status] ?? row.status : row.status.charAt(0).toUpperCase() + row.status.slice(1)} color={tone.color} background={tone.background} />
                <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{[`#${row.orderNumber}`, ar ? PAYMENT_AR[row.paymentMethod] ?? row.paymentMethod : row.paymentMethod, shortTime(row.at, locale)].filter(Boolean).join(" · ")}</Text>
              </View>
            </View>
          );
        })}
      </View>
      {rows.length > shown ? <NativeButton secondary title={tr("Show more", "عرض المزيد")} onPress={() => setShown((value) => value + 30)} /> : null}
      {all.length >= 100 ? <Text style={s.muted}>{tr("Showing the latest 100 orders. Download the Excel report for all orders.", "نعرض آخر ١٠٠ طلب. نزّل تقرير Excel لكل الطلبات.")}</Text> : null}
    </View>
  );
}

export function ReportLoading({ locale }: { locale: AppLocale }) {
  return <View style={{ paddingVertical: 30 }}><ActivityIndicator color={BRAND} accessibilityLabel={locale === "ar" ? "جار تحميل التقرير" : "Loading report"} /></View>;
}
