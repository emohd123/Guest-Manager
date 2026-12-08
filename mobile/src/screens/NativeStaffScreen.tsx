import React, { useEffect, useState } from "react";
import { Platform, View } from "react-native";
import { Text } from "../ui/typography";
import * as Crypto from "expo-crypto";
import * as Device from "expo-device";
import { nativeRequest, NativeApiError } from "../api/nativeCustomer";
import { pairByCodePin } from "../api/mobileClient";
import { secureGet, secureSet } from "../storage/secureStorage";
import { clearSession, loadSession, saveSession } from "../storage/session";
import type { PairingSession } from "../types";
import type { AppLocale } from "../features/nativeMarketplace";
import { normalizeNativeBarcode } from "../features/nativeMarketplace";
import { NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { ScanScreen } from "./ScanScreen";

export function NativeStaffScreen({ locale, onExit }: { locale: AppLocale; onExit: () => void }) {
  const ar = locale === "ar";
  const s = useNativeStyles();
  const [session, setSession] = useState<PairingSession | null>(null);
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [checkout, setCheckout] = useState(false);
  useEffect(() => { let active = true; void loadSession().then((next) => { if (active) setSession(next); }).catch(() => undefined); return () => { active = false; }; }, []);
  async function pair() {
    setBusy(true); setError("");
    try {
      let installationId = await secureGet("iticket.installation.id");
      if (!installationId) { installationId = Crypto.randomUUID(); await secureSet("iticket.installation.id", installationId); }
      const result = await pairByCodePin(code.trim().toUpperCase(), pin.trim(), { installationId, name: Device.deviceName || "iTicket scanner", platform: Platform.OS, model: Device.modelName || undefined });
      const next = { token: result.token, eventId: result.device.eventId, companyId: result.device.companyId, deviceId: result.device.id, deviceName: result.device.name };
      await saveSession(next); setSession(next); setPin("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to pair scanner."); }
    finally { setBusy(false); }
  }
  return <View style={s.root}>
    <View style={s.header}><NativeButton secondary title={ar ? "رجوع" : "Back"} onPress={onExit} /><Text style={s.heading}>{ar ? "ماسح الموظفين" : "Staff scanner"}</Text></View>
    {error ? <Text style={s.error}>{error}</Text> : null}
    {!session ? <View style={s.content}><NativeField label={ar ? "رمز الفعالية" : "Event access code"} value={code} onChangeText={setCode} autoCapitalize="characters" /><NativeField label={ar ? "الرقم السري" : "PIN"} value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry /><NativeButton title={ar ? "فتح الماسح" : "Open scanner"} busy={busy} disabled={!code.trim() || !pin.trim()} onPress={() => void pair()} /></View> : <>
      <View style={{ padding: 12, gap: 10 }}><Text style={s.muted}>{ar ? "مقيد بالفعالية" : "Restricted to event"}: {session.eventId}</Text><NativeButton secondary title={checkout ? ar ? "وضع الخروج — التبديل للدخول" : "Check-out mode — switch to check-in" : ar ? "وضع الدخول — التبديل للخروج" : "Check-in mode — switch to check-out"} onPress={() => setCheckout(!checkout)} /><NativeButton secondary title={ar ? "فصل الماسح" : "Disconnect scanner"} onPress={() => { setSession(null); void clearSession().catch((cause) => setError(cause.message)); }} /></View>
      <ScanScreen key={`${session.eventId}-${checkout}`} locale={locale} successLabel={checkout ? ar ? "تم تأكيد الخروج" : "CHECK-OUT CONFIRMED" : ar ? "تم السماح بالدخول" : "ENTRY APPROVED"} onSubmitBarcode={async (raw) => {
        try {
          const result = await nativeRequest<{ status: string; result: string; attendeeName: string | null }>(`/api/mobile/v1/events/${session.eventId}/scan`, session.token, { method: "POST", body: JSON.stringify({ barcode: normalizeNativeBarcode(raw), action: checkout ? "checkout" : "check_in", method: "scan", clientMutationId: Crypto.randomUUID() }) });
          const outcome = result.status === "success" ? "success" as const : result.status === "revalidated" || /already/i.test(result.result) ? "already_used" as const : /expir/i.test(result.result) ? "expired" as const : "invalid" as const;
          const messages: Record<string, [string, string]> = { success: ["Entry confirmed.", "تم تأكيد الدخول"], checked_out: ["Check-out confirmed.", "تم تأكيد الخروج"], revalidated: ["This ticket was already scanned.", "تم مسح هذه التذكرة مسبقاً"], not_found: ["No matching ticket for this event.", "لا توجد تذكرة مطابقة لهذه الفعالية"], expired: ["This ticket has expired.", "انتهت صلاحية هذه التذكرة"], voided: ["This ticket was cancelled.", "تم إلغاء هذه التذكرة"], not_checked_in: ["Check-in is required before checking out.", "يلزم تسجيل الدخول قبل تسجيل الخروج"] };
          return { outcome, attendeeName: result.attendeeName || undefined, message: messages[result.result]?.[ar ? 1 : 0] || (ar ? "تعذر قبول التذكرة. تواصل مع المنظم" : result.result) };
        } catch (cause) {
          if (cause instanceof NativeApiError && [401, 403].includes(cause.status)) { setSession(null); await clearSession(); }
          return { outcome: cause instanceof NativeApiError && cause.status < 500 ? "invalid" : "offline", message: ar ? "تعذر التحقق من التذكرة. تحقق من الاتصال وحالة الدخول قبل إعادة المحاولة" : "Could not confirm the scan. Check the connection and attendance status before retrying." };
        }
      }} />
    </>}
  </View>;
}
