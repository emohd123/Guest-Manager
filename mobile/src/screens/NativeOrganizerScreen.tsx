import React, { useEffect, useState } from "react";
import { ActivityIndicator, Image, ScrollView, View } from "react-native";
import { useCustomer } from "../features/customerContext";
import { customerSummary, nativeRequest } from "../api/nativeCustomer";
import { hasOrganizerAccess } from "../features/organizerAccess";
import { nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import { Text } from "../ui/typography";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { OrganizerEventLine, OrganizerEventReport, OrganizerTotals, type OrganizerEventStats } from "./organizer/OrganizerReport";
type Overview = {
  company: string;
  eventCount: number;
  totals?: OrganizerEventStats;
  events: {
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
  }[];
};
export function NativeOrganizerScreen({
  locale,
  onBack,
  onStaff,
}: {
  locale: AppLocale;
  onBack: () => void;
  onStaff: () => void;
}) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const ar = locale === "ar";
  const [data, setData] = useState<Overview | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<Overview['events'][number] | null>(null);
  const [guestName, setGuestName] = useState("");
  const [guestEmail, setGuestEmail] = useState("");
  const [guestPhone, setGuestPhone] = useState("");
  const [issuing, setIssuing] = useState(false);
  const [guestMessage, setGuestMessage] = useState("");
  async function addGuest() {
    if (!selected || issuing) return;
    setIssuing(true); setGuestMessage("");
    try {
      await nativeRequest("/api/mobile/v1/organizer/guests", await customer.token(), { method: "POST", body: JSON.stringify({ eventId: selected.id, name: guestName, email: guestEmail, phone: guestPhone }) });
      setGuestMessage(ar ? "تم إنشاء التذكرة. ستظهر في حساب العميل عند استخدام نفس البريد الإلكتروني." : "Ticket created. It will appear in the customer's account with the same email.");
      setGuestName(""); setGuestEmail(""); setGuestPhone("");
    } catch (cause) { setGuestMessage(cause instanceof Error ? cause.message : (ar ? "تعذر إنشاء التذكرة." : "Unable to issue ticket.")); }
    finally { setIssuing(false); }
  }
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError("");
    void (async () => {
      try {
        const token = await customer.token();
        const summary = await customerSummary(token);
        if (!hasOrganizerAccess(summary))
          throw Error(
            ar
              ? "هذا الحساب غير مسجل كمنظم."
              : "This account does not have organiser access.",
          );
        const result = await nativeRequest<Overview>(
          "/api/mobile/v1/organizer/overview",
          token,
        );
        if (active) setData(result);
      } catch (cause) {
        if (active) {
          setData(null);
          setError(
            cause instanceof Error
              ? cause.message
              : "Unable to load dashboard.",
          );
        }
      } finally {
        if (active) setBusy(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [customer.token, ar, retry]);
  return (
    <View style={s.root}>
      <View style={s.header}>
        <NativeButton
          secondary
          title={ar ? "العودة" : "Back"}
          onPress={() => selected ? setSelected(null) : onBack()}
        />
        <Text style={s.heading}>iTicket</Text>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={[s.title, direction(locale)]}>
          {ar ? "لوحة تحكم المنظم" : "Organiser dashboard"}
        </Text>
        {busy ? (
          <ActivityIndicator
            accessibilityLabel={ar ? "جار التحميل" : "Loading dashboard"}
          />
        ) : null}
        {error ? (
          <View style={s.card}>
            <Text accessibilityRole="alert" style={s.error}>
              {error}
            </Text>
            <NativeButton
              title={ar ? "إعادة المحاولة" : "Retry"}
              onPress={() => setRetry((value) => value + 1)}
            />
          </View>
        ) : null}
        {selected ? <><View style={s.card}>
          {selected.cover_image_url ? <Image source={{ uri: selected.cover_image_url }} style={{ width: "100%", aspectRatio: 1.8, borderRadius: 14 }} /> : null}
          <Text style={[s.title, direction(locale)]}>{(ar && selected.settings?.localized?.title?.ar) || selected.title}</Text>
          <Text style={s.muted}>{ar ? "حالة الفعالية" : "Event status"}: {selected.status}</Text>
        </View>
        <OrganizerEventReport eventId={selected.id} token={customer.token} locale={locale} />
        <View style={s.card}>
          <Text style={s.heading}>{ar ? "التاريخ والوقت" : "Date and time"}</Text>
          <Text style={s.body}>{nativeEventDate(selected.starts_at, locale, selected.timezone, true)}{selected.ends_at ? ` – ${nativeEventDate(selected.ends_at, locale, selected.timezone, true)}` : ""}</Text>
          {selected.settings?.publicPage?.venueName || selected.settings?.publicPage?.locationText ? <><Text style={s.heading}>{ar ? "الموقع" : "Location"}</Text><Text style={s.body}>{[selected.settings?.publicPage?.venueName, selected.settings?.publicPage?.locationText].filter(Boolean).join(" · ")}</Text></> : null}
          <Text style={s.heading}>{ar ? "عن الفعالية" : "About the event"}</Text>
          <Text style={[s.body, direction(locale)]}>{(ar && selected.settings?.localized?.description?.ar) || selected.description || selected.short_description || (ar ? "لا يوجد وصف." : "No description provided.")}</Text>
          <Text style={s.muted}>{ar ? "تفاصيل الفعالية للعرض فقط." : "Event details are read-only."}</Text>
          <Text style={s.heading}>{ar ? "إضافة ضيف" : "Add a guest"}</Text>
          <Text style={s.muted}>{ar ? "أدخل البريد المستخدم في حساب الضيف لإظهار التذكرة في حسابه." : "Use the guest's account email so their complimentary ticket appears in My Tickets."}</Text>
          <NativeField locale={locale} label={ar ? "الاسم" : "Name"} value={guestName} onChangeText={setGuestName} />
          <NativeField locale={locale} label={ar ? "البريد الإلكتروني" : "Email"} value={guestEmail} onChangeText={setGuestEmail} keyboardType="email-address" autoCapitalize="none" />
          <NativeField locale={locale} label={ar ? "رقم الهاتف" : "Mobile number"} value={guestPhone} onChangeText={setGuestPhone} keyboardType="phone-pad" />
          <NativeButton title={ar ? "إضافة الضيف وإنشاء التذكرة" : "Add guest and issue ticket"} busy={issuing} disabled={!guestName.trim() || !guestEmail.trim() || !guestPhone.trim()} onPress={() => void addGuest()} />
          {guestMessage ? <Text accessibilityLiveRegion="polite" style={s.body}>{guestMessage}</Text> : null}
        </View></> : data && !busy ? (
          <>
            <View style={s.card}>
              <Text style={[s.heading, direction(locale)]}>{data.company}</Text>
              <Text style={s.muted}>
                {ar ? "تقارير فعالياتك وتنزيلها" : "Reports and downloads for your events"}
              </Text>
            </View>
            <OrganizerTotals totals={data.totals} eventCount={data.eventCount} locale={locale} />
            <Text style={[s.heading, direction(locale)]}>
              {ar ? "فعالياتك" : "Your events"}
            </Text>
            {data.events.map((event) => (
              <View key={event.id} style={s.card}>
                {event.cover_image_url ? (
                  <Image
                    source={{ uri: event.cover_image_url }}
                    style={{
                      width: "100%",
                      aspectRatio: 2.5,
                      borderRadius: 14,
                    }}
                  />
                ) : null}
                <Text style={[s.heading, direction(locale)]}>
                  {event.title}
                </Text>
                <Text style={s.body}>
                  {nativeEventDate(event.starts_at, locale, "Asia/Bahrain")}
                </Text>
                <Text style={s.muted}>{event.status}</Text>
                <OrganizerEventLine stats={event.stats} locale={locale} />
                <NativeButton secondary title={ar ? "التقرير والتفاصيل" : "Report and details"} onPress={() => setSelected(event)} />
              </View>
            ))}
            {!data.events.length ? (
              <Text style={s.body}>
                {ar ? "لا توجد فعاليات بعد." : "No events yet."}
              </Text>
            ) : null}
            {data.eventCount > data.events.length ? (
              <Text style={s.muted}>
                {ar ? "نعرض أحدث ٥٠ فعالية." : "Showing the latest 50 events."}
              </Text>
            ) : null}
          </>
        ) : null}
      </ScrollView>
    </View>
  );
}
