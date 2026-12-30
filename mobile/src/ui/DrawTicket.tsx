import React, { useState } from "react";
import { Modal, Pressable, StatusBar, View, useWindowDimensions } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./typography";
import type { DrawEntry } from "../api/ticketDraw";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";

const INK = "#14193A", LABEL = "#6B7394", PURPLE = "#4C2FD6", LINE = "#C9CDE6";

type Ticket = { locale: AppLocale; prize: string; title: string; date: string; venue: string; entry: DrawEntry; conditions: string[] };

/** The "i" of the iTicket logo: a dot, and a stem with a foot. */
function LogoI({ height, color = "white" }: { height: number; color?: string }) {
  const unit = height / 100;
  const part = { position: "absolute", backgroundColor: color } as const;
  return <View style={{ width: unit * 52, height, transform: [{ rotate: "-14deg" }] }}>
    <View style={{ ...part, top: 0, left: 0, width: unit * 31, height: unit * 31, borderRadius: unit * 16 }} />
    <View style={{ ...part, top: unit * 38, left: unit * 4, width: unit * 23, height: unit * 62, borderRadius: unit * 11.5 }} />
    <View style={{ ...part, bottom: 0, left: unit * 4, width: unit * 44, height: unit * 18, borderRadius: unit * 9 }} />
  </View>;
}

/** A white ticket lying down like a boarding pass: a band in the logo's colours, the details, and a part to tear off with the reference number. `size` 1 fits a phone held upright; `page` is the colour behind it, seen through the notches. */
function Pass({ locale, prize, title, date, venue, entry, conditions, size: k, page }: Ticket & { size: number; page: string }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const [height, setHeight] = useState(0);
  const notch = 9 * k, tall = ar ? 1.18 : 1;
  const text = (value: string, size: number, color: string, weight: "700" | "800" | "900", lines = 1, textAlign: "left" | "right" | "center" = align) =>
    <Text maxFontSizeMultiplier={1} numberOfLines={lines} adjustsFontSizeToFit={lines === 1} minimumFontScale={0.6} style={{ color, fontSize: size * k, lineHeight: size * 1.36 * tall * k, fontWeight: weight, textAlign }}>{value}</Text>;
  const detail = (label: string, value: string, flex?: number) => <View style={flex ? { flex, minWidth: 0 } : undefined}>{text(label, 8.5, LABEL, "700")}{text(value, 12, INK, "900")}</View>;
  const edge = { position: "absolute", width: notch * 2, height: notch * 2, borderRadius: notch, backgroundColor: page, borderWidth: 1, borderColor: LINE } as const;

  return <View style={{ borderRadius: 16 * k, backgroundColor: "white", borderWidth: 1, borderColor: LINE, overflow: "hidden" }}>
    <LinearGradient colors={["#3B6CF6", "#6D28D9"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ flexDirection: row, alignItems: "center", justifyContent: "space-between", paddingHorizontal: 14 * k, height: 36 * k }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 * k }}><LogoI height={18 * k} />{text("iTicket", 15, "white", "900")}</View>
      {text(tr("Draw ticket", "تذكرة السحب"), 11.5, "white", "900")}
    </LinearGradient>

    <View style={{ flexDirection: row }}>
      <View style={{ flex: 1, minWidth: 0, paddingHorizontal: 14 * k, paddingVertical: 10 * k, gap: 7 * k }}>
        <View>{text(prize, 21, PURPLE, "900")}{text(title, 12.5, INK, "900")}</View>
        <View style={{ flexDirection: row, gap: 8 * k }}>{detail(tr("Name", "الاسم"), entry.name, 1.5)}{detail(tr("Date", "التاريخ"), date, 1)}</View>
        <View style={{ flexDirection: row, gap: 8 * k }}>{detail(tr("Mobile", "الهاتف"), `\u200E${entry.phone}`, 1)}{detail("Instagram", `\u200E@${entry.instagram}`, 1)}</View>
        {detail(tr("Place", "المكان"), venue)}
      </View>
      <View onLayout={(event) => setHeight(event.nativeEvent.layout.height)} style={{ width: 2 * k, alignItems: "center", justifyContent: "center", gap: 5 * k }}>
        {Array.from({ length: Math.max(0, Math.floor((height - 8 * k) / (11 * k))) }, (_, index) => <View key={index} style={{ width: 1.6 * k, height: 6 * k, borderRadius: k, backgroundColor: "#A9B0D3" }} />)}
      </View>
      <View style={{ width: 104 * k, paddingHorizontal: 9 * k, paddingVertical: 10 * k, alignItems: "center", justifyContent: "space-between", backgroundColor: "#F6F6FF" }}>
        <View style={{ width: 46 * k, height: 46 * k, borderRadius: 14 * k, overflow: "hidden" }}><LinearGradient colors={["#3B6CF6", "#6D28D9"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flex: 1, alignItems: "center", justifyContent: "center" }}><LogoI height={27 * k} /></LinearGradient></View>
        <View style={{ width: "100%" }}>{text(tr("Reference number", "الرقم المرجعي"), 8.5, LABEL, "700", 1, "center")}{text(`\u200E${entry.reference ?? ""}`, ar ? 14 : 15, PURPLE, "900", 1, "center")}</View>
        <View style={{ width: "100%" }}>{text(tr("You're in the draw. Good luck!", "أنت مشارك في السحب. حظًا موفقًا!"), 9.5, "#15803D", "900", 2, "center")}</View>
      </View>
    </View>

    <View style={{ flexDirection: "row", gap: 5 * k, height: 1.6 * k, marginHorizontal: notch + 4 * k, overflow: "hidden" }}>
      {Array.from({ length: 90 }, (_, index) => <View key={index} style={{ width: 6 * k, height: 1.6 * k, borderRadius: k, backgroundColor: "#A9B0D3", flexShrink: 0 }} />)}
    </View>
    <View style={{ paddingHorizontal: 14 * k, paddingTop: 9 * k, paddingBottom: 11 * k }}>
      <Text maxFontSizeMultiplier={1} style={{ color: "#3F4668", fontSize: 10 * k, lineHeight: 15 * tall * k, fontWeight: "600", textAlign: align }}><Text style={{ color: PURPLE, fontWeight: "900" }}>{tr("Conditions: ", "الشروط: ")}</Text>{conditions.join(" ")}</Text>
      <View pointerEvents="none" style={{ ...edge, top: -notch, left: -notch }} />
      <View pointerEvents="none" style={{ ...edge, top: -notch, right: -notch }} />
    </View>
    <View pointerEvents="none" style={{ ...edge, top: -notch, [ar ? "left" : "right"]: 105 * k - notch }} />
  </View>;
}

