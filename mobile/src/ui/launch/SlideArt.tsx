import React, { useEffect, useMemo, useRef } from "react";
import { Animated, Easing, Image, Platform, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { Picture } from "../Picture";
import { Text } from "../typography";
import { QrCode } from "../QrCode";

const native = Platform.OS !== "web";
type ArtProps = { width: number; height: number; active: boolean; ar: boolean };

/** Plays 0 to 1 each time the slide comes into view. */
function useReveal(active: boolean, duration: number, delay = 150) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) { value.setValue(0); return; }
    const animation = Animated.timing(value, { toValue: 1, duration, delay, easing: Easing.linear, useNativeDriver: native });
    animation.start();
    return () => animation.stop();
  }, [active, delay, duration, value]);
  return value;
}
function useLoop(active: boolean, duration: number, swing = false) {
  const value = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!active) return;
    value.setValue(0);
    const go = (toValue: number) => Animated.timing(value, { toValue, duration, easing: swing ? Easing.inOut(Easing.quad) : Easing.linear, useNativeDriver: native });
    const animation = Animated.loop(swing ? Animated.sequence([go(1), go(0)]) : go(1));
    animation.start();
    return () => animation.stop();
  }, [active, duration, swing, value]);
  return value;
}
const at = (value: Animated.Value, inputRange: number[], outputRange: number[]) => value.interpolate({ inputRange, outputRange, extrapolate: "clamp" });

const TILES: [string, string][] = [["#3D6BF5", "#6D28D9"], ["#0E7490", "#22D3EE"], ["#1E3A8A", "#3D6BF5"], ["#5B21B6", "#8B5CF6"], ["#155E75", "#0891B2"], ["#312E81", "#4F46E5"]];

/** Three slanted columns of real event posters drifting past each other. */
export function PostersArt({ width, height, active, posters }: ArtProps & { posters: string[] }) {
  const drift = useLoop(active, 26000);
  const gap = 12;
  const tile = Math.max(118, Math.round(width * 0.4));
  const tall = Math.round(tile * 1.25);
  const step = tall + gap;
  const perColumn = 3;
  const loop = step * perColumn;
  const copies = Math.ceil((height * 1.5) / loop) + 1;
  return <View style={{ width, height, backgroundColor: "#0A1020", overflow: "hidden" }}>
    <View style={{ position: "absolute", left: (width - (tile * 3 + gap * 2)) / 2, top: -height * 0.25, height: height * 1.5, flexDirection: "row", gap, transform: [{ rotate: "-14deg" }] }}>
      {[0, 1, 2].map((column) => <Animated.View key={column} style={{ width: tile, gap, marginTop: column === 1 ? -step * 0.5 : 0, transform: [{ translateY: drift.interpolate({ inputRange: [0, 1], outputRange: column === 1 ? [-loop, 0] : [0, -loop] }) }] }}>
        {Array.from({ length: perColumn * copies }, (_, n) => {
          const index = column * perColumn + (n % perColumn);
          const uri = posters.length ? posters[index % posters.length] : null;
          return <LinearGradient key={n} colors={TILES[index % TILES.length]} style={{ width: tile, height: tall, borderRadius: 16, overflow: "hidden" }}>
            {uri ? <Picture uri={uri} width={tall * 16 / 9} resizeMode="cover" style={{ width: tile, height: tall }} /> : null}
          </LinearGradient>;
        })}
      </Animated.View>)}
    </View>
  </View>;
}

const ROWS = 6, SEATS = 11, PICK = { row: 3, seat: 6 };
const taken = (row: number, seat: number) => (row * 7 + seat * 5 + row * seat) % 4 === 0;

