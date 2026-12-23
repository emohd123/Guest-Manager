import React, { useRef } from "react";
import { Image, Pressable, ScrollView, View } from "react-native";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";
import { homeCategorySections } from "../features/discoveryFilters";
import type { AppLocale } from "../features/nativeMarketplace";
import type { WhatsOnSeason } from "../features/whatsOn";
import type { DiscoverEvent } from "../types";

// Same Unsplash photos as the website's category circles
// (CATEGORY_BUBBLE_PHOTO_IDS / CATEGORY_IMAGE_IDS in marketplace-client.tsx).
const categoryPhotoIds: Record<string, string> = {
  "": "1459749411175-04bf5292ceea",
  concerts: "1470229722913-7c0e2dbbafd3",
  comedy: "1516280440614-37939bbacd81",
  theatre: "1503095396549-807759245b35",
  sports: "1574629810360-7efbbe195018",
  nightlife: "1514525253161-7a46d19cd819",
  dining: "1517248135467-4c7edcad34c4",
  family: "1502086223501-7ea6ecd79368",
  exhibitions: "1531058020387-3be344556be6",
  attractions: "1513889961551-628c1e5e2ee9",
};

function categoryPhoto(value: string) {
  const id = categoryPhotoIds[value] ?? categoryPhotoIds.concerts;
  return `https://images.unsplash.com/photo-${id}?w=192&h=192&fit=crop&auto=format&q=75`;
}

export type CategoryCircle = { key: string; title: string; photo?: string };

/** The circles on the home page: the guide's own categories, then the standard ones, even before they have events. */
export function homeCategories(events: DiscoverEvent[], seasons: WhatsOnSeason[], locale: AppLocale): CategoryCircle[] {
  return [
    ...seasons.map((season) => ({ key: season.slug, title: locale === "ar" ? season.labelAr : season.label, photo: season.imageUrl })),
    ...homeCategorySections(events, locale).filter((item) => item.key !== "workshops" && !seasons.some((season) => season.slug === item.key)).map(({ key, title }) => ({ key, title })),
  ];
}

/** A sideways row of round category photos, starting with "All". `selected` puts a ring around one. */
export const CategoryCircles = React.memo(function CategoryCircles({ locale, categories, selected, onPress }: { locale: AppLocale; categories: CategoryCircle[]; selected?: string; onPress: (category: string) => void }) {
  const { dark } = useAppAppearance();
  const ar = locale === "ar";
  const rail = useRef<ScrollView>(null);
  return <ScrollView testID="category-circles" key={locale} ref={rail} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" onContentSizeChange={() => { if (ar) rail.current?.scrollToEnd({ animated: false }); }} style={{ flexGrow: 0, flexShrink: 0 }} contentContainerStyle={{ flexDirection: ar ? "row-reverse" : "row", gap: 8, paddingHorizontal: 12 }}>
    {[{ key: "", title: ar ? "الكل" : "All" } as CategoryCircle, ...categories].map(({ key, title, photo }) => <Pressable key={key} accessibilityRole="button" accessibilityState={{ selected: key === selected }} onPress={() => onPress(key)} style={{ width: 76, alignItems: "center", gap: 6 }}>
      <View style={{ width: 58, height: 58, borderRadius: 29, padding: 2, borderWidth: 3, borderColor: key === selected ? "#2563EB" : "transparent" }}><View style={{ flex: 1, borderRadius: 999, overflow: "hidden", backgroundColor: dark ? "#344352" : "#E2E8F0" }}><Image accessible={false} source={{ uri: photo ?? categoryPhoto(key) }} resizeMode="cover" style={{ width: "100%", height: "100%" }} /></View></View>
      <Text numberOfLines={3} maxFontSizeMultiplier={1.2} style={{ color: dark ? "#F1F5F9" : "#101B32", fontSize: 10, lineHeight: 16, fontWeight: "700", textAlign: "center" }}>{title}</Text>
    </Pressable>)}
  </ScrollView>;
});
