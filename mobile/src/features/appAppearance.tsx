import React, { createContext, useContext, useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
const KEY = "iticket.native.appearance.v1";
const AppearanceContext = createContext({ dark: false, toggle: () => {}, setForcedDark: (_on: boolean) => {} });
export function AppAppearanceProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [override, setOverride] = useState<boolean | null>(null);
  // Some screens (sign in / create account) are always shown in the dark style.
  const [forcedDark, setForcedDark] = useState(false);
  useEffect(() => { let active = true; void AsyncStorage.getItem(KEY).then((value) => { if (active && (value === "dark" || value === "light")) setOverride(value === "dark"); }).catch(() => undefined); return () => { active = false; }; }, []);
  const chosen = override ?? system === "dark";
  const dark = forcedDark || chosen;
  return <AppearanceContext.Provider value={{ dark, setForcedDark, toggle: () => { const next = !chosen; setOverride(next); void AsyncStorage.setItem(KEY, next ? "dark" : "light").catch(() => undefined); } }}>{children}</AppearanceContext.Provider>;
}
export const useAppAppearance = () => useContext(AppearanceContext);
/** While `active`, the whole app (header, tab bar, status bar) switches to the dark style. */
export function useForcedDark(active: boolean) {
  const { setForcedDark } = useAppAppearance();
  useEffect(() => {
    if (!active) return;
    setForcedDark(true);
    return () => setForcedDark(false);
  }, [active, setForcedDark]);
}
