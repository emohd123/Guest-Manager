import React, { useEffect, useState } from "react";
import { View } from "react-native";
import { Text } from "./typography";
import { connectNativePush, disconnectNativePush } from "../features/nativePush";
import { NativeButton, useNativeStyles } from "./native-kit";
import type { AppLocale } from "../features/nativeMarketplace";
import { secureGet } from "../storage/secureStorage";
import { isPushConfigured } from "../config";
export function NativePushSettings({ locale, token, conferenceToken }: { locale: AppLocale; token?: () => Promise<string>; conferenceToken?: string }) {
  const s = useNativeStyles();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [newEvents, setNewEvents] = useState(false);
  useEffect(() => { let active = true; void secureGet("iticket.push.preferences.v1").then((raw) => { try { if (active) setNewEvents(JSON.parse(raw || "null")?.newEvents === true); } catch { /* No saved preference. */ } }).catch(() => undefined); return () => { active = false; }; }, []);
  async function update(enabled: boolean) {
    setBusy(true); setMessage("");
    try { if (enabled) await connectNativePush(token ? await token() : undefined, conferenceToken, newEvents); else await disconnectNativePush(); setMessage(locale === "ar" ? "تم تحديث إعدادات الإشعارات" : "Notification settings updated."); }
    catch (cause) { setMessage(cause instanceof Error ? cause.message : "Please retry."); }
    finally { setBusy(false); }
  }
  if (!isPushConfigured()) return <View style={s.card}><Text style={s.heading}>{locale === "ar" ? "الإشعارات" : "Notifications"}</Text><Text style={s.body}>{locale === "ar" ? "الإشعارات الفورية معطلة مؤقتًا في هذه النسخة التجريبية." : "Push notifications are temporarily disabled in this test build."}</Text></View>;
  return <View style={s.card}><Text style={s.heading}>{locale === "ar" ? "الإشعارات" : "Notifications"}</Text><NativeButton secondary disabled={busy} title={locale === "ar" ? `تنبيهات الفعاليات العامة الجديدة: ${newEvents ? "نعم" : "لا"}` : `New public event alerts: ${newEvents ? "on" : "off"}`} onPress={() => setNewEvents(!newEvents)} /><NativeButton secondary busy={busy} title={locale === "ar" ? "تفعيل / حفظ إعدادات الإشعارات" : "Enable / save notifications"} onPress={() => void update(true)} /><NativeButton secondary disabled={busy} title={locale === "ar" ? "إيقاف الإشعارات" : "Disable notifications"} onPress={() => void update(false)} />{message ? <Text accessibilityLiveRegion="polite" style={s.body}>{message}</Text> : null}</View>;
}
