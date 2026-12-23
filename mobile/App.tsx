import React, { useEffect, useState } from "react";
import { StatusBar, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useFonts } from "expo-font";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";
import { NativeMarketplaceScreen, type TopArea } from "./src/screens/NativeMarketplaceScreen";
import { AppErrorBoundary } from "./src/ui/app-error-boundary";
import { CustomerProvider } from "./src/features/customerContext";
import { AppAppearanceProvider, useAppAppearance } from "./src/features/appAppearance";
import { KeyboardLift } from "./src/ui/KeyboardLift";
import { LAUNCH_BACKGROUND, LaunchLogo } from "./src/ui/launch/LaunchLogo";
import { WelcomeSlides } from "./src/ui/launch/WelcomeSlides";
import type { AppLocale } from "./src/features/nativeMarketplace";
import { preloadHome } from "./src/api/mobileClient";
// Says whether a notification shows while the app is open, so it has to load with the app.
import "./src/features/nativeNotifications";

preloadHome();

// Saved once the welcome slides were finished or skipped on this phone.
const WELCOME_KEY = "iticket_welcome_seen_v1";
const LOCALE_KEY = "iticket_native_locale_v1";

/** Native discovery shell; transactional flows retain the production website. */
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    InterRegular: require("@expo-google-fonts/inter/400Regular/Inter_400Regular.ttf"),
    InterSemiBold: require("@expo-google-fonts/inter/600SemiBold/Inter_600SemiBold.ttf"),
    InterBold: require("@expo-google-fonts/inter/700Bold/Inter_700Bold.ttf"),
    InterExtraBold: require("@expo-google-fonts/inter/800ExtraBold/Inter_800ExtraBold.ttf"),
    InterBlack: require("@expo-google-fonts/inter/900Black/Inter_900Black.ttf"),
    NotoArabicRegular: require("@expo-google-fonts/noto-sans-arabic/400Regular/NotoSansArabic_400Regular.ttf"),
    NotoArabicBold: require("@expo-google-fonts/noto-sans-arabic/700Bold/NotoSansArabic_700Bold.ttf"),
  });
  const [welcome, setWelcome] = useState<{ show: boolean; locale: AppLocale } | null>(null);
  const [launching, setLaunching] = useState(true);
  useEffect(() => {
    void AsyncStorage.multiGet([WELCOME_KEY, LOCALE_KEY])
      .then(([seen, locale]) => setWelcome({ show: !seen[1], locale: locale[1] === "ar" ? "ar" : "en" }))
      .catch(() => setWelcome({ show: false, locale: "en" }));
  }, []);
  const ready = (fontsLoaded || Boolean(fontError)) && welcome !== null;
  return (
    <View style={{ flex: 1, backgroundColor: LAUNCH_BACKGROUND }}>
      {ready ? <SafeAreaProvider>
        <AppErrorBoundary>
          <AppAppearanceProvider><CustomerProvider><NativeApplication launching={launching} welcome={welcome} /></CustomerProvider></AppAppearanceProvider>
        </AppErrorBoundary>
      </SafeAreaProvider> : null}
      {launching ? <LaunchLogo ready={ready} onDone={() => setLaunching(false)} /> : null}
    </View>
  );
}

function NativeApplication({ launching, welcome }: { launching: boolean; welcome: { show: boolean; locale: AppLocale } }) {
  const { dark } = useAppAppearance();
  const insets = useSafeAreaInsets();
  const [top, setTop] = useState<TopArea>("below");
  const [slides, setSlides] = useState(welcome.show);
  const [locale, setLocale] = useState(welcome.locale);
  const [open, setOpen] = useState(!welcome.show);
  const [signIn, setSignIn] = useState(false);
  function changeLocale(next: AppLocale) {
    setLocale(next);
    void AsyncStorage.setItem(LOCALE_KEY, next).catch(() => undefined);
  }
  function finishSlides(toSignIn: boolean) {
    setSignIn(toSignIn);
    setOpen(true);
    void AsyncStorage.setItem(WELCOME_KEY, "1").catch(() => undefined);
  }
  return <View style={{ flex: 1 }}>
    <View style={{ flex: 1, backgroundColor: dark ? "#000000" : "#FFFFFF", paddingTop: top === "below" ? insets.top : 0, paddingBottom: insets.bottom }}>
      <StatusBar translucent backgroundColor="transparent" barStyle={dark || launching || top === "picture" ? "light-content" : "dark-content"} />
      {open ? <KeyboardLift><NativeMarketplaceScreen onTopArea={setTop} initialLocale={locale} initialScreen={signIn ? "account" : null} /></KeyboardLift> : null}
    </View>
    {slides ? <WelcomeSlides locale={locale} playing={!launching} onLocale={changeLocale} onFinish={finishSlides} onGone={() => setSlides(false)} /> : null}
  </View>;
}
