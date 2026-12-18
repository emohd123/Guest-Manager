import React from "react";
import { ActivityIndicator, StatusBar, View } from "react-native";
import { useFonts } from "expo-font";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { NativeMarketplaceScreen } from "./src/screens/NativeMarketplaceScreen";
import { AppErrorBoundary } from "./src/ui/app-error-boundary";
import { CustomerProvider } from "./src/features/customerContext";
import { AppAppearanceProvider, useAppAppearance } from "./src/features/appAppearance";
import { KeyboardLift } from "./src/ui/KeyboardLift";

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
  if (!fontsLoaded && !fontError) return <View style={{ flex: 1, backgroundColor: "white", alignItems: "center", justifyContent: "center" }}><ActivityIndicator color="#0891B2" /></View>;
  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <AppAppearanceProvider><CustomerProvider><NativeApplication /></CustomerProvider></AppAppearanceProvider>
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

function NativeApplication() {
  const { dark } = useAppAppearance();
  return <SafeAreaView style={{ flex: 1, backgroundColor: dark ? "#000000" : "#FFFFFF" }} edges={["top", "bottom"]}>
    <StatusBar barStyle={dark ? "light-content" : "dark-content"} />
    <KeyboardLift><NativeMarketplaceScreen /></KeyboardLift>
  </SafeAreaView>;
}
