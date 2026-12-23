import React from "react";
import { Image, View } from "react-native";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";

/** `onPicture` is the small white version for the top of the full-screen event pictures. */
export function BrandWordmark({ onPicture = false }: { onPicture?: boolean }) {
  const { dark } = useAppAppearance();
  return <View accessible accessibilityLabel="iTicket" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Image source={require("../../assets/iticket-mark.png")} style={{ width: onPicture ? 30 : 36, height: onPicture ? 30 : 36 }} resizeMode="contain" />
    <Text style={{ fontSize: onPicture ? 19 : 23, fontWeight: "900", letterSpacing: -1 }}><Text style={{ color: onPicture ? "#FFFFFF" : "#5C3DF5", fontWeight: "900" }}>i</Text><Text style={{ color: dark || onPicture ? "#FFFFFF" : "#020617", fontWeight: "900" }}>Ticket</Text></Text>
  </View>;
}
