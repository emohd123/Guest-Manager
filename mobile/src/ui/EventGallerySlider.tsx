import React, { useState } from "react";
import { Image, Modal, Pressable, ScrollView, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "./typography";

const GAP = 10;
const PEEK = 36;
// On a tablet the photos stay this wide, so more than one shows at a time.
const MAX_SLIDE = 520;

/**
 * Swipeable event gallery: one big photo at a time with the next one peeking
 * in from the side, dots underneath, and tap to open a full-screen viewer
 * that can also be swiped.
 */
export function EventGallerySlider({ images, ar, horizontalPadding = 12 }: { images: string[]; ar: boolean; horizontalPadding?: number }) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const [active, setActive] = useState(0);
  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const [viewerActive, setViewerActive] = useState(0);
  const single = images.length === 1;
  const slideWidth = Math.min(MAX_SLIDE, width - horizontalPadding * 2 - (single ? 0 : PEEK));
  const step = slideWidth + GAP;
  const tr = (en: string, arabic: string) => (ar ? arabic : en);

  if (!images.length) return null;

  const onScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / step);
    setActive(Math.max(0, Math.min(images.length - 1, index)));
  };
  const onViewerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const index = Math.round(event.nativeEvent.contentOffset.x / width);
    setViewerActive(Math.max(0, Math.min(images.length - 1, index)));
  };
  const openViewer = (index: number) => { setViewerActive(index); setViewerIndex(index); };

  return (
    <View style={{ gap: 10 }}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        decelerationRate="fast"
        snapToInterval={step}
        snapToAlignment="start"
        disableIntervalMomentum
        onScroll={onScroll}
        scrollEventThrottle={16}
        style={{ marginHorizontal: -horizontalPadding }}
        contentContainerStyle={{ paddingHorizontal: horizontalPadding, gap: GAP }}
      >
        {images.map((uri, index) => (
          <Pressable
            key={`${uri}-${index}`}
            accessibilityRole="button"
            accessibilityLabel={tr(`Enlarge picture ${index + 1} of ${images.length}`, `تكبير الصورة ${index + 1} من ${images.length}`)}
            onPress={() => openViewer(index)}
            style={{ width: slideWidth }}
          >
            <Image source={{ uri }} style={{ width: "100%", aspectRatio: 4 / 3, borderRadius: 18, backgroundColor: "#E4E4E7" }} resizeMode="cover" />
            <View style={{ position: "absolute", bottom: 10, right: 10, backgroundColor: "rgba(0,0,0,0.6)", borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
              <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{index + 1} / {images.length}</Text>
            </View>
          </Pressable>
        ))}
      </ScrollView>
      {!single ? (
        <View style={{ flexDirection: "row", justifyContent: "center", gap: 6 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {images.map((uri, index) => (
            <View key={`dot-${uri}-${index}`} style={{ height: 7, width: index === active ? 20 : 7, borderRadius: 999, backgroundColor: index === active ? "#06B6D4" : "#D4D4D8" }} />
          ))}
        </View>
      ) : null}

      <Modal visible={viewerIndex !== null} transparent animationType="fade" onRequestClose={() => setViewerIndex(null)}>
        <View style={{ flex: 1, backgroundColor: "rgba(0,0,0,0.95)", justifyContent: "center" }}>
          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            contentOffset={{ x: (viewerIndex ?? 0) * width, y: 0 }}
            onScroll={onViewerScroll}
            scrollEventThrottle={16}
          >
            {images.map((uri, index) => (
              <View key={`full-${uri}-${index}`} style={{ width, height, justifyContent: "center", alignItems: "center" }}>
                <Image source={{ uri }} resizeMode="contain" style={{ width: width - 24, height: height * 0.75 }} />
              </View>
            ))}
          </ScrollView>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={tr("Close picture", "إغلاق الصورة")}
            onPress={() => setViewerIndex(null)}
            style={{ position: "absolute", top: insets.top + 12, right: 20, width: 44, height: 44, borderRadius: 22, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" }}
          >
            <Feather name="x" size={22} color="#09090B" />
          </Pressable>
          {!single ? (
            <View style={{ position: "absolute", bottom: 48, alignSelf: "center", backgroundColor: "rgba(255,255,255,0.15)", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
              <Text style={{ color: "#fff", fontWeight: "800", fontSize: 13 }}>{viewerActive + 1} / {images.length}</Text>
            </View>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}
