import React, { useEffect, useRef, useState } from "react";
import {
  Linking,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  Vibration,
  useWindowDimensions,
  View,
} from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Ionicons } from "@expo/vector-icons";
import { FadeSlideIn, usePulseAnimation } from "../ui/motion";
import {
  PremiumButton,
  PremiumCard,
  PremiumField,
  PremiumNotice,
  PremiumPill,
  SectionHeading,
} from "../ui/primitives";
import { palette, radii, spacing } from "../ui/theme";

type ScanFeedback = {
  outcome: "success" | "already_used" | "expired" | "invalid" | "offline";
  attendeeName?: string;
  message: string;
};

export function ScanScreen({
  onSubmitBarcode,
  locale = "en",
  successLabel,
}: {
  onSubmitBarcode: (barcode: string) => Promise<ScanFeedback>;
  locale?: "en" | "ar";
  successLabel?: string;
}) {
  const tr = (en: string, ar: string) => locale === "ar" ? ar : en;
  const { width } = useWindowDimensions();
  const [permission, requestPermission] = useCameraPermissions();
  const [cameraMode, setCameraMode] = useState(false);
  const [facing, setFacing] = useState<"back" | "front">("back");
  const [barcodeInput, setBarcodeInput] = useState("");
  const [lastMessage, setLastMessage] = useState("");
  const [lastFeedback, setLastFeedback] = useState<ScanFeedback | null>(null);
  const [locked, setLocked] = useState(false);
  const scanInFlight = useRef(false);
  const unlockTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (unlockTimer.current) clearTimeout(unlockTimer.current); }, []);
  const pulse = usePulseAnimation(cameraMode);

  const hasPermission = permission?.granted ?? false;
  const cameraHeight = Math.max(360, Math.min(560, width * (Platform.OS === "web" ? 0.48 : 0.9)));

  async function submit(barcode: string) {
    if (!barcode || locked || lastFeedback || scanInFlight.current) return;
    scanInFlight.current = true;
    setLocked(true);
    try {
      const feedback = await onSubmitBarcode(barcode);
      setLastFeedback(feedback);
      setLastMessage(feedback.message);
      Vibration.vibrate(feedback.outcome === "success" ? 120 : [0, 140, 90, 140]);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Scan failed";
      setLastFeedback({ outcome: "invalid", message });
      setLastMessage(message);
      Vibration.vibrate([0, 140, 90, 140]);
    } finally {
      unlockTimer.current = setTimeout(() => { scanInFlight.current = false; setLocked(false); }, 900);
    }
  }

  async function toggleCamera() {
    if (!cameraMode && !hasPermission) {
      // If permission was permanently denied, requestPermission() resolves
      // immediately without a prompt — send the user to Settings instead of
      // leaving them stuck in manual mode with no path forward.
      if (permission && !permission.canAskAgain) {
        setLastMessage(tr("Camera access is blocked. Enable it in Settings to scan.", "الوصول إلى الكاميرا محظور. فعّل الكاميرا من إعدادات الجهاز للمسح"));
        Linking.openSettings().catch(() => undefined);
        return;
      }
      const result = await requestPermission();
      if (!result.granted) {
        setLastMessage(
          result.canAskAgain
            ? "Camera permission denied."
            : "Camera access is blocked. Enable it in Settings to scan."
        );
        return;
      }
    }
    setCameraMode((value) => !value);
  }

  function feedbackCard() {
    if (!lastFeedback) return null;
    return (
      <View
        style={[
          styles.resultCard,
          lastFeedback.outcome === "success"
            ? styles.resultSuccess
            : lastFeedback.outcome === "already_used" || lastFeedback.outcome === "expired"
              ? styles.resultWarning
              : styles.resultError,
        ]}
      >
        <Text style={styles.resultTitle}>
          {lastFeedback.outcome === "success"
            ? successLabel || tr("ENTRY APPROVED", "تم السماح بالدخول")
            : lastFeedback.outcome === "already_used"
              ? tr("ALREADY SCANNED", "تم المسح مسبقاً")
              : lastFeedback.outcome === "expired"
                ? tr("TICKET EXPIRED", "انتهت صلاحية التذكرة")
                : lastFeedback.outcome === "offline"
                  ? tr("SCAN UNAVAILABLE", "المسح غير متاح")
                  : tr("SCAN NOT VALID", "التذكرة غير صالحة")}
        </Text>
        {lastFeedback.attendeeName ? <Text style={styles.resultName}>{lastFeedback.attendeeName}</Text> : null}
        <Text style={styles.resultMessage}>{lastFeedback.message}</Text>
      </View>
    );
  }

  function toggleFacing() {
    setFacing((current) => (current === "back" ? "front" : "back"));
    setLastMessage(`Switched to ${facing === "back" ? "front" : "back"} lens`);
  }

  return (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
    >
      <FadeSlideIn>
        <PremiumCard tone="dark" style={styles.hero}>
          <View style={styles.heroRow}>
            <SectionHeading
              eyebrow={tr("Scanning", "المسح")}
              title={tr("Ticket capture", "مسح التذكرة")}
              body={tr("Scan a QR code or enter the barcode manually.", "امسح رمز الاستجابة السريعة أو أدخل الرمز يدوياً")}
            />
            <PremiumPill label={cameraMode ? tr("Camera Live", "الكاميرا مباشرة") : tr("Manual Mode", "الوضع اليدوي")} tone="live" />
          </View>
        </PremiumCard>
      </FadeSlideIn>

      <FadeSlideIn delay={70}>
        <View style={styles.controls}>
          <View style={styles.control}>
            <PremiumButton
              label={cameraMode ? tr("Hide Camera", "إخفاء الكاميرا") : tr("Use Camera", "استخدام الكاميرا")}
              icon={cameraMode ? "eye-off-outline" : "camera-outline"}
              tone="secondary"
              onPress={toggleCamera}
            />
          </View>
          {cameraMode && hasPermission ? (
            <View style={styles.control}>
              <PremiumButton
                label={facing === "back" ? tr("Use front lens", "استخدام الكاميرا الأمامية") : tr("Use back lens", "استخدام الكاميرا الخلفية")}
                icon="camera-reverse-outline"
                tone="ghost"
                onPress={toggleFacing}
              />
            </View>
          ) : null}
        </View>
      </FadeSlideIn>

      {cameraMode && hasPermission ? (
        <FadeSlideIn delay={100}>
          <PremiumCard style={styles.cameraShell}>
            <View style={styles.cameraStatus}>
              <Text style={styles.cameraStatusText}>{tr("Live scanner ready", "الماسح جاهز")}</Text>
              <View
                style={[
                  styles.cameraPulse,
                  { opacity: pulse.opacity, transform: [{ scale: pulse.scale }] },
                ]}
              />
            </View>
            <View style={[styles.cameraWrap, { height: cameraHeight }]}>
              <CameraView
                key={`camera-${facing}`}
                style={StyleSheet.absoluteFillObject}
                facing={facing}
                barcodeScannerSettings={{
                  barcodeTypes: ["qr", "code128", "code39", "ean13", "ean8", "upc_a", "upc_e"],
                }}
                onBarcodeScanned={({ data }) => submit(data)}
              />
              {lastFeedback ? (
                <View
                  style={[
                    styles.resultOverlay,
                    lastFeedback.outcome === "success" ? styles.resultOverlaySuccess : styles.resultOverlayError,
                  ]}
                >
                  <Ionicons
                    name={lastFeedback.outcome === "success" ? "checkmark-circle" : "alert-circle"}
                    size={72}
                    color="#fff"
                  />
                  <Text style={styles.overlayTitle}>
                    {lastFeedback.outcome === "success" ? successLabel || tr("TICKET VALID", "التذكرة صالحة") : lastFeedback.outcome === "already_used" ? tr("ALREADY SCANNED", "تم المسح مسبقاً") : tr("SCAN REJECTED", "تم رفض المسح")}
                  </Text>
                  {lastFeedback.attendeeName ? <Text style={styles.overlayName}>{lastFeedback.attendeeName}</Text> : null}
                  <Text style={styles.overlayMessage}>{lastFeedback.message}</Text>
                  <PremiumButton
                    label={tr("Scan next ticket", "مسح التذكرة التالية")}
                    icon="scan-outline"
                    tone="secondary"
                    onPress={() => {
                      setLastFeedback(null);
                      setLastMessage("");
                    }}
                  />
                </View>
              ) : null}
            </View>
          </PremiumCard>
        </FadeSlideIn>
      ) : null}

      {feedbackCard()}
      {lastFeedback && !cameraMode ? <PremiumButton label={tr("Scan next ticket", "مسح التذكرة التالية")} onPress={() => { setLastFeedback(null); setLastMessage(""); setBarcodeInput(""); }} /> : null}

      <FadeSlideIn delay={130}>
        <PremiumCard style={styles.manualCard}>
          <PremiumField
            label={tr("Manual Barcode Entry", "إدخال الرمز يدوياً")}
            value={barcodeInput}
            onChangeText={setBarcodeInput}
            placeholder={tr("Enter barcode", "أدخل الرمز")}
          />
          <PremiumButton label={tr("Submit Barcode", "إرسال الرمز")} icon="checkmark-circle-outline" onPress={() => submit(barcodeInput)} />
          {!lastFeedback && lastMessage ? <PremiumNotice text={lastMessage} /> : null}
        </PremiumCard>
      </FadeSlideIn>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
    backgroundColor: "transparent",
  },
  content: {
    padding: spacing.xl,
    paddingBottom: spacing.xxl * 2.5,
    gap: spacing.md,
  },
  container: {
    flex: 1,
    backgroundColor: "transparent",
    padding: spacing.xl,
    gap: spacing.md,
  },
  hero: {
    backgroundColor: palette.bgElevated,
    borderColor: "rgba(255,255,255,0.12)",
  },
  heroRow: {
    gap: spacing.md,
  },
  controls: {
    flexDirection: "row",
    gap: spacing.md,
    flexWrap: "wrap",
  },
  control: {
    flex: 1,
    minWidth: 220,
  },
  cameraShell: {
    gap: spacing.md,
    padding: spacing.md,
  },
  cameraStatus: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cameraStatusText: {
    color: palette.text,
    fontSize: 14,
    fontWeight: "800",
  },
  cameraPulse: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: palette.accentLive,
  },
  cameraWrap: {
    borderRadius: radii.lg,
    overflow: "hidden",
    backgroundColor: palette.bgElevated,
  },
  manualCard: {
    gap: spacing.md,
  },
  resultCard: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  resultSuccess: {
    backgroundColor: "#0b6b46",
    borderColor: "#35e49a",
  },
  resultWarning: {
    backgroundColor: "#72500a",
    borderColor: "#f4c542",
  },
  resultError: {
    backgroundColor: "#7a1f2b",
    borderColor: "#ff7180",
  },
  resultTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "900",
    letterSpacing: 1,
  },
  resultName: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "800",
  },
  resultMessage: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  resultOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    gap: spacing.sm,
  },
  resultOverlaySuccess: {
    backgroundColor: "rgba(5, 137, 82, 0.97)",
  },
  resultOverlayError: {
    backgroundColor: "rgba(170, 24, 43, 0.98)",
  },
  overlayTitle: {
    color: "#fff",
    fontSize: 25,
    fontWeight: "900",
    textAlign: "center",
    letterSpacing: 1,
  },
  overlayName: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "800",
    textAlign: "center",
  },
  overlayMessage: {
    color: "#fff",
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
    marginBottom: spacing.sm,
  },
});
