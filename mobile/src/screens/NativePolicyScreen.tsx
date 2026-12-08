import React from "react";
import { ScrollView, View } from "react-native";
import { Text } from "../ui/typography";
import { direction, NativeButton, useNativeStyles } from "../ui/native-kit";
import { legalPolicies } from "../features/legalPolicies";
import { privacyPolicy } from "../features/privacyPolicy";
import type { AppLocale } from "../features/nativeMarketplace";

export function NativePolicyScreen({
  policy,
  locale,
  onBack,
}: {
  policy: "terms" | "refund" | "privacy";
  locale: AppLocale;
  onBack: () => void;
}) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const sections =
    policy === "privacy"
      ? privacyPolicy[locale]
      : legalPolicies[policy][locale];
  return (
    <View style={s.root}>
      <View style={s.header}>
        <NativeButton
          secondary
          title={ar ? "العودة" : "Back"}
          onPress={onBack}
        />
        <Text style={s.heading}>iTicket</Text>
      </View>
      <ScrollView contentContainerStyle={s.content}>
        <Text style={[s.muted, direction(locale)]}>
          {ar ? "المعلومات القانونية" : "LEGAL INFORMATION"}
        </Text>
        <Text style={[s.title, direction(locale)]}>
          {policy === "privacy"
            ? ar
              ? "سياسة الخصوصية"
              : "Privacy policy"
            : policy === "refund"
              ? ar
                ? "سياسة الاسترداد"
                : "Refund policy"
              : ar
                ? "الشروط والأحكام"
                : "Terms and conditions"}
        </Text>
        {policy === "privacy" ? (
          <Text style={[s.muted, direction(locale)]}>
            {ar
              ? "آخر تحديث: يونيو ٢٠٢٦ · iTicket، منصة ون ستون للإعلان"
              : "Last updated: June 2026 · iTicket, a OneStone Ads platform"}
          </Text>
        ) : null}
        {sections.map((section, index) => (
          <View style={[s.card, { gap: 12, padding: 22 }]} key={section.title}>
            <Text
              style={{
                color: "#235CF5",
                fontSize: 12,
                fontWeight: "800",
                textAlign: ar ? "right" : "left",
              }}
            >
              {String(index + 1).padStart(2, "0")}
            </Text>
            <Text style={[s.heading, direction(locale)]}>{section.title}</Text>
            <Text
              selectable
              style={[s.body, direction(locale), { lineHeight: 28 }]}
            >
              {section.body}
            </Text>
          </View>
        ))}
      </ScrollView>
    </View>
  );
}