/** Seats fill in around a stage, then one is picked. */
export function SeatsArt({ width, height, active, ar }: ArtProps) {
  const reveal = useReveal(active, 1900);
  const pulse = useLoop(active, 1300);
  const seats = useMemo(() => {
    const list: { x: number; y: number; row: number; seat: number; turn: number }[] = [];
    const inner = Math.min(width * 0.36, height * 0.4);
    const rowGap = Math.min(46, (height * 0.88 - inner) / ROWS);
    for (let row = 0; row < ROWS; row += 1) for (let seat = 0; seat < SEATS; seat += 1) {
      const radius = inner + row * rowGap;
      const turn = ((seat - (SEATS - 1) / 2) / (SEATS - 1)) * 104;
      const angle = (turn * Math.PI) / 180;
      list.push({ x: width / 2 + Math.sin(angle) * radius, y: height * 0.04 + Math.cos(angle) * radius, row, seat, turn });
    }
    return list;
  }, [height, width]);
  const size = Math.min(26, width * 0.064, height * 0.075);
  const pick = seats.find((item) => item.row === PICK.row && item.seat === PICK.seat)!;
  return <View style={{ width, height, backgroundColor: "#0A1020", overflow: "hidden" }}>
    <LinearGradient colors={["rgba(92,61,245,0.55)", "rgba(92,61,245,0)"]} style={{ position: "absolute", top: 0, left: 0, right: 0, height: height * 0.6 }} />
    <View style={{ position: "absolute", top: height * 0.09, left: width * 0.27, width: width * 0.46, height: 34, borderRadius: 10, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center" }}>
      <Text maxFontSizeMultiplier={1.1} style={{ color: "#0A1020", fontWeight: "800", fontSize: 13 }}>{ar ? "المسرح" : "Stage"}</Text>
    </View>
    {seats.map((item) => {
      const start = item.row * 0.07;
      const gone = taken(item.row, item.seat);
      return <Animated.View key={`${item.row}-${item.seat}`} style={{ position: "absolute", left: item.x - size / 2, top: item.y - size / 2, width: size, height: size, borderRadius: size * 0.3, borderBottomLeftRadius: size * 0.5, borderBottomRightRadius: size * 0.5, backgroundColor: gone ? "#26304D" : "#4C6FFF", opacity: at(reveal, [start, start + 0.14], [0, 1]), transform: [{ translateY: at(reveal, [start, start + 0.14], [14, 0]) }, { rotate: `${-item.turn}deg` }] }} />;
    })}
    <Animated.View style={{ position: "absolute", left: pick.x - size, top: pick.y - size, width: size * 2, height: size * 2, borderRadius: size, borderWidth: 2, borderColor: "#22D3EE", opacity: Animated.multiply(at(reveal, [0.62, 0.7], [0, 1]), at(pulse, [0, 1], [0.9, 0])), transform: [{ scale: at(pulse, [0, 1], [0.7, 1.7]) }] }} />
    <Animated.View style={{ position: "absolute", left: pick.x - size * 0.75, top: pick.y - size * 0.75, width: size * 1.5, height: size * 1.5, borderRadius: size * 0.5, backgroundColor: "#22D3EE", alignItems: "center", justifyContent: "center", opacity: at(reveal, [0.6, 0.64], [0, 1]), transform: [{ scale: at(reveal, [0.6, 0.7, 0.78], [0.4, 1.2, 1]) }] }}>
      <Feather name="check" size={size} color="#0A1020" />
    </Animated.View>
    <Animated.View style={{ position: "absolute", left: pick.x - 60, width: 120, top: pick.y - size * 1.2 - 38, alignItems: "center", opacity: at(reveal, [0.74, 0.84], [0, 1]), transform: [{ translateY: at(reveal, [0.74, 0.88], [10, 0]) }] }}>
      <View style={{ backgroundColor: "#FFFFFF", borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 }}><Text maxFontSizeMultiplier={1.1} style={{ color: "#0A1020", fontWeight: "800", fontSize: 13 }}>{ar ? "مقعدك" : "Your seat"}</Text></View>
      <View style={{ width: 10, height: 10, marginTop: -6, backgroundColor: "#FFFFFF", transform: [{ rotate: "45deg" }] }} />
    </Animated.View>
  </View>;
}

/** A ticket swings in, its QR code is scanned and entry is approved. */
export function TicketArt({ width, height, active, ar }: ArtProps) {
  const reveal = useReveal(active, 2600);
  const sway = useLoop(active, 2600, true);
  const qr = Math.min(width * 0.54, height * 0.42);
  const card = qr + 56;
  return <LinearGradient colors={["#3D6BF5", "#6D28D9"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, height, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    <Animated.View style={{ width: card, borderRadius: 24, backgroundColor: "#FFFFFF", alignItems: "center", paddingTop: 18, opacity: at(reveal, [0, 0.1], [0, 1]), transform: [
      { translateY: at(reveal, [0, 0.2, 0.28], [height * 0.5, -8, 0]) },
      { rotate: sway.interpolate({ inputRange: [0, 1], outputRange: ["-5deg", "-2deg"] }) },
    ] }}>
      <View><QrCode value="https://www.iticket.info" size={qr} />
        <Animated.View style={{ position: "absolute", left: 4, right: 4, top: 0, height: 3, borderRadius: 2, backgroundColor: "#0891B2", opacity: at(reveal, [0.3, 0.33, 0.62, 0.65], [0, 1, 1, 0]), transform: [{ translateY: at(reveal, [0.3, 0.46, 0.62], [qr * 0.08, qr * 0.9, qr * 0.08]) }] }} />
      </View>
      <View style={{ width: "100%", height: 26, justifyContent: "center" }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginHorizontal: 20 }}>{Array.from({ length: 13 }, (_, n) => <View key={n} style={{ width: 6, height: 2, backgroundColor: "#CBD5E1" }} />)}</View>
        <View style={{ position: "absolute", left: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: "#4D4CEB" }} />
        <View style={{ position: "absolute", right: -11, width: 22, height: 22, borderRadius: 11, backgroundColor: "#5A3EE2" }} />
      </View>
      <View style={{ height: 50, alignItems: "center", justifyContent: "center", alignSelf: "stretch" }}>
        <Animated.View style={{ position: "absolute", opacity: at(reveal, [0.64, 0.68], [1, 0]) }}><Text maxFontSizeMultiplier={1.1} style={{ color: "#53647A", fontWeight: "700", fontSize: 14 }}>{ar ? "امسح للدخول" : "Scan to enter"}</Text></Animated.View>
        <Animated.View style={{ position: "absolute", flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8, opacity: at(reveal, [0.67, 0.71], [0, 1]), transform: [{ scale: at(reveal, [0.67, 0.74, 0.8], [0.6, 1.1, 1]) }] }}>
          <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "#15A06A", alignItems: "center", justifyContent: "center" }}><Feather name="check" size={16} color="#FFFFFF" /></View>
          <Text maxFontSizeMultiplier={1.1} style={{ color: "#0A1020", fontWeight: "800", fontSize: 16 }}>{ar ? "تفضل بالدخول" : "You're in"}</Text>
        </Animated.View>
      </View>
    </Animated.View>
  </LinearGradient>;
}

const GUESTS = [
  { en: "You", ar: "أنت", color: "#5C3DF5" },
  { en: "Sara", ar: "سارة", color: "#DB2777" },
  { en: "Ahmed", ar: "أحمد", color: "#0891B2" },
];

/** Names drop onto a guest list one after another. */
export function GuestListArt({ width, height, active, ar }: ArtProps) {
  const reveal = useReveal(active, 2100);
  const card = Math.min(width - 56, 300);
  const row = ar ? "row-reverse" as const : "row" as const;
  const line = Math.min(58, (height - 110) / 3);
  return <LinearGradient colors={["#0E7490", "#164E9C"]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width, height, alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
    <Animated.View style={{ width: card, borderRadius: 24, backgroundColor: "#FFFFFF", padding: 18, opacity: at(reveal, [0, 0.12], [0, 1]), transform: [{ translateY: at(reveal, [0, 0.16, 0.24], [60, -5, 0]) }] }}>
      <View style={{ flexDirection: row, alignItems: "center", justifyContent: "space-between", paddingBottom: 8 }}>
        <Text maxFontSizeMultiplier={1.1} style={{ color: "#0A1020", fontWeight: "800", fontSize: 18 }}>{ar ? "قائمة الضيوف" : "Guest list"}</Text>
        <Feather name="lock" size={17} color="#0891B2" />
      </View>
      {GUESTS.map((guest, index) => {
        const start = 0.24 + index * 0.2;
        const name = ar ? guest.ar : guest.en;
        return <Animated.View key={guest.en} style={{ height: line, flexDirection: row, alignItems: "center", gap: 12, borderTopWidth: 1, borderColor: "#E5EBF5", opacity: at(reveal, [start, start + 0.08], [0, 1]), transform: [{ translateX: at(reveal, [start, start + 0.12], [ar ? 40 : -40, 0]) }] }}>
          <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: guest.color, alignItems: "center", justifyContent: "center" }}><Text maxFontSizeMultiplier={1.1} style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>{name.slice(0, 1)}</Text></View>
          <Text maxFontSizeMultiplier={1.1} style={{ flex: 1, color: "#101B32", fontWeight: "700", fontSize: 16, textAlign: ar ? "right" : "left" }}>{name}</Text>
          <Animated.View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: "#15A06A", alignItems: "center", justifyContent: "center", transform: [{ scale: at(reveal, [start + 0.1, start + 0.17, start + 0.22], [0, 1.25, 1]) }] }}><Feather name="check" size={15} color="#FFFFFF" /></Animated.View>
        </Animated.View>;
      })}
    </Animated.View>
  </LinearGradient>;
}
