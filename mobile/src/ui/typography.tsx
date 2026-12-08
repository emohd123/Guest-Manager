import React from "react";
import { StyleSheet, Text as NativeText, TextInput as NativeTextInput, type TextProps, type TextInputProps } from "react-native";

function arabicText(children: React.ReactNode): boolean {
  return React.Children.toArray(children).some((child) => typeof child === "string" ? /[\u0600-\u06ff]/.test(child) : React.isValidElement<{ children?: React.ReactNode }>(child) && arabicText(child.props.children));
}
function font(arabic: boolean, weight: unknown) {
  const bold = weight === "bold" ? 700 : Number(weight) || 400;
  return arabic ? (bold >= 600 ? "NotoArabicBold" : "NotoArabicRegular") : bold >= 900 ? "InterBlack" : bold >= 800 ? "InterExtraBold" : bold >= 700 ? "InterBold" : bold >= 500 ? "InterSemiBold" : "InterRegular";
}
export function Text({ style, children, ...props }: TextProps) {
  const flat = StyleSheet.flatten(style);
  const arabic = flat?.writingDirection === "rtl" || arabicText(children);
  return <NativeText {...props} style={[style, { fontFamily: font(arabic, flat?.fontWeight), fontWeight: "normal", ...(arabic ? { letterSpacing: 0 } : {}) }]}>{children}</NativeText>;
}
export function TextInput({ style, ...props }: TextInputProps) {
  const flat = StyleSheet.flatten(style);
  return <NativeTextInput {...props} style={[style, { fontFamily: font(flat?.writingDirection === "rtl", flat?.fontWeight), fontWeight: "normal" }]} />;
}
