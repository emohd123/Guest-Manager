import React, { createContext, useContext, useEffect, useState } from "react";
import { useColorScheme } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
const KEY = "iticket.native.appearance.v1";
const AppearanceContext = createContext({ dark: false, toggle: () => {} });
export function AppAppearanceProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme();
  const [override, setOverride] = useState<boolean | null>(null);
  useEffect(() => { let active = true; void AsyncStorage.getItem(KEY).then((value) => { if (active && (value === "dark" || value === "light")) setOverride(value === "dark"); }).catch(() => undefined); return () => { active = false; }; }, []);
  const dark = override ?? system === "dark";
  return <AppearanceContext.Provider value={{ dark, toggle: () => { const next = !dark; setOverride(next); void AsyncStorage.setItem(KEY, next ? "dark" : "light").catch(() => undefined); } }}>{children}</AppearanceContext.Provider>;
}
export const useAppAppearance = () => useContext(AppearanceContext);