/** The person's place in the draw as a ticket. Pressing it opens it big, sideways over the whole screen. */
export function DrawTicket(ticket: Ticket) {
  const { dark } = useAppAppearance();
  const screen = useWindowDimensions();
  const [big, setBig] = useState(false);
  const [width, setWidth] = useState(0);
  const ar = ticket.locale === "ar";
  const upright = screen.height > screen.width;
  const long = Math.max(screen.width, screen.height), short = Math.min(screen.width, screen.height);
  // Less than the screen, so the ticket stays clear of the phone's own bars and the close button.
  const wide = Math.min(long - 152, 900), size = Math.min(wide / 470, (short - 24) / (ar ? 325 : 292));
  return <>
    <Pressable testID="draw-ticket" accessibilityRole="button" accessibilityHint={ar ? "يفتح التذكرة بحجم كبير" : "Opens the ticket big"} onPress={() => setBig(true)} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width ? <Pass {...ticket} size={Math.min(width / 376, 1.7)} page={dark ? "#111111" : "#FFFFFF"} /> : null}
      <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", justifyContent: "center", gap: 7, paddingTop: 9 }}><Feather name="maximize-2" size={14} color={dark ? "#CBD5E1" : "#475569"} /><Text style={{ color: dark ? "#CBD5E1" : "#475569", fontSize: 13, fontWeight: "800" }}>{ar ? "اضغط لتكبير التذكرة" : "Tap to see it big"}</Text></View>
    </Pressable>
    <Modal visible={big} animationType="fade" statusBarTranslucent supportedOrientations={["portrait", "landscape"]} onRequestClose={() => setBig(false)}>
      <StatusBar barStyle="light-content" />
      <Pressable testID="draw-ticket-big" accessibilityRole="button" accessibilityLabel={ar ? "إغلاق" : "Close"} onPress={() => setBig(false)} style={{ flex: 1, backgroundColor: "#0B1030", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
        <View style={{ width: wide, transform: upright ? [{ rotate: "90deg" }] : [] }}><Pass {...ticket} size={size} page="#0B1030" /></View>
        <View style={{ position: "absolute", bottom: 26, left: 22, width: 44, height: 44, borderRadius: 22, backgroundColor: "#FFFFFF26", alignItems: "center", justifyContent: "center" }}><Feather name="x" size={22} color="white" /></View>
      </Pressable>
    </Modal>
  </>;
}
