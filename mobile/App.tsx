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
import { useInternalUpdate } from "./src/features/internalUpdate";
import { useRequiredUpdate } from "./src/features/requiredUpdate";
import { InternalUpdatePanel } from "./src/screens/InternalUpdatePanel";
import { UpdateRequiredScreen } from "./src/screens/UpdateRequiredScreen";
import { preloadHome } from "./src/api/mobileClient";
// Says whether a notification shows while the app is open, so it has to load with the app.
import "./src/features/nativeNotifications";
import { watchForProblems } from "./src/features/problemReports";

watchForProblems();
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
  // While the store has a newer version, the app shows but stays locked behind the update panel.
  const { required: mustUpdate, openStorePage } = useRequiredUpdate();
  // An update that doesn't need the store waits for a quiet moment on the home page. Not on the very first opening.
  const [resting, setResting] = useState(false);
  const internal = useInternalUpdate();
  const canRestart = internal.ready && resting && !mustUpdate && !launching && !welcome.show;
  const covered = mustUpdate || canRestart;
  useEffect(() => {
    if (!covered) return;
    // The language may have been changed inside the app since it opened.
    void AsyncStorage.getItem(LOCALE_KEY).then((saved) => { if (saved) setLocale(saved === "ar" ? "ar" : "en"); }).catch(() => undefined);
  }, [covered]);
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
      {open || mustUpdate ? <View pointerEvents={covered ? "none" : "auto"} accessibilityElementsHidden={covered} importantForAccessibility={covered ? "no-hide-descendants" : "auto"} style={{ flex: 1 }}>
        {/* The key starts the app again at its home page, which closes anything that was open on top of it. */}
        <KeyboardLift key={mustUpdate ? "locked" : "open"}><NativeMarketplaceScreen locked={mustUpdate} onTopArea={setTop} onResting={setResting} initialLocale={locale} initialScreen={signIn && !mustUpdate ? "account" : null} /></KeyboardLift>
      </View> : null}
    </View>
    {mustUpdate ? <UpdateRequiredScreen locale={locale} onStore={openStorePage} /> : canRestart ? <InternalUpdatePanel locale={locale} onRestart={internal.restart} /> : null}
    {slides && !mustUpdate ? <WelcomeSlides locale={locale} playing={!launching} onLocale={changeLocale} onFinish={finishSlides} onGone={() => setSlides(false)} /> : null}
  </View>;
}
