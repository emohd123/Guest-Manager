import React, { useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, TextInput, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { page } from "./page";
import { Text } from "./typography";
import { confirmReceiveEmail, removeReceiveEmail, sendReceiveEmailCode } from "../api/nativeCustomer";
import type { AppLocale } from "../features/nativeMarketplace";

/**
 * "Email for receiving tickets". People who signed in with Apple's Hide My
 * Email get a private relay address, so friends can't send them tickets.
 * They add their real email here and confirm it with a 6-digit code.
 * prompt: the one-time screen after Apple sign-in (with Skip).
 */
export function ReceiveEmailSheet({ visible, prompt, locale, current, token, onClose, onSaved }: { visible: boolean; prompt?: boolean; locale: AppLocale; current: string | null; token: () => Promise<string>; onClose: () => void; onSaved: () => void }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const align = ar ? "right" as const : "left" as const;
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (visible) { setStep("email"); setEmail(""); setCode(""); setError(""); } }, [visible]);

  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true); setError("");
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); } finally { setBusy(false); }
  };
  const sendCode = () => run(async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) throw new Error(tr("Enter a valid email address.", "أدخل بريدًا إلكترونيًا صحيحًا"));
    // A code already on its way (asked again within a minute): just go to the code box.
    try { await sendReceiveEmailCode(await token(), email.trim()); } catch (cause) { if (!(cause instanceof Error && /just sent a code/i.test(cause.message))) throw cause; }
    setCode(""); setStep("code");
  });
  const confirm = () => run(async () => { await confirmReceiveEmail(await token(), code); onSaved(); onClose(); });
  const remove = () => run(async () => { await removeReceiveEmail(await token()); onSaved(); onClose(); });

  const input = { minHeight: 52, borderRadius: 16, borderWidth: 1, borderColor: "#CBD5E1", paddingHorizontal: 16, fontSize: 16, color: "#020617" } as const;
  const primary = (title: string, onPress: () => void, disabled = false) => <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={onPress} style={{ minHeight: 52, borderRadius: 999, backgroundColor: "#020617", alignItems: "center", justifyContent: "center", opacity: busy || disabled ? 0.5 : 1 }}>
    {busy ? <ActivityIndicator color="white" /> : <Text style={{ color: "white", fontWeight: "900", fontSize: 16 }}>{title}</Text>}
  </Pressable>;
  const link = (title: string, onPress: () => void, color = "#0E7490") => <Pressable accessibilityRole="button" disabled={busy} onPress={onPress} hitSlop={8} style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}><Text style={{ color, fontWeight: "900", fontSize: 15 }}>{title}</Text></Pressable>;

  return <Modal visible={visible} transparent animationType="slide" onRequestClose={() => !busy && onClose()}>
    <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : "height"} style={{ flex: 1 }}>
      <Pressable accessibilityLabel={tr("Close", "إغلاق")} onPress={() => !busy && onClose()} style={{ flex: 1, backgroundColor: "rgba(2,6,23,0.7)", justifyContent: "flex-end" }}>
        <Pressable onPress={() => undefined} style={{ ...page(560), backgroundColor: "white", borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 22, paddingBottom: 36, gap: 12 }}>
          <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: "#ECFEFF", alignItems: "center", justifyContent: "center", alignSelf: ar ? "flex-end" : "flex-start" }}><Feather name="mail" size={24} color="#0E7490" /></View>
          <Text style={{ fontSize: 22, fontWeight: "900", color: "#020617", textAlign: align }}>{prompt ? tr("Add your email so friends can send you tickets", "أضف بريدك ليتمكن أصدقاؤك من إرسال التذاكر إليك") : tr("Email for receiving tickets", "البريد لاستلام التذاكر")}</Text>
          {step === "email" ? <>
            <Text style={{ fontSize: 14, lineHeight: 21, color: "#475569", textAlign: align }}>{tr("You signed in with Apple and chose to hide your email. When a friend sends you a ticket, they'll use your real email, so add it here. We'll send you a code to confirm it.", "سجلت الدخول عبر Apple واخترت إخفاء بريدك. عندما يرسل لك صديق تذكرة سيستخدم بريدك الحقيقي، لذا أضفه هنا. سنرسل لك رمزًا لتأكيده.")}</Text>
            {current ? <Text style={{ fontSize: 14, color: "#334155", textAlign: align }}>{tr("Now: ", "الحالي: ")}<Text style={{ fontWeight: "900" }}>{current}</Text></Text> : null}
            <TextInput value={email} onChangeText={setEmail} autoFocus autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" returnKeyType="send" onSubmitEditing={() => void sendCode()} placeholder="name@example.com" placeholderTextColor="#94A3B8" style={input} />
            {error ? <Text accessibilityRole="alert" style={{ borderRadius: 14, backgroundColor: "#FEF2F2", padding: 12, color: "#B91C1C", fontWeight: "700", textAlign: align }}>{error}</Text> : null}
            {primary(tr("Send code", "إرسال الرمز"), () => void sendCode())}
            {prompt ? link(tr("Skip for now", "تخطي الآن"), onClose, "#64748B") : current ? link(tr("Remove this email", "إزالة هذا البريد"), () => void remove(), "#B91C1C") : null}
          </> : <>
            <Text style={{ fontSize: 14, lineHeight: 21, color: "#475569", textAlign: align }}>{tr("We sent a 6-digit code to ", "أرسلنا رمزًا من 6 أرقام إلى ")}<Text style={{ fontWeight: "900", color: "#020617" }}>{email.trim()}</Text></Text>
            <TextInput value={code} onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))} autoFocus keyboardType="number-pad" textContentType="oneTimeCode" autoComplete="one-time-code" returnKeyType="done" onSubmitEditing={() => void confirm()} placeholder="123456" placeholderTextColor="#94A3B8" maxLength={6} style={[input, { textAlign: "center", fontSize: 24, letterSpacing: 8, fontWeight: "800" }]} />
            {error ? <Text accessibilityRole="alert" style={{ borderRadius: 14, backgroundColor: "#FEF2F2", padding: 12, color: "#B91C1C", fontWeight: "700", textAlign: align }}>{error}</Text> : null}
            {primary(tr("Confirm", "تأكيد"), () => void confirm(), code.length !== 6)}
            <View style={{ flexDirection: ar ? "row-reverse" : "row", justifyContent: "space-between" }}>
              {link(tr("Change email", "تغيير البريد"), () => { setStep("email"); setError(""); }, "#64748B")}
              {link(tr("Send a new code", "إرسال رمز جديد"), () => void run(async () => { await sendReceiveEmailCode(await token(), email.trim()); }))}
            </View>
          </>}
        </Pressable>
      </Pressable>
    </KeyboardAvoidingView>
  </Modal>;
}
