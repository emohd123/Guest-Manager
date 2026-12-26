import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Keyboard,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Vibration,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import Ionicons from "@expo/vector-icons/Ionicons";
import { page, useScreen } from "../ui/page";
import { Text, TextInput } from "../ui/typography";
import { useAppAppearance } from "../features/appAppearance";

export type ScanFeedback = {
  outcome: "success" | "already_used" | "expired" | "invalid" | "offline";
  attendeeName?: string;
  message: string;
};

export type ScanColors = ReturnType<typeof scanColors>;

/** One calm palette for the whole staff scanner, in light and dark. */
export function scanColors(dark: boolean) {
  return dark
    ? { bg: "#000000", card: "#111214", cardAlt: "#18191C", border: "#26272B", text: "#F4F4F5", muted: "#A1A1AA", field: "#0B0B0D", fieldBorder: "#3F3F46", accent: "#0891B2", green: "#16A34A", greenSoft: "rgba(22,163,74,0.14)", red: "#DC2626", redSoft: "rgba(220,38,38,0.14)", amber: "#D97706" }
    : { bg: "#F4F5F7", card: "#FFFFFF", cardAlt: "#F8FAFC", border: "#E4E4E7", text: "#0F172A", muted: "#64748B", field: "#FFFFFF", fieldBorder: "#CBD5E1", accent: "#0891B2", green: "#16A34A", greenSoft: "#DCFCE7", red: "#DC2626", redSoft: "#FEE2E2", amber: "#D97706" };
}

export function useScanColors() {
  return scanColors(useAppAppearance().dark);
}

/**
 * Height of the on-screen keyboard while it is open. On newer Android phones
 * the app draws edge to edge and the window no longer shrinks for the
 * keyboard, so scroll views add this much room at the bottom. iPhone scroll
 * views use automaticallyAdjustKeyboardInsets instead, so this reports the
 * keyboard as open (1) without adding room.
 */
export function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", (event) => setInset(ios ? 1 : Math.max(1, event.endCoordinates.height)));
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setInset(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  return inset;
}

