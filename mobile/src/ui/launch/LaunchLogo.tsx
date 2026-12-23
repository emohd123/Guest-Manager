import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, Platform, Pressable, StatusBar, StyleSheet, View, useWindowDimensions } from "react-native";

// Same colour as the phone's own launch screen, so the logo comes alive in place.
export const LAUNCH_BACKGROUND = "#0A1020";
const native = Platform.OS !== "web";
// Every step takes this share of its designed time. 1 plays the opening in about 2.4 seconds, 0.5 in about 1.2.
const PACE = 0.5;

const MARK = 172;
// The logo's perforation, measured on the 512px artwork: it leans 14 degrees and
// crosses the middle of the ticket a little right of centre.
const TILT = 14.02;
const RAD = (TILT * Math.PI) / 180;
const SEAM_X = (84.2 / 512) * MARK;
const MARK_Y = -34;
const WORD_Y = 92;

const LETTER_SCALE = 0.3;
const LETTER_HEIGHT = 119 * LETTER_SCALE;
// x and width come from the logo's own lettering; only the last letter sits right of the perforation.
const LETTERS = [
  { source: require("../../../assets/launch/letter-1.png"), x: 422, width: 27 },
  { source: require("../../../assets/launch/letter-2.png"), x: 454, width: 85 },
  { source: require("../../../assets/launch/letter-3.png"), x: 544, width: 27 },
  { source: require("../../../assets/launch/letter-4.png"), x: 580, width: 65 },
  { source: require("../../../assets/launch/letter-5.png"), x: 656, width: 74 },
  { source: require("../../../assets/launch/letter-6.png"), x: 730, width: 75 },
  { source: require("../../../assets/launch/letter-7.png"), x: 807, width: 54, right: true },
];
const WORD_CENTRE = 641;

const BITS = [
  { angle: -168, reach: 132, spin: 200, color: "#22D3EE" }, { angle: -142, reach: 156, spin: -260, color: "#FFFFFF" },
  { angle: -118, reach: 138, spin: 320, color: "#3D6BF5" }, { angle: -92, reach: 164, spin: -180, color: "#22D3EE" },
  { angle: -66, reach: 142, spin: 280, color: "#7C4DFF" }, { angle: -40, reach: 158, spin: -300, color: "#FFFFFF" },
  { angle: -14, reach: 134, spin: 220, color: "#3D6BF5" }, { angle: 16, reach: 126, spin: -240, color: "#22D3EE" },
  { angle: 164, reach: 128, spin: 260, color: "#7C4DFF" },
];

/**
 * The opening: the ticket flips, lands, spells iTicket, then the whole screen
 * tears along the logo's perforation and the app is underneath.
 * `ready` holds the tear until the app behind can be shown. A tap skips ahead.
 */
