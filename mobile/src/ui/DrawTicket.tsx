import React, { useState } from "react";
import { View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { Text } from "./typography";
import type { DrawEntry } from "../api/ticketDraw";
import { useAppAppearance } from "../features/appAppearance";
import type { AppLocale } from "../features/nativeMarketplace";

const NOTCH = 15;
const SOFT = "#D9DEFF", GOLD = "#FFD95A";

/** The "i" of the iTicket logo: a dot, and a stem with a foot. */
function LogoI({ height, color = "white" }: { height: number; color?: string }) {
  const unit = height / 100;
  const part = { position: "absolute", backgroundColor: color } as const;
  return <View style={{ width: unit * 52, height }}>
    <View style={{ ...part, top: 0, left: 0, width: unit * 31, height: unit * 31, borderRadius: unit * 16 }} />
    <View style={{ ...part, top: unit * 38, left: unit * 4, width: unit * 23, height: unit * 62, borderRadius: unit * 11.5 }} />
    <View style={{ ...part, bottom: 0, left: unit * 4, width: unit * 44, height: unit * 18, borderRadius: unit * 9 }} />
  </View>;
}

/** The person's place in the draw, drawn as one big ticket like the one in the logo: blue to purple, round corners, a tear line with a notch on each side. */
export function DrawTicket({ locale, prize, title, date, venue, entry, conditions }: { locale: AppLocale; prize: string; title: string; date: string; venue: string; entry: DrawEntry; conditions: string[] }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const [width, setWidth] = useState(0);
  // The notches show the page behind the ticket.
  const page = dark ? "#111111" : "#FFFFFF";
  const notch = { position: "absolute", top: 0, width: NOTCH * 2, height: NOTCH * 2, borderRadius: NOTCH, backgroundColor: page } as const;
  const detail = (label: string, value: string, ltr = false) => <View style={{ flexGrow: 1, flexBasis: "42%", gap: 1 }}>
    <Text style={{ color: SOFT, fontSize: 11, lineHeight: 17, fontWeight: "700", textAlign: align }}>{label}</Text>
    <Text style={{ color: "white", fontSize: 16, lineHeight: ar && !ltr ? 27 : 23, fontWeight: "900", textAlign: align }}>{ltr ? `\u200E${value}` : value}</Text>
  </View>;

  return <LinearGradient testID="draw-ticket" colors={["#3B6CF6", "#5140E6", "#6D28D9"]} locations={[0, 0.5, 1]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} style={{ borderRadius: 30, overflow: "hidden" }}>
    <View pointerEvents="none" style={{ position: "absolute", top: 34, [ar ? "left" : "right"]: 8, opacity: 0.12, transform: [{ rotate: "-14deg" }] }}><LogoI height={190} /></View>

    <View style={{ padding: 20, paddingBottom: 14, gap: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", ...(ar ? { flexDirection: "row-reverse" } : {}) }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}><View style={{ transform: [{ rotate: "-14deg" }] }}><LogoI height={26} /></View><Text style={{ color: "white", fontSize: 20, fontWeight: "900", letterSpacing: -0.8 }}>iTicket</Text></View>
        <View style={{ backgroundColor: GOLD, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 }}><Text style={{ color: "#1E1B4B", fontSize: 12, lineHeight: 18, fontWeight: "900" }}>{tr("Draw ticket", "تذكرة السحب")}</Text></View>
      </View>

      <View style={{ gap: 3 }}>
        <Text accessibilityRole="header" style={{ color: GOLD, fontSize: 34, lineHeight: ar ? 54 : 41, fontWeight: "900", textAlign: align }}>{prize}</Text>
        <Text style={{ color: "white", fontSize: 19, lineHeight: ar ? 31 : 26, fontWeight: "900", textAlign: align }}>{title}</Text>
        <Text style={{ color: SOFT, fontSize: 13, lineHeight: 21, fontWeight: "700", textAlign: align }}>{`${date} · ${venue}`}</Text>
      </View>

      {entry.reference ? <View style={{ backgroundColor: "white", borderRadius: 18, paddingVertical: 11, paddingHorizontal: 16, alignItems: "center" }}>
        <Text style={{ color: "#5B6480", fontSize: 11, lineHeight: 17, fontWeight: "800" }}>{tr("Your reference number", "رقمك المرجعي")}</Text>
        <Text selectable style={{ color: "#4C2FD6", fontSize: 30, lineHeight: 38, fontWeight: "900", letterSpacing: 3 }}>{`\u200E${entry.reference}`}</Text>
      </View> : null}

      <View style={{ flexDirection: row, flexWrap: "wrap", columnGap: 14, rowGap: 11 }}>
        <View style={{ width: "100%" }}>{detail(tr("Name", "الاسم"), entry.name)}</View>
        {detail(tr("Mobile", "الهاتف"), entry.phone, true)}
        {detail("Instagram", `@${entry.instagram}`, true)}
      </View>

      <View accessibilityRole="alert" style={{ flexDirection: row, alignItems: "center", gap: 8 }}><Feather name="check-circle" size={19} color="#86EFAC" /><Text style={{ flex: 1, color: "white", fontSize: 15, lineHeight: 24, fontWeight: "900", textAlign: align }}>{tr("You're in the draw. Good luck!", "أنت مشارك في السحب. حظًا موفقًا!")}</Text></View>
    </View>

    <View style={{ height: NOTCH * 2, flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingHorizontal: NOTCH + 10, overflow: "hidden" }}>
      {Array.from({ length: Math.max(0, Math.floor((width - 50 + 8) / 19)) }, (_, index) => <View key={index} style={{ width: 11, height: 4, borderRadius: 2, backgroundColor: "#FFFFFFE6" }} />)}
      <View style={{ ...notch, left: -NOTCH }} /><View style={{ ...notch, right: -NOTCH }} />
    </View>

    <View style={{ padding: 20, paddingTop: 10, gap: 7 }}>
      <Text accessibilityRole="header" style={{ color: GOLD, fontSize: 13, lineHeight: 21, fontWeight: "900", textAlign: align }}>{tr("Conditions", "الشروط")}</Text>
      {conditions.map((condition) => <View key={condition} style={{ flexDirection: row, gap: 8 }}><View style={{ width: 5, height: 5, borderRadius: 3, marginTop: 8, backgroundColor: GOLD }} /><Text style={{ flex: 1, color: "white", fontSize: 13, lineHeight: 21, fontWeight: "600", textAlign: align }}>{condition}</Text></View>)}
    </View>
  </LinearGradient>;
}
