import React from "react";
import { Image, View } from "react-native";
import { Text } from "./typography";
import { useAppAppearance } from "../features/appAppearance";

export function BrandWordmark() {
  const { dark } = useAppAppearance();
  return <View accessible accessibilityLabel="iTicket" style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
    <Image source={require("../../assets/iticket-mark.png")} style={{ width: 36, height: 36 }} resizeMode="contain" />
    <Text style={{ fontSize: 23, fontWeight: "900", letterSpacing: -1 }}><Text style={{ color: "#5C3DF5", fontWeight: "900" }}>i</Text><Text style={{ color: dark ? "#FFFFFF" : "#020617", fontWeight: "900" }}>Ticket</Text></Text>
  </View>;
}
