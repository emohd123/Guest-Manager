import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, View } from "react-native";
import { nativeRequest } from "../../api/nativeCustomer";
import type { AppLocale } from "../../features/nativeMarketplace";
import { Text } from "../../ui/typography";
import { direction, NativeButton, useNativeStyles } from "../../ui/native-kit";

export type OrganizerEventStats = { revenue: number; ticketsSold: number; orders: number; checkedIn: number; guests: number; currency: string };

type Report = {
  summary: {
    currency: string; revenue: number; discounts: number; fees: number; refunded: number; averageOrder: number;
    ordersCompleted: number; ordersPending: number; ordersCancelled: number; ordersRefunded: number;
    ticketsSold: number; ticketsIssued: number; capacity: number; sellThrough: number;
    guests: number; checkedIn: number; notArrived: number; noShows: number; attendanceRate: number; scans: number; invalidScans: number;
  };
  byTicketType: { id: string; name: string; price: number; capacity: number | null; sold: number; revenue: number; checkedIn: number; arrivedPct: number }[];
  byPaymentMethod: { label: string; orders: number; amount: number }[];
  salesByDay: { day: string; orders: number; tickets: number; revenue: number }[];
};

const PAYMENT_AR: Record<string, string> = { "BENEFIT debit card": "بطاقة بنفت", "Visa / Mastercard": "فيزا / ماستركارد", "Free ticket": "تذكرة مجانية", "Card (Stripe)": "بطاقة" };

/** Amounts are stored in hundredths, like the website. */
export function money(hundredths: number, currency = "BHD") {
  const digits = ["BHD", "KWD", "OMR", "JOD"].includes(currency.toUpperCase()) ? 3 : 2;
  return `${currency} ${(hundredths / 100).toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
}

function Tile({ label, value, note, accent }: { label: string; value: string; note?: string; accent?: string }) {
  const s = useNativeStyles();
  return (
    <View style={[s.card, { flexBasis: "47%", flexGrow: 1, padding: 14, gap: 4 }]}>
      <Text style={[s.muted, { fontSize: 12, fontWeight: "800" }]}>{label}</Text>
      <Text style={[s.heading, { fontSize: 21 }, accent ? { color: accent } : null]}>{value}</Text>
      {note ? <Text style={[s.muted, { fontSize: 12, lineHeight: 18 }]}>{note}</Text> : null}
    </View>
  );
}

function Bar({ pct, color = "#0891B2" }: { pct: number; color?: string }) {
  return (
    <View style={{ height: 6, borderRadius: 6, backgroundColor: "#E2E8F040", overflow: "hidden" }}>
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
      <Tile label={ar ? "الفعاليات" : "Events"} value={String(eventCount)} />
      <Tile label={ar ? "إجمالي الإيرادات" : "Total revenue"} value={money(totals.revenue, totals.currency)} accent="#0891B2" />
      <Tile label={ar ? "التذاكر المباعة" : "Tickets sold"} value={totals.ticketsSold.toLocaleString("en-US")} note={ar ? `${totals.orders} طلب مدفوع` : `${totals.orders} paid orders`} />
      <Tile label={ar ? "تم تسجيل الدخول" : "Checked in"} value={totals.checkedIn.toLocaleString("en-US")} note={ar ? `من ${totals.guests} ضيف` : `of ${totals.guests} guests`} accent="#16A34A" />
    </View>
  );
}

/** One-line numbers under each event in the list. */
export function OrganizerEventLine({ stats, locale }: { stats?: OrganizerEventStats; locale: AppLocale }) {
  const s = useNativeStyles();
  if (!stats) return null;
  const ar = locale === "ar";
  return (
    <Text style={[s.body, direction(locale), { fontWeight: "700" }]}>
      {ar
        ? `${money(stats.revenue, stats.currency)} · ${stats.ticketsSold} تذكرة · ${stats.checkedIn} حضور`
        : `${money(stats.revenue, stats.currency)} · ${stats.ticketsSold} sold · ${stats.checkedIn} checked in`}
    </Text>
  );
}

/** Full report for one event: key numbers, ticket types, payments and the Excel download. */
export function OrganizerEventReport({ eventId, token, locale }: { eventId: string; token: () => Promise<string>; locale: AppLocale }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    let active = true;
    setReport(null); setError("");
    void (async () => {
      try {
        const data = await nativeRequest<Report>(`/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/report`, await token());
        if (active) setReport(data);
      } catch (cause) {
        if (active) setError(cause instanceof Error ? cause.message : tr("Unable to load the report.", "تعذر تحميل التقرير."));
      }
    })();
    return () => { active = false; };
  }, [eventId, token]);

  async function download() {
    setDownloading(true); setError("");
    try {
      const { url } = await nativeRequest<{ url: string }>(`/api/mobile/v1/organizer/events/${encodeURIComponent(eventId)}/report/export-link`, await token(), { method: "POST" });
      await Linking.openURL(url);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : tr("Download failed.", "تعذر التنزيل."));
    } finally { setDownloading(false); }
  }

  if (error && !report) return <Text accessibilityRole="alert" style={s.error}>{error}</Text>;
  if (!report) return <ActivityIndicator accessibilityLabel={tr("Loading report", "جار تحميل التقرير")} />;
  const r = report.summary;
  const m = (value: number) => money(value, r.currency);
  const rowDir = { flexDirection: ar ? "row-reverse" as const : "row" as const, justifyContent: "space-between" as const, gap: 10 };

  return (
    <View style={{ gap: 12 }}>
      <Text style={[s.heading, direction(locale)]}>{tr("Event report", "تقرير الفعالية")}</Text>
      <View style={{ flexDirection: ar ? "row-reverse" : "row", flexWrap: "wrap", gap: 10 }}>
        <Tile label={tr("Revenue", "الإيرادات")} value={m(r.revenue)} accent="#0891B2" note={r.discounts ? tr(`${m(r.discounts)} discounts`, `خصومات ${m(r.discounts)}`) : undefined} />
        <Tile label={tr("Tickets sold", "التذاكر المباعة")} value={r.capacity ? `${r.ticketsSold} / ${r.capacity}` : String(r.ticketsSold)} note={r.capacity ? tr(`${r.sellThrough}% sold`, `تم بيع ${r.sellThrough}%`) : undefined} />
        <Tile label={tr("Paid orders", "الطلبات المدفوعة")} value={String(r.ordersCompleted)} note={[r.ordersPending ? tr(`${r.ordersPending} pending`, `${r.ordersPending} قيد الانتظار`) : "", r.ordersCancelled ? tr(`${r.ordersCancelled} cancelled`, `${r.ordersCancelled} ملغى`) : ""].filter(Boolean).join(" · ") || undefined} />
        <Tile label={tr("Checked in", "تم تسجيل الدخول")} value={String(r.checkedIn)} note={tr(`${r.attendanceRate}% attendance`, `نسبة الحضور ${r.attendanceRate}%`)} accent="#16A34A" />
        <Tile label={tr("Not arrived yet", "لم يصلوا بعد")} value={String(r.notArrived)} note={r.noShows ? tr(`${r.noShows} no-shows`, `${r.noShows} لم يحضر`) : undefined} />
        <Tile label={tr("Door scans", "عمليات المسح")} value={String(r.scans)} note={r.invalidScans ? tr(`${r.invalidScans} rejected`, `${r.invalidScans} مرفوض`) : undefined} />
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
