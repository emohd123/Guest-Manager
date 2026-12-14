import React, { useEffect, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Text, TextInput } from "../ui/typography";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { nativeRequest, NativeApiError } from "../api/nativeCustomer";
import { pairByCodePin } from "../api/mobileClient";
import { secureGet, secureSet } from "../storage/secureStorage";
import { clearSession, loadSession, saveSession } from "../storage/session";
import type { PairingSession } from "../types";
import type { AppLocale } from "../features/nativeMarketplace";
import { normalizeNativeBarcode } from "../features/nativeMarketplace";
import { ScanScreen, useKeyboardInset, useScanColors, type ScanColors, type ScanFeedback } from "./ScanScreen";

type ScanApiResult = { status: string; result: string; attendeeName: string | null; message?: string | null; ticketEventName?: string | null };
type EventInfo = { title: string; startsAt?: string | null };

export function NativeStaffScreen({ locale, onExit }: { locale: AppLocale; onExit: () => void }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const c = useScanColors();
  const [session, setSession] = useState<PairingSession | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [event, setEvent] = useState<EventInfo | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkout, setCheckout] = useState(false);
  const keyboardInset = useKeyboardInset();
  const text = { writingDirection: ar ? "rtl" as const : "ltr" as const, textAlign: ar ? "right" as const : "left" as const };
  const row = ar ? "row-reverse" as const : "row" as const;

  useEffect(() => {
    let active = true;
    void loadSession().then((next) => { if (active) setSession(next); }).catch(() => undefined).finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, []);

  // Show the event's name instead of its id.
  useEffect(() => {
    if (!session) { setEvent(null); return; }
    let active = true;
    void nativeRequest<{ event?: { title?: string; startsAt?: string | null } }>(`/api/mobile/v1/events/${session.eventId}/bootstrap`, session.token)
      .then((payload) => { if (active && payload.event?.title) setEvent({ title: payload.event.title, startsAt: payload.event.startsAt }); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [session]);

  async function pair() {
    setBusy(true); setError("");
    try {
      let installationId = await secureGet("iticket.installation.id");
      if (!installationId) { installationId = Crypto.randomUUID(); await secureSet("iticket.installation.id", installationId); }
      const result = await pairByCodePin(code.trim().toUpperCase(), pin.trim(), { installationId, name: Device.deviceName || "iTicket scanner", platform: Platform.OS, model: Device.modelName || undefined });
      const next = { token: result.token, eventId: result.device.eventId, companyId: result.device.companyId, deviceId: result.device.id, deviceName: result.device.name };
      await saveSession(next); setSession(next); setPin("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : tr("Unable to open the scanner.", "تعذر فتح الماسح")); }
    finally { setBusy(false); }
  }

  function disconnect() {
    setSession(null);
    setCheckout(false);
    void clearSession().catch((cause) => setError(cause instanceof Error ? cause.message : String(cause)));
  }

  async function scan(raw: string): Promise<ScanFeedback> {
    if (!session) return { outcome: "invalid", message: tr("Open the scanner first.", "افتح الماسح أولاً") };
    try {
      const result = await nativeRequest<ScanApiResult>(`/api/mobile/v1/events/${session.eventId}/scan`, session.token, { method: "POST", body: JSON.stringify({ barcode: normalizeNativeBarcode(raw), action: checkout ? "checkout" : "check_in", method: "scan", clientMutationId: Crypto.randomUUID() }) });
      const outcome = result.status === "success" ? "success" as const : result.status === "revalidated" || /already/i.test(result.result) ? "already_used" as const : /expir/i.test(result.result) ? "expired" as const : "invalid" as const;
      const messages: Record<string, [string, string]> = {
        success: ["Entry confirmed.", "تم تأكيد الدخول"],
        checked_out: ["Check-out confirmed.", "تم تأكيد الخروج"],
        revalidated: ["This ticket was already scanned.", "تم مسح هذه التذكرة مسبقاً"],
        not_found: ["Ticket not found. Check the number under the QR code.", "لم يتم العثور على التذكرة. تحقق من الرقم تحت رمز QR"],
        expired: ["This ticket has expired.", "انتهت صلاحية هذه التذكرة"],
        voided: ["This ticket was cancelled.", "تم إلغاء هذه التذكرة"],
        not_checked_in: ["This guest is not checked in yet, so they can't check out.", "لم يسجل هذا الضيف الدخول بعد، لذلك لا يمكنه تسجيل الخروج"],
        invalid_status: ["This ticket is not valid for entry.", "هذه التذكرة غير صالحة للدخول"],
      };
      let message = messages[result.result]?.[ar ? 1 : 0];
      if (result.result === "wrong_event") {
        message = result.ticketEventName
          ? tr(`This ticket is for another event: ${result.ticketEventName}`, `هذه التذكرة لفعالية أخرى: ${result.ticketEventName}`)
          : tr("This ticket is for another event.", "هذه التذكرة لفعالية أخرى");
      }
      return { outcome, attendeeName: result.attendeeName || undefined, message: message || (!ar && result.message) || tr("This ticket can't be accepted. Ask the organiser.", "تعذر قبول التذكرة. تواصل مع المنظم") };
    } catch (cause) {
      if (cause instanceof NativeApiError && [401, 403].includes(cause.status)) {
        disconnect();
        setError(tr("This scanner was signed out. Enter the event access code and PIN again.", "تم فصل الماسح. أدخل رمز الفعالية والرقم السري مرة أخرى"));
        return { outcome: "invalid", message: tr("This scanner was signed out. Enter the event code and PIN again.", "تم فصل الماسح. أدخل رمز الفعالية والرقم السري مرة أخرى") };
      }
      return { outcome: cause instanceof NativeApiError && cause.status < 500 ? "invalid" : "offline", message: tr("Could not check the ticket. Check the internet connection and try again.", "تعذر التحقق من التذكرة. تحقق من الاتصال بالإنترنت وحاول مرة أخرى") };
    }
  }

  const header = (
    <View style={[styles.topBar, { backgroundColor: c.bg, borderColor: c.border, flexDirection: row }]}>
      <Pressable accessibilityRole="button" onPress={onExit} hitSlop={8} style={({ pressed }) => [styles.backButton, { borderColor: c.border, backgroundColor: c.card, flexDirection: row }, pressed && { opacity: 0.8 }]}>
        <Ionicons name={ar ? "chevron-forward" : "chevron-back"} size={20} color={c.text} />
        <Text style={[styles.backText, { color: c.text }]}>{tr("Back", "رجوع")}</Text>
      </Pressable>
      <Text style={[styles.topTitle, { color: c.text }]}>{tr("Staff scanner", "ماسح الموظفين")}</Text>
    </View>
  );

  if (!loaded) return <View style={[styles.root, { backgroundColor: c.bg }]}>{header}<ActivityIndicator style={{ marginTop: 40 }} color={c.text} /></View>;

  if (!session) {
    return <View style={[styles.root, { backgroundColor: c.bg }]}>
      {header}
      <ScrollView contentContainerStyle={[styles.pairContent, Platform.OS === "android" && keyboardInset > 1 ? { paddingBottom: keyboardInset + 24 } : null]} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets keyboardDismissMode="on-drag">
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.iconBubble, { backgroundColor: c.cardAlt, borderColor: c.border }]}><Ionicons name="scan-outline" size={24} color={c.text} /></View>
          <Text style={[styles.cardTitle, { color: c.text }, text]}>{tr("Open the door scanner", "افتح ماسح الدخول")}</Text>
          <Text style={[styles.cardBody, { color: c.muted }, text]}>{tr("Enter the event access code and PIN from the organiser. The scanner then works only for that event.", "أدخل رمز الفعالية والرقم السري من المنظم. يعمل الماسح بعدها لهذه الفعالية فقط")}</Text>
          {error ? <Text accessibilityRole="alert" style={[styles.error, { color: c.text, backgroundColor: c.redSoft }, text]}>{error}</Text> : null}
          <Text style={[styles.label, { color: c.text }, text]}>{tr("Event access code", "رمز الفعالية")}</Text>
          <TextInput accessibilityLabel={tr("Event access code", "رمز الفعالية")} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} spellCheck={false} returnKeyType="next" style={[styles.input, { color: c.text, backgroundColor: c.field, borderColor: c.fieldBorder }]} />
          <Text style={[styles.label, { color: c.text }, text]}>{tr("PIN", "الرقم السري")}</Text>
          <TextInput accessibilityLabel={tr("PIN", "الرقم السري")} value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry returnKeyType="go" onSubmitEditing={() => { if (code.trim() && pin.trim()) void pair(); }} style={[styles.input, { color: c.text, backgroundColor: c.field, borderColor: c.fieldBorder }]} />
          <Pressable accessibilityRole="button" disabled={busy || !code.trim() || !pin.trim()} onPress={() => void pair()} style={({ pressed }) => [styles.primary, { backgroundColor: c.accent }, (busy || !code.trim() || !pin.trim()) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}>
            {busy ? <ActivityIndicator color="#FFFFFF" /> : <Text style={styles.primaryText}>{tr("Open scanner", "فتح الماسح")}</Text>}
          </Pressable>
        </View>
      </ScrollView>
    </View>;
  }

  const dateLabel = event?.startsAt ? formatDate(event.startsAt, locale) : null;
  const scanHeader = <>
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={{ flexDirection: row, alignItems: "center", gap: 12 }}>
        <View style={[styles.iconBubble, { backgroundColor: c.cardAlt, borderColor: c.border }]}><Ionicons name="calendar-outline" size={20} color={c.text} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: c.muted }, text]}>{tr("SCANNING FOR", "المسح لفعالية")}</Text>
          <Text numberOfLines={2} style={[styles.eventTitle, { color: c.text }, text]}>{event?.title || tr("Loading event…", "جار تحميل الفعالية…")}</Text>
          {dateLabel ? <Text style={[styles.cardBody, { color: c.muted }, text]}>{dateLabel}</Text> : null}
        </View>
      </View>
      <Pressable accessibilityRole="button" onPress={disconnect} hitSlop={6} style={({ pressed }) => [{ flexDirection: row, alignItems: "center", gap: 6, alignSelf: ar ? "flex-end" : "flex-start" }, pressed && { opacity: 0.7 }]}>
        <Ionicons name="log-out-outline" size={16} color={c.muted} />
        <Text style={[styles.link, { color: c.muted }]}>{tr("Disconnect scanner", "فصل الماسح")}</Text>
      </Pressable>
    </View>
    <ModeSwitch checkout={checkout} onChange={setCheckout} c={c} tr={tr} row={row} />
  </>;

  return <View style={[styles.root, { backgroundColor: c.bg }]}>
    {header}
    <ScanScreen
      key={`${session.eventId}-${checkout}`}
      locale={locale}
      header={scanHeader}
      successLabel={checkout ? tr("CHECK-OUT CONFIRMED", "تم تأكيد الخروج") : tr("ENTRY APPROVED", "تم السماح بالدخول")}
      onSubmitBarcode={scan}
    />
  </View>;
}