export function LaunchLogo({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const { width, height } = useWindowDimensions();
  const jump = useRef(new Animated.Value(0)).current;
  const land = useRef(new Animated.Value(0)).current;
  const dot = useRef(new Animated.Value(0)).current;
  const burst = useRef(new Animated.Value(0)).current;
  const word = useRef(new Animated.Value(0)).current;
  const perforation = useRef(new Animated.Value(0)).current;
  const tear = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const [played, setPlayed] = useState(false);
  const [tearing, setTearing] = useState(false);
  const calm = useRef(false);
  const started = useRef(false);
  const intro = useRef<Animated.CompositeAnimation | null>(null);

  const start = useCallback(() => {
    if (started.current) return;
    started.current = true;
    const run = (value: Animated.Value, toValue: number, duration: number, easing: (n: number) => number, delay = 0) =>
      Animated.timing(value, { toValue, duration: duration * PACE, delay: delay * PACE, easing, useNativeDriver: native });
    void AccessibilityInfo.isReduceMotionEnabled().catch(() => false).then((reduce) => {
      calm.current = reduce;
      intro.current = reduce
        // No flip or tear for people who turned motion off: the logo, then a fade.
        ? Animated.sequence([Animated.parallel([run(jump, 1, 1, Easing.linear), run(word, 1, 250, Easing.linear)]), Animated.delay(500 * PACE)])
        : Animated.sequence([
          run(jump, 1, 780, Easing.linear),
          Animated.parallel([
            run(land, 1, 620, Easing.linear),
            run(dot, 1, 620, Easing.linear),
            run(burst, 1, 700, Easing.out(Easing.cubic)),
            run(word, 1, 560, Easing.linear, 60),
            run(perforation, 1, 360, Easing.linear, 560),
          ]),
        ]);
      intro.current.start(() => setPlayed(true));
    });
  }, [burst, dot, jump, land, perforation, word]);

  // Normally starts when the ticket picture is on screen; never waits long for it.
  useEffect(() => {
    const timer = setTimeout(start, 400);
    return () => { clearTimeout(timer); intro.current?.stop(); };
  }, [start]);

  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    if (!played || !ready) return;
    setTearing(true);
    const exit = calm.current
      ? Animated.timing(fade, { toValue: 0, duration: 260 * PACE, useNativeDriver: native })
      : Animated.sequence([
        // A small tug first, then it gives.
        Animated.timing(tear, { toValue: 0.03, duration: 150 * PACE, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        Animated.timing(tear, { toValue: 1, duration: 520 * PACE, easing: Easing.in(Easing.cubic), useNativeDriver: native }),
      ]);
    exit.start(({ finished }) => { if (finished) done.current(); });
    return () => exit.stop();
  }, [fade, played, ready, tear]);

  function skip() {
    if (!started.current || played) return;
    intro.current?.stop();
    [jump, land, dot, burst, word, perforation].forEach((value) => value.setValue(1));
  }

  const at = (value: Animated.Value, inputRange: number[], outputRange: number[]) => value.interpolate({ inputRange, outputRange, extrapolate: "clamp" });
  const cx = width / 2;
  const cy = height / 2;
  // Far enough for each half of the screen to clear the display.
  const travel = width * 0.75 + height * 0.16 + 40;
  const away = (side: -1 | 1) => [
    { translateX: at(tear, [0, 1], [0, side * travel * Math.cos(RAD)]) },
    { translateY: at(tear, [0, 1], [0, -side * travel * Math.sin(RAD)]) },
  ];

  // Where the phone's own launch screen leaves the ticket.
  const from = Platform.OS === "ios" ? { scale: (Math.min(width, height) * 0.5) / MARK, y: -0.045 * Math.min(width, height) - MARK_Y } : { scale: 127 / MARK, y: -MARK_Y };
  const flight = [0, 0.2, 0.36, 0.52, 0.68, 0.84, 1];
  const ticketMotion = [
    { perspective: 900 },
    { translateY: at(jump, flight, [from.y, from.y + 8, from.y * 0.6 - 62, from.y * 0.35 - 92, from.y * 0.15 - 88, -52, 0]) },
    { translateY: at(land, [0, 0.12, 0.34, 0.6, 1], [0, 5, -9, 0, 0]) },
    { scale: at(jump, [0, 0.2, 1], [from.scale, from.scale, 1]) },
    { scaleX: at(jump, [0, 0.2, 0.36, 1], [1, 1.07, 0.96, 1]) },
    { scaleY: at(jump, [0, 0.2, 0.36, 1], [1, 0.9, 1.05, 1]) },
    { scaleX: at(land, [0, 0.12, 0.34, 0.6, 1], [1, 1.09, 0.97, 1.01, 1]) },
    { scaleY: at(land, [0, 0.12, 0.34, 0.6, 1], [1, 0.88, 1.04, 0.99, 1]) },
    { rotateY: jump.interpolate({ inputRange: [0, 0.2, 1], outputRange: ["0deg", "0deg", "360deg"] }) },
  ];

  const reach = width + height;
  const dashes = useMemo(() => {
    const list: { y: number; order: number }[] = [];
    for (let y = -reach / 2; y < reach / 2; y += 22) {
      // Leave the ticket (which has its own perforation) and the lettering clear.
      if (Math.abs(y) < MARK * 0.36 || Math.abs(y - (WORD_Y - MARK_Y) / Math.cos(RAD)) < 26) continue;
      list.push({ y, order: Math.min(0.6, Math.abs(y) / height) });
    }
    return list;
  }, [height, reach]);

  const seam = { position: "absolute" as const, left: cx + SEAM_X, top: cy + MARK_Y, width: 0, height: 0 };
  // The two halves of the screen sit under the logo, so the ticket can flip across the seam.
  const panel = (side: -1 | 1) => (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: away(side) }]}>
      <View style={[seam, { transform: [{ rotate: `${-TILT}deg` }] }]}>
        <View style={{ position: "absolute", top: -reach, height: reach * 2, width: reach, left: side < 0 ? -reach : 0, backgroundColor: LAUNCH_BACKGROUND }} />
        {dashes.map((dash) => <Animated.View key={dash.y} style={{ position: "absolute", top: dash.y, left: side < 0 ? -1.25 : 0, width: 1.25, height: 11, backgroundColor: "#8FA6FF", opacity: at(perforation, [dash.order, dash.order + 0.4], [0, 1]) }} />)}
      </View>
    </Animated.View>
  );
  const half = (side: -1 | 1) => (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { transform: away(side) }]}>
      <Animated.View style={[styles.mark, { left: cx - MARK / 2, top: cy + MARK_Y - MARK / 2, transform: ticketMotion }]}>
        <Image fadeDuration={0} onLoad={side < 0 ? start : undefined} source={side < 0 ? require("../../../assets/launch/ticket.png") : require("../../../assets/launch/stub.png")} style={styles.art} />
        {side < 0 ? <Animated.Image fadeDuration={0} source={require("../../../assets/launch/dot.png")} style={{
          position: "absolute", left: (130 / 512) * MARK, top: (136 / 512) * MARK, width: (80 / 512) * MARK, height: (80 / 512) * MARK,
          // The dot of the "i" keeps going when the ticket lands, then drops back.
          transform: [
            { translateX: at(dot, [0, 0.22, 0.5, 0.68, 1], [0, -8, 0, 0, 0]) },
            { translateY: at(dot, [0, 0.1, 0.24, 0.36, 0.5, 0.62, 0.74, 1], [0, -24, -36, -24, 0, -8, 0, 0]) },
          ],
        }} /> : null}
      </Animated.View>
      {LETTERS.map((letter, index) => {
        if (Boolean(letter.right) !== side > 0) return null;
        const begin = index * 0.09;
        return <Animated.Image key={letter.x} fadeDuration={0} source={letter.source} style={{
          position: "absolute", left: cx + (letter.x - WORD_CENTRE) * LETTER_SCALE, top: cy + WORD_Y - LETTER_HEIGHT / 2, width: letter.width * LETTER_SCALE, height: LETTER_HEIGHT,
          opacity: at(word, [begin, begin + 0.2], [0, 1]),
          transform: [{ translateY: at(word, [begin, begin + 0.28, begin + 0.44], [22, -4, 0]) }],
        }} />;
      })}
    </Animated.View>
  );

  return (
    <Animated.View style={[StyleSheet.absoluteFill, { opacity: fade, zIndex: 100, elevation: 100 }]}>
      <StatusBar barStyle="light-content" />
      <Pressable accessible accessibilityRole="image" accessibilityLabel="iTicket" onPress={skip} style={StyleSheet.absoluteFill}>
        {/* Solid until the tear, so no hairline shows where the halves meet. */}
        {tearing && !calm.current ? null : <View style={[StyleSheet.absoluteFill, { backgroundColor: LAUNCH_BACKGROUND }]} />}
        {panel(-1)}
        {panel(1)}
        {half(-1)}
        {half(1)}
        <View pointerEvents="none" style={{ position: "absolute", left: cx, top: cy + MARK_Y }}>
          {BITS.map((bit) => {
            const x = Math.cos((bit.angle * Math.PI) / 180) * bit.reach, y = Math.sin((bit.angle * Math.PI) / 180) * bit.reach;
            return <Animated.View key={bit.angle} style={{
              position: "absolute", left: -5, top: -3, width: 10, height: 6, borderRadius: 1.5, backgroundColor: bit.color,
              opacity: at(burst, [0, 0.02, 0.6, 1], [0, 1, 1, 0]),
              transform: [
                { translateX: at(burst, [0, 1], [x * 0.45, x]) },
                { translateY: at(burst, [0, 0.7, 1], [y * 0.45, y * 0.9, y * 0.9 + 14]) },
                { rotate: burst.interpolate({ inputRange: [0, 1], outputRange: ["0deg", `${bit.spin}deg`] }) },
              ],
            }} />;
          })}
        </View>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({ mark: { position: "absolute", width: MARK, height: MARK }, art: { width: MARK, height: MARK } });
