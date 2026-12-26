import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Alert, AppState, Platform, Pressable, ScrollView, StyleSheet, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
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
import { useCustomer } from "../features/customerContext";
import { page } from "../ui/page";
import { ScanScreen, useKeyboardInset, useScanColors, type ScanColors, type ScanFeedback } from "./ScanScreen";

type ScanApiResult = { status: string; result: string; attendeeName: string | null; message?: string | null; ticketEventName?: string | null };
type EventInfo = { title: string; startsAt?: string | null; accessEndsAt?: string | null };
type BootstrapResult = { event?: { title?: string; startsAt?: string | null }; scannerAccessEndsAt?: string | null };

/**
 * With organizerEventId the signed-in organiser opened the scanner from one of
 * their own events: it opens straight away for that event, with no code or PIN.
 */
export function NativeStaffScreen({ locale, onExit, organizerEventId = null }: { locale: AppLocale; onExit: () => void; organizerEventId?: string | null }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const c = useScanColors();
  const customer = useCustomer();
  // The scanner belongs to the signed-in account that opened it.
  const ownerId = customer.session?.userId ?? null;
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
    if (!customer.ready) return;
    let active = true;
    setLoaded(false);
    void loadSession()
      .then(async (next) => {
        if (!active) return;
        if (next && (!ownerId || next.ownerUserId !== ownerId)) {
          // Opened by another account (or before sign-in): never show it here.
          await clearSession().catch(() => undefined);
          if (active) setSession(null);
          return;
        }
        // Organiser mode never shows a scanner that is open for a different event.
        setSession(organizerEventId && next?.eventId !== organizerEventId ? null : next);
      })
      .catch(() => undefined)
      .finally(() => { if (active) setLoaded(true); });
    return () => { active = false; };
  }, [customer.ready, ownerId]);

  // Show the event's name instead of its id, and learn when scanner access ends.
  // A scanner whose event has finished is logged out by the server (401).
  useEffect(() => {
    if (!session) { setEvent(null); return; }
    let active = true;
    void nativeRequest<BootstrapResult>(`/api/mobile/v1/events/${session.eventId}/bootstrap`, session.token)
      .then((payload) => { if (active && payload.event?.title) setEvent({ title: payload.event.title, startsAt: payload.event.startsAt, accessEndsAt: payload.scannerAccessEndsAt ?? null }); })
      .catch((cause) => { if (active && cause instanceof NativeApiError && cause.status === 401) logOut(signedOutMessage(cause.message)); });
    return () => { active = false; };
  }, [session]);

  // Log out automatically when the event is over, also after the phone wakes up.
  const eventRef = useRef<EventInfo | null>(null);
  eventRef.current = event;
  useEffect(() => {
    const endsAt = event?.accessEndsAt ? Date.parse(event.accessEndsAt) : NaN;
    if (!session || !Number.isFinite(endsAt)) return;
    const check = () => { if (Date.now() >= endsAt) logOut(finishedMessage(eventRef.current?.title)); };
    check();
    const wait = Math.min(endsAt - Date.now() + 1000, 2_000_000_000);
    const timer = wait > 0 ? setTimeout(check, wait) : null;
    const sub = AppState.addEventListener("change", (state) => { if (state === "active") check(); });
    return () => { if (timer) clearTimeout(timer); sub.remove(); };
  }, [session, event?.accessEndsAt]);

  function finishedMessage(title?: string | null) {
    return title
      ? tr(`${title} has finished, so the scanner logged out. Enter another event code to keep scanning.`, `انتهت فعالية ${title}، لذلك تم تسجيل خروج الماسح. أدخل رمز فعالية أخرى لمتابعة المسح`)
      : tr("This event has finished, so the scanner logged out. Enter another event code to keep scanning.", "انتهت هذه الفعالية، لذلك تم تسجيل خروج الماسح. أدخل رمز فعالية أخرى لمتابعة المسح");
  }

  function signedOutMessage(serverMessage?: string) {
    if (serverMessage && /finished/i.test(serverMessage)) return finishedMessage(eventRef.current?.title);
    return tr("The scanner was logged out. Enter the event access code and PIN again.", "تم تسجيل خروج الماسح. أدخل رمز الفعالية والرقم السري مرة أخرى");
  }

  async function pair() {
    if (!ownerId) { setError(tr("Sign in to your account first.", "سجّل الدخول إلى حسابك أولاً")); return; }
    setBusy(true); setError("");
    try {
      let installationId = await secureGet("iticket.installation.id");
      if (!installationId) { installationId = Crypto.randomUUID(); await secureSet("iticket.installation.id", installationId); }
      const result = await pairByCodePin(code.trim().toUpperCase(), pin.trim(), { installationId, name: Device.deviceName || "iTicket scanner", platform: Platform.OS, model: Device.modelName || undefined });
      const next = { token: result.token, eventId: result.device.eventId, companyId: result.device.companyId, deviceId: result.device.id, deviceName: result.device.name, ownerUserId: ownerId };
      await saveSession(next); setSession(next); setPin("");
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(/finished/i.test(message)
        ? tr("This event has finished, so its scanner code no longer works.", "انتهت هذه الفعالية، لذلك لم يعد رمز الماسح يعمل")
        : message || tr("Unable to open the scanner.", "تعذر فتح الماسح"));
    }
    finally { setBusy(false); }
  }

  async function deviceInfo() {
    let installationId = await secureGet("iticket.installation.id");
    if (!installationId) { installationId = Crypto.randomUUID(); await secureSet("iticket.installation.id", installationId); }
    return { installationId, name: Device.deviceName || "iTicket scanner", platform: Platform.OS, model: Device.modelName || undefined };
  }

  /** Organiser mode: the server checks the event is theirs and returns a scanner for it. */
  async function openForEvent() {
    if (!organizerEventId || !ownerId) return;
    setBusy(true); setError("");
    try {
      const result = await nativeRequest<{ token: string; device: { id: string; eventId: string; companyId: string; name: string } }>(
        `/api/mobile/v1/organizer/events/${encodeURIComponent(organizerEventId)}/scanner`,
        await customer.token(),
        { method: "POST", body: JSON.stringify({ device: await deviceInfo() }) },
      );
      const next = { token: result.token, eventId: result.device.eventId, companyId: result.device.companyId, deviceId: result.device.id, deviceName: result.device.name, ownerUserId: ownerId };
      await saveSession(next); setSession(next);
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : "";
      setError(/finished/i.test(message)
        ? tr("This event has finished, so the scanner is closed.", "انتهت هذه الفعالية، لذلك تم إغلاق الماسح")
        : message || tr("Unable to open the scanner.", "تعذر فتح الماسح"));
    } finally { setBusy(false); }
  }

  // Organiser mode opens once on arrival; a scanner already open for this event is reused.
  const opened = useRef(false);
  useEffect(() => {
    if (!organizerEventId || !loaded || !ownerId || opened.current) return;
    opened.current = true;
    if (session?.eventId !== organizerEventId) void openForEvent();
  }, [organizerEventId, loaded, ownerId, session]);

  function logOut(reason?: string) {
    setSession(null);
    setEvent(null);
    setCheckout(false);
    setCode("");
    setPin("");
    setError(reason ?? "");
    void clearSession().catch(() => undefined);
  }

  function confirmLogOut() {
    if (organizerEventId) {
      // Organisers reopen it from the event at any time, so just close it.
      logOut();
      onExit();
      return;
    }
    Alert.alert(
      tr("Log out of scanner?", "تسجيل الخروج من الماسح؟"),
      tr("You can then enter the code and PIN for another event.", "يمكنك بعدها إدخال رمز ورقم سري لفعالية أخرى"),
      [
        { text: tr("Cancel", "إلغاء"), style: "cancel" },
        { text: tr("Log out", "تسجيل الخروج"), style: "destructive", onPress: () => logOut() },
      ],
    );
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
        const reason = signedOutMessage(cause.message);
        logOut(reason);
        return { outcome: "invalid", message: reason };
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
      <Text style={[styles.topTitle, { color: c.text }]}>{organizerEventId ? tr("Door scanner", "ماسح الدخول") : tr("Staff scanner", "ماسح الموظفين")}</Text>
    </View>
  );

  if (organizerEventId && !session) {
    return <View style={[styles.root, { backgroundColor: c.bg }]}>
      {header}
      <View style={styles.pairContent}>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <View style={[styles.iconBubble, { backgroundColor: c.cardAlt, borderColor: c.border }]}><Ionicons name="scan-outline" size={24} color={c.text} /></View>
          {error ? <>
            <Text accessibilityRole="alert" style={[styles.error, { color: c.text, backgroundColor: c.redSoft }, text]}>{error}</Text>
            {!/finished|انتهت/.test(error) ? <Pressable accessibilityRole="button" onPress={() => void openForEvent()} style={({ pressed }) => [styles.primary, { backgroundColor: c.accent }, pressed && { opacity: 0.85 }]}>
              <Text style={styles.primaryText}>{tr("Try again", "حاول مرة أخرى")}</Text>
            </Pressable> : null}
          </> : <>
            <Text style={[styles.cardTitle, { color: c.text }, text]}>{tr("Opening the scanner…", "جار فتح الماسح…")}</Text>
            <ActivityIndicator color={c.text} />
          </>}
        </View>
      </View>
    </View>;
  }

  if (customer.ready && !ownerId) {
    return <View style={[styles.root, { backgroundColor: c.bg }]}>
      {header}
      <View style={styles.pairContent}>
        <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
          <Text style={[styles.cardTitle, { color: c.text }, text]}>{tr("Sign in to use the scanner", "سجّل الدخول لاستخدام الماسح")}</Text>
          <Text style={[styles.cardBody, { color: c.muted }, text]}>{tr("The staff scanner is in your account, under Profile.", "ماسح الموظفين موجود في حسابك ضمن الملف الشخصي")}</Text>
        </View>
      </View>
    </View>;
  }

  if (!customer.ready || !loaded) return <View style={[styles.root, { backgroundColor: c.bg }]}>{header}<ActivityIndicator style={{ marginTop: 40 }} color={c.text} /></View>;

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
      <Pressable accessibilityRole="button" onPress={confirmLogOut} hitSlop={6} style={({ pressed }) => [styles.logOut, { flexDirection: row, borderColor: c.red }, pressed && { opacity: 0.7 }]}>
        <Ionicons name="log-out-outline" size={18} color={c.red} />
        <Text style={[styles.link, { color: c.red }]}>{organizerEventId ? tr("Close scanner", "إغلاق الماسح") : tr("Log out of scanner", "تسجيل الخروج من الماسح")}</Text>
      </Pressable>
      <Text style={[styles.cardBody, { color: c.muted }, text]}>{organizerEventId
        ? tr("Opened from your organizer account. It scans tickets for this event only and closes by itself when the event ends.", "تم الفتح من حساب المنظم. يمسح تذاكر هذه الفعالية فقط ويُغلق تلقائياً عند انتهائها")
        : tr("Log out to enter another event code. The scanner also logs out by itself when the event ends.", "سجّل الخروج لإدخال رمز فعالية أخرى. يسجّل الماسح الخروج تلقائياً عند انتهاء الفعالية")}</Text>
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
  pairContent: { ...page(560), padding: 16, paddingBottom: 120, gap: 14 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 12 },
  iconBubble: { width: 44, height: 44, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 20, fontWeight: "900" },
  cardBody: { fontSize: 14, lineHeight: 20 },
  eyebrow: { fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  eventTitle: { fontSize: 19, fontWeight: "900", lineHeight: 25 },
  link: { fontSize: 15, fontWeight: "800" },
  logOut: { minHeight: 46, borderRadius: 12, borderWidth: 1.5, alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 14 },
  label: { fontSize: 14, fontWeight: "700" },
  input: { minHeight: 54, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 16, fontSize: 18, fontWeight: "700" },
  error: { fontSize: 14, lineHeight: 20, padding: 12, borderRadius: 12, overflow: "hidden" },
  primary: { minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", marginTop: 4 },
  primaryText: { color: "#FFFFFF", fontSize: 16, fontWeight: "800" },
  mode: { flex: 1, minHeight: 64, borderRadius: 16, borderWidth: 1.5, alignItems: "center", gap: 10, paddingHorizontal: 14, paddingVertical: 10 },
  modeTitle: { fontSize: 16, fontWeight: "900" },
  modeState: { fontSize: 12, fontWeight: "800", letterSpacing: 0.4, marginTop: 1 },
});