function ModeSwitch({ checkout, onChange, c, tr, row }: { checkout: boolean; onChange: (checkout: boolean) => void; c: ScanColors; tr: (en: string, ar: string) => string; row: "row" | "row-reverse" }) {
  const option = (isCheckout: boolean) => {
    const active = checkout === isCheckout;
    const color = isCheckout ? c.red : c.green;
    return <Pressable
      key={isCheckout ? "out" : "in"}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      onPress={() => onChange(isCheckout)}
      style={({ pressed }) => [styles.mode, { flexDirection: row, backgroundColor: active ? color : c.card, borderColor: active ? color : c.border }, pressed && { opacity: 0.85 }]}
    >
      <Ionicons name={isCheckout ? "exit-outline" : "enter-outline"} size={20} color={active ? "#FFFFFF" : c.muted} />
      <View style={{ flexShrink: 1 }}>
        <Text style={[styles.modeTitle, { color: active ? "#FFFFFF" : c.text }]}>{isCheckout ? active ? tr("Check-out mode ON", "وضع الخروج مفعل") : tr("Check-out", "الخروج") : active ? tr("Check-in mode ON", "وضع الدخول مفعل") : tr("Check-in", "الدخول")}</Text>
        {active ? null : <Text style={[styles.modeState, { color: c.muted }]}>{tr("Tap to switch", "اضغط للتبديل")}</Text>}
      </View>
    </Pressable>;
  };
  return <View style={{ flexDirection: row, gap: 10 }}>{option(false)}{option(true)}</View>;
}