export function ScanScreen({
  onSubmitBarcode,
  locale = "en",
  successLabel,
  header,
}: {
  onSubmitBarcode: (barcode: string) => Promise<ScanFeedback>;
  locale?: "en" | "ar";
  successLabel?: string;
  /** Shown above the scanner inside the same scroll view (event, mode switch). */
  header?: React.ReactNode;
}) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const c = useScanColors();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraOn, setCameraOn] = useState(false);
  const [asking, setAsking] = useState(false);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [code, setCode] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<ScanFeedback | null>(null);
  const scanInFlight = useRef(false);
  const lastScan = useRef<{ value: string; at: number } | null>(null);
  const { tablet, twoColumns } = useScreen();
  const scrollRef = useRef<ScrollView>(null);
  const manualY = useRef(0);
  const resultY = useRef(0);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);

  // Keep the typed code and Submit button visible above the keyboard.
  const keyboardInset = useKeyboardInset();
  useEffect(() => {
    if (!keyboardInset) return;
    const timer = setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, manualY.current - 12), animated: true }), Platform.OS === "ios" ? 60 : 80);
    return () => clearTimeout(timer);
  }, [keyboardInset]);

  async function submit(raw: string, fromCamera = false) {
    const value = raw.trim();
    if (!value || feedback || scanInFlight.current) return;
    if (fromCamera) {
      const previous = lastScan.current;
      if (previous && previous.value === value && Date.now() - previous.at < 2500) return;
      lastScan.current = { value, at: Date.now() };
    }
    scanInFlight.current = true;
    setBusy(true);
    setNotice("");
    try {
      const next = await onSubmitBarcode(value);
      if (!mounted.current) return;
      setFeedback(next);
      Vibration.vibrate(next.outcome === "success" ? 120 : [0, 140, 90, 140]);
    } catch (error) {
      if (!mounted.current) return;
      setFeedback({ outcome: "invalid", message: error instanceof Error ? error.message : tr("Scan failed.", "تعذر المسح") });
      Vibration.vibrate([0, 140, 90, 140]);
    } finally {
      scanInFlight.current = false;
      if (mounted.current) setBusy(false);
    }
    if (!fromCamera) {
      Keyboard.dismiss();
      setTimeout(() => scrollRef.current?.scrollTo({ y: Math.max(0, resultY.current - 12), animated: true }), 80);
    }
  }

  function next() {
    setFeedback(null);
    setCode("");
    lastScan.current = null;
  }

  async function toggleCamera() {
    if (cameraOn) { setCameraOn(false); return; }
    setNotice("");
    if (!permission?.granted) {
      if (permission && !permission.canAskAgain) {
        setNotice(tr("Camera access is off for iTicket. Turn it on in Settings, then come back.", "الكاميرا غير مفعلة لتطبيق iTicket. فعّلها من الإعدادات ثم عد"));
        Linking.openSettings().catch(() => undefined);
        return;
      }
      setAsking(true);
      try {
        const result = await requestPermission();
        if (!result.granted) {
          setNotice(tr("Camera permission was not given. You can still type the ticket number below.", "لم يتم السماح بالكاميرا. يمكنك كتابة رقم التذكرة بالأسفل"));
          return;
        }
      } catch {
        setNotice(tr("The camera could not start. Type the ticket number below instead.", "تعذر تشغيل الكاميرا. اكتب رقم التذكرة بالأسفل"));
        return;
      } finally {
        if (mounted.current) setAsking(false);
      }
    }
    Keyboard.dismiss();
    setCameraOn(true);
  }

  const resultColor = feedback
    ? feedback.outcome === "success" ? c.green : feedback.outcome === "already_used" || feedback.outcome === "expired" ? c.amber : c.red
    : c.green;
  const resultTitle = feedback
    ? feedback.outcome === "success" ? successLabel || tr("ENTRY APPROVED", "تم السماح بالدخول")
      : feedback.outcome === "already_used" ? tr("ALREADY SCANNED", "تم المسح مسبقاً")
      : feedback.outcome === "expired" ? tr("TICKET EXPIRED", "انتهت صلاحية التذكرة")
      : feedback.outcome === "offline" ? tr("NO CONNECTION", "لا يوجد اتصال")
      : tr("NOT VALID", "غير صالحة")
    : "";
  const text = { writingDirection: ar ? "rtl" as const : "ltr" as const, textAlign: ar ? "right" as const : "left" as const };
  const row = ar ? "row-reverse" as const : "row" as const;

  const manual = (
  <View onLayout={(e) => { manualY.current = e.nativeEvent.layout.y; }} style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={{ flexDirection: row, alignItems: "center", gap: 10 }}>
        <View style={[styles.iconBubble, { backgroundColor: c.cardAlt, borderColor: c.border }]}><Ionicons name="keypad-outline" size={20} color={c.text} /></View>
        <Text style={[styles.cardTitle, { color: c.text, flex: 1 }, text]}>{tr("Type ticket number", "اكتب رقم التذكرة")}</Text>
      </View>
      <TextInput
        accessibilityLabel={tr("Ticket number", "رقم التذكرة")}
        value={code}
        onChangeText={setCode}
        placeholder={tr("e.g. TKT-4BA02A7F9663", "مثال: TKT-4BA02A7F9663")}
        placeholderTextColor={c.muted}
        autoCapitalize="characters"
        autoCorrect={false}
        autoComplete="off"
        spellCheck={false}
        returnKeyType="go"
        onSubmitEditing={() => void submit(code)}
        style={[styles.input, { color: c.text, backgroundColor: c.field, borderColor: c.fieldBorder }]}
      />
      <Text style={[styles.hint, { color: c.muted }, text]}>
        {tr("Type the number printed under the QR code on the ticket. It starts with TKT-. Capital letters and spaces don't matter.", "اكتب الرقم المطبوع تحت رمز QR على التذكرة. يبدأ بـ TKT-. لا يهم استخدام الأحرف الكبيرة أو المسافات")}
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={!code.trim() || busy || !!feedback}
        onPress={() => void submit(code)}
        style={({ pressed }) => [styles.button, { backgroundColor: c.accent, borderColor: c.accent }, (!code.trim() || busy || !!feedback) && { opacity: 0.45 }, pressed && { opacity: 0.85 }]}
      >
        {busy ? <ActivityIndicator color="#FFFFFF" /> : <>
          <Ionicons name="checkmark-circle-outline" size={20} color="#FFFFFF" />
          <Text style={[styles.buttonText, { color: "#FFFFFF" }]}>{tr("Check ticket", "تحقق من التذكرة")}</Text>
        </>}
      </Pressable>
    </View>
  );

  const scanner = <>
    {/* Result first, big and coloured, so door staff see it at a glance. */}
    <View onLayout={(e) => { resultY.current = e.nativeEvent.layout.y; }}>
      {feedback ? (
        <View accessibilityLiveRegion="assertive" style={[styles.result, { backgroundColor: resultColor }]}>
          <Ionicons name={feedback.outcome === "success" ? "checkmark-circle" : feedback.outcome === "offline" ? "cloud-offline" : feedback.outcome === "invalid" ? "close-circle" : "alert-circle"} size={64} color="#FFFFFF" />
          <Text style={styles.resultTitle}>{resultTitle}</Text>
          {feedback.attendeeName ? <Text style={styles.resultName}>{feedback.attendeeName}</Text> : null}
          <Text style={styles.resultMessage}>{feedback.message}</Text>
          <Pressable accessibilityRole="button" onPress={next} style={({ pressed }) => [styles.nextButton, pressed && { opacity: 0.85 }]}>
            <Ionicons name="scan-outline" size={20} color="#0F172A" />
            <Text style={styles.nextText}>{tr("Scan next ticket", "مسح التذكرة التالية")}</Text>
          </Pressable>
        </View>
      ) : null}
    </View>

    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>
      <View style={{ flexDirection: row, alignItems: "center", gap: 10 }}>
        <View style={[styles.iconBubble, { backgroundColor: c.cardAlt, borderColor: c.border }]}><Ionicons name="qr-code-outline" size={20} color={c.text} /></View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }, text]}>{tr("Scan with camera", "المسح بالكاميرا")}</Text>
          <Text style={[styles.cardBody, { color: c.muted }, text]}>{tr("Point the camera at the QR code on the ticket.", "وجّه الكاميرا إلى رمز QR على التذكرة")}</Text>
        </View>
      </View>
      {cameraOn && permission?.granted ? (
        <View style={[styles.cameraWrap, tablet && { height: 440 }]}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing={facing}
            barcodeScannerSettings={{ barcodeTypes: ["qr", "code128", "code39", "ean13"] }}
            onBarcodeScanned={feedback || busy ? undefined : ({ data }) => { void submit(data, true); }}
            onMountError={() => { setCameraOn(false); setNotice(tr("The camera could not start. Type the ticket number below instead.", "تعذر تشغيل الكاميرا. اكتب رقم التذكرة بالأسفل")); }}
          />
          <View pointerEvents="none" style={tablet ? [styles.frame, styles.tabletFrame] : styles.frame} />
          {busy ? <View style={styles.cameraBusy}><ActivityIndicator color="#FFFFFF" size="large" /></View> : null}
        </View>
      ) : null}
      <View style={{ flexDirection: row, gap: 10 }}>
        <Pressable
          accessibilityRole="button"
          disabled={asking}
          onPress={() => void toggleCamera()}
          style={({ pressed }) => [styles.button, { flex: 1, backgroundColor: cameraOn ? c.cardAlt : c.accent, borderColor: cameraOn ? c.border : c.accent }, pressed && { opacity: 0.85 }]}
        >
          {asking ? <ActivityIndicator color="#FFFFFF" /> : <>
            <Ionicons name={cameraOn ? "close-outline" : "camera-outline"} size={20} color={cameraOn ? c.text : "#FFFFFF"} />
            <Text style={[styles.buttonText, { color: cameraOn ? c.text : "#FFFFFF" }]}>{cameraOn ? tr("Close camera", "إغلاق الكاميرا") : tr("Open camera", "فتح الكاميرا")}</Text>
          </>}
        </Pressable>
        {cameraOn ? (
          <Pressable accessibilityRole="button" accessibilityLabel={tr("Switch camera", "تبديل الكاميرا")} onPress={() => setFacing(facing === "back" ? "front" : "back")} style={({ pressed }) => [styles.button, styles.square, { backgroundColor: c.cardAlt, borderColor: c.border }, pressed && { opacity: 0.85 }]}>
            <Ionicons name="camera-reverse-outline" size={22} color={c.text} />
          </Pressable>
        ) : null}
      </View>
      {notice ? <Text accessibilityRole="alert" style={[styles.notice, { color: c.text, backgroundColor: c.redSoft }, text]}>{notice}</Text> : null}
    </View>
  </>;

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1, backgroundColor: c.bg }}
      contentContainerStyle={[styles.content, twoColumns ? { ...page(1180), flexDirection: row, alignItems: "flex-start", gap: 20 } : null, Platform.OS === "android" && keyboardInset > 1 ? { paddingBottom: keyboardInset + 24 } : null]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets
      showsVerticalScrollIndicator={false}
    >
      {/* Held sideways, a tablet has the event on one side and the scanner on the other. */}
      {twoColumns ? <View style={{ flex: 2, gap: 14 }}>{header}{manual}</View> : header}

      {twoColumns ? <View style={{ flex: 3, gap: 14 }}>{scanner}</View> : <>{scanner}{manual}</>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { ...page(), padding: 16, paddingBottom: 120, gap: 14 },
  card: { borderRadius: 18, borderWidth: 1, padding: 16, gap: 14 },
  iconBubble: { width: 40, height: 40, borderRadius: 12, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  cardTitle: { fontSize: 17, fontWeight: "800" },
  cardBody: { fontSize: 13, lineHeight: 19, marginTop: 2 },
  cameraWrap: { height: 320, borderRadius: 16, overflow: "hidden", backgroundColor: "#000000" },
  tabletFrame: { top: 60, bottom: 60, left: "50%", right: undefined, width: 320, marginLeft: -160 },
  frame: { position: "absolute", top: "18%", bottom: "18%", left: "18%", right: "18%", borderWidth: 3, borderColor: "rgba(255,255,255,0.9)", borderRadius: 18 },
  cameraBusy: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.45)", alignItems: "center", justifyContent: "center" },
  button: { minHeight: 52, borderRadius: 14, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, paddingHorizontal: 16 },
  square: { width: 52, paddingHorizontal: 0 },
  buttonText: { fontSize: 16, fontWeight: "800" },
  input: { minHeight: 56, borderWidth: 1.5, borderRadius: 14, paddingHorizontal: 16, fontSize: 18, fontWeight: "700", letterSpacing: 0.5 },
  hint: { fontSize: 13, lineHeight: 19 },
  notice: { fontSize: 14, lineHeight: 20, padding: 12, borderRadius: 12, overflow: "hidden" },
  result: { borderRadius: 20, padding: 22, alignItems: "center", gap: 6 },
  resultTitle: { color: "#FFFFFF", fontSize: 26, fontWeight: "900", letterSpacing: 0.5, textAlign: "center" },
  resultName: { color: "#FFFFFF", fontSize: 19, fontWeight: "800", textAlign: "center" },
  resultMessage: { color: "#FFFFFF", fontSize: 15, lineHeight: 21, textAlign: "center", opacity: 0.95 },
  nextButton: { marginTop: 10, minHeight: 50, alignSelf: "stretch", borderRadius: 14, backgroundColor: "#FFFFFF", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 },
  nextText: { color: "#0F172A", fontSize: 16, fontWeight: "800" },
});
