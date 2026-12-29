import React from "react";
import { Image, View } from "react-native";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";

// New Year logo: shows until the end of January 7 in Bahrain, then the normal logo returns by itself.
const NEW_YEAR_ENDS = Date.UTC(2027, 0, 7, 21);

/** `small` fits the bar over the featured pictures; `onPicture` is its white version. */
export function BrandWordmark({ onPicture = false, small = onPicture }: { onPicture?: boolean; small?: boolean }) {
  const { dark } = useAppAppearance();
  return <View accessible accessibilityLabel="iTicket" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Image source={Date.now() < NEW_YEAR_ENDS ? require("../../assets/iticket-mark-new-year.png") : require("../../assets/iticket-mark.png")} style={{ width: small ? 30 : 36, height: small ? 30 : 36 }} resizeMode="contain" />
    <Text style={{ fontSize: small ? 19 : 23, fontWeight: "900", letterSpacing: -1 }}><Text style={{ color: onPicture ? "#FFFFFF" : "#5C3DF5", fontWeight: "900" }}>i</Text><Text style={{ color: dark || onPicture ? "#FFFFFF" : "#020617", fontWeight: "900" }}>Ticket</Text></Text>
  </View>;
}
