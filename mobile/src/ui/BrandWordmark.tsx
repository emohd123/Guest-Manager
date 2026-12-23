import React from "react";
import { Image, View } from "react-native";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";

/** `small` fits the bar over the featured pictures; `onPicture` is its white version. */
export function BrandWordmark({ onPicture = false, small = onPicture }: { onPicture?: boolean; small?: boolean }) {
  const { dark } = useAppAppearance();
  return <View accessible accessibilityLabel="iTicket" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Image source={require("../../assets/iticket-mark.png")} style={{ width: small ? 30 : 36, height: small ? 30 : 36 }} resizeMode="contain" />
    <Text style={{ fontSize: small ? 19 : 23, fontWeight: "900", letterSpacing: -1 }}><Text style={{ color: onPicture ? "#FFFFFF" : "#5C3DF5", fontWeight: "900" }}>i</Text><Text style={{ color: dark || onPicture ? "#FFFFFF" : "#020617", fontWeight: "900" }}>Ticket</Text></Text>
  </View>;
}
