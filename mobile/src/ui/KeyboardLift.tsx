import React, { useEffect, useRef } from "react";
import { Animated, Dimensions, View, Keyboard, Platform, StatusBar, TextInput, type KeyboardEvent } from "react-native";

/**
 * Keeps the text box you are typing in above the on-screen keyboard, on every
 * screen of the app. When the keyboard opens and covers the box, the whole
 * screen slides up just enough to show it (like Android's "pan" mode), and it
 * slides back down when the keyboard closes. Screens that already scroll the
 * box into view end up with no slide at all. Pure JavaScript, so it ships as
 * an over-the-air update without a new app build.
 */
export function KeyboardLift({ children }: { children: React.ReactNode }) {
  const shift = useRef(new Animated.Value(0)).current;
  const current = useRef(0);
  const animating = useRef(false);

  useEffect(() => {
    if (Platform.OS !== "ios" && Platform.OS !== "android") return;
    const ios = Platform.OS === "ios";
    // Android reports the keyboard top in screen terms, which can sit a status bar lower than our window, so leave extra room there.
    const gap = 18 + (ios ? 0 : StatusBar.currentHeight ?? 0);
    const topLimit = ios ? 60 : 40;
    let keyboard: { top: number; height: number } | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    let first: ReturnType<typeof setTimeout> | null = null;

    const moveTo = (value: number) => {
      const target = Math.round(value);
      if (Math.abs(target - current.current) < 4) return;
      current.current = target;
      animating.current = true;
      Animated.timing(shift, { toValue: -target, duration: 180, useNativeDriver: true }).start(() => { animating.current = false; });
    };

    const check = () => {
      if (!keyboard || animating.current) return;
      const input = TextInput.State.currentlyFocusedInput?.() as unknown as { measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void } | null;
      if (!input?.measureInWindow) return;
      const kb = keyboard;
      input.measureInWindow((_x, y, _w, h) => {
        if (!keyboard || animating.current || !Number.isFinite(y) || !h) return;
        // y already includes the current slide, so work out how much more (or less) is needed.
        let target = current.current + (y + h + gap - kb.top);
        const topAfter = y - (target - current.current);
        if (topAfter < topLimit) target -= topLimit - topAfter;
        moveTo(Math.max(0, Math.min(target, kb.height)));
      });
    };

    const onShow = (event: KeyboardEvent) => {
      const height = event.endCoordinates?.height ?? 0;
      if (height < 50) return;
      const screenH = Dimensions.get(ios ? "window" : "screen").height;
      const reported = event.endCoordinates?.screenY ?? 0;
      const top = reported > 0 && reported < screenH ? reported : screenH - height;
      keyboard = { top, height };
      if (first) clearTimeout(first);
      // Give screens that scroll the box into view themselves a moment first.
      first = setTimeout(check, ios ? 120 : 160);
      if (!timer) timer = setInterval(check, 300);
    };

    const onHide = () => {
      keyboard = null;
      if (first) { clearTimeout(first); first = null; }
      if (timer) { clearInterval(timer); timer = null; }
      animating.current = false;
      shift.stopAnimation();
      moveTo(0);
    };

    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", onShow);
    const showDone = ios ? Keyboard.addListener("keyboardDidShow", onShow) : null;
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", onHide);
    return () => {
      show.remove(); showDone?.remove(); hide.remove();
      if (first) clearTimeout(first);
      if (timer) clearInterval(timer);
    };
  }, [shift]);

  // The outer view clips, so the screen slides under the top bar instead of over the clock.
  return <View style={{ flex: 1, overflow: "hidden" }}><Animated.View style={{ flex: 1, transform: [{ translateY: shift }] }}>{children}</Animated.View></View>;
}