function formatDate(value: string, locale: AppLocale) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return date.toLocaleString(locale === "ar" ? "ar" : "en-GB", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
  } catch {
    return date.toDateString();
  }
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: { minHeight: 60, paddingHorizontal: 16, borderBottomWidth: 1, alignItems: "center", justifyContent: "space-between", gap: 12 },
  backButton: { minHeight: 40, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1, alignItems: "center", gap: 2 },
  backText: { fontSize: 15, fontWeight: "700" },
  topTitle: { fontSize: 19, fontWeight: "900" },
  pairContent: { padding: 16, paddingBottom: 120, gap: 14 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  iconBubble: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 20, fontWeight: "900" },
  cardBody: { fontSize: 14, lineHeight: 20 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  eventTitle: { fontSize: 19, fontWeight: "900", lineHeight: 25 },
  link: { fontSize: 14, fontWeight: "700" },
  label: { fontSize: 14, fontWeight: "700" },
  input: { minHeight: 54, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 16, fontSize: 18, fontWeight: "700" },
  error: { fontSize: 14, lineHeight: 20, padding: 12, borderRadius: 12, overflow: "hidden" },
  primary: { minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  mode: { flex: 1, minHeight: 64, borderRadius: 16, borderWidth: 1.5, alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  modeTitle: { fontSize: 16, fontWeight: "900" },
  modeState: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4, marginTop: 1 },
});
