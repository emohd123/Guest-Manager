import React, { useEffect, useState } from "react";
import { Pressable, ScrollView, View, type TextInputProps } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { LinearGradient } from "expo-linear-gradient";
import { page } from "./page";
import { Text, TextInput } from "./typography";
import type { AppLocale } from "../features/nativeMarketplace";
import * as AppleAuthentication from "expo-apple-authentication";
import { appleSignInAvailable, type SocialProvider } from "../features/socialLogin";

/** Dark sign-in / create-account screen (always black, whatever the app theme). */
const c = {
  bg: "#000000",
  field: "#141416",
  border: "#2A2A30",
  focus: "#7C6CFF",
  label: "#E4E4E7",
  text: "#FFFFFF",
  muted: "#A1A1AA",
  placeholder: "#6B6B76",
  brandFrom: "#3B5BFF",
  brandTo: "#7B3DF5",
  link: "#A5B4FC",
};

export type NativeAuthFormProps = {
  locale: AppLocale;
  signup: boolean;
  busy: boolean;
  error: string;
  name: string;
  email: string;
  password: string;
  confirmPassword: string;
  onName: (value: string) => void;
  onEmail: (value: string) => void;
  onPassword: (value: string) => void;
  onConfirmPassword: (value: string) => void;
  onSubmit: () => void;
  onSocial: (provider: SocialProvider) => void;
  onToggleMode: () => void;
  onForgot: () => void;
  /** Door staff with an event code and PIN can open the scanner without an account. */
  onStaff?: () => void;
};

export function NativeAuthForm(props: NativeAuthFormProps) {
  const { locale, signup, busy, error } = props;
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const align = ar ? ("right" as const) : ("left" as const);
  const row = ar ? ("row-reverse" as const) : ("row" as const);
  const [apple, setApple] = useState(false);
  useEffect(() => { let active = true; void appleSignInAvailable().then((ok) => { if (active) setApple(ok); }); return () => { active = false; }; }, []);

  return (
    <ScrollView style={{ flex: 1, backgroundColor: c.bg }} contentContainerStyle={{ ...page(520), paddingHorizontal: 20, paddingTop: 28, paddingBottom: 120 }} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={{ color: c.text, fontSize: 34, lineHeight: 41, fontWeight: "900", letterSpacing: -0.8, textAlign: align }}>
        {signup ? tr("Create your account", "أنشئ حسابك") : tr("Welcome back", "مرحباً بعودتك")}
      </Text>
      <Text style={{ marginTop: 8, color: c.muted, fontSize: 15, lineHeight: 22, textAlign: align }}>
        {signup
          ? tr("Book events and keep all your tickets in one place.", "احجز الفعاليات واحتفظ بكل تذاكرك في مكان واحد.")
          : tr("Sign in to see your tickets, orders and favourites.", "سجّل الدخول لعرض تذاكرك وطلباتك ومفضلتك.")}
      </Text>

      <View style={{ marginTop: 28, gap: 18 }}>
        {signup ? <DarkField label={tr("Full name", "الاسم الكامل")} ar={ar} value={props.name} onChangeText={props.onName} autoComplete="name" textContentType="name" /> : null}
        <DarkField label={tr("Email", "البريد الإلكتروني")} ar={ar} value={props.email} onChangeText={props.onEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
        <DarkPasswordField label={tr("Password", "كلمة المرور")} ar={ar} value={props.password} onChangeText={props.onPassword} autoComplete={signup ? "new-password" : "current-password"} showLabel={tr("Show password", "إظهار كلمة المرور")} hideLabel={tr("Hide password", "إخفاء كلمة المرور")} />
        {signup ? <DarkPasswordField label={tr("Confirm password", "تأكيد كلمة المرور")} ar={ar} value={props.confirmPassword} onChangeText={props.onConfirmPassword} autoComplete="new-password" showLabel={tr("Show password", "إظهار كلمة المرور")} hideLabel={tr("Hide password", "إخفاء كلمة المرور")} /> : null}
      </View>

      {error ? (
        <Text accessibilityRole="alert" style={{ marginTop: 18, backgroundColor: "#2A1414", borderColor: "#5B2323", borderWidth: 1, borderRadius: 16, padding: 14, color: "#FCA5A5", lineHeight: 22, textAlign: align }}>
          {error}
        </Text>
      ) : null}

      <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={props.onSubmit} style={({ pressed }) => ({ marginTop: 26, borderRadius: 999, overflow: "hidden", opacity: busy ? 0.6 : pressed ? 0.88 : 1 })}>
        <LinearGradient colors={[c.brandFrom, c.brandTo]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={{ height: 58, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#FFFFFF", fontSize: 17, fontWeight: "900" }}>
            {busy ? tr("Please wait...", "يرجى الانتظار...") : signup ? tr("Create account", "إنشاء حساب") : tr("Sign in", "تسجيل الدخول")}
          </Text>
        </LinearGradient>
      </Pressable>

      {!signup ? (
        <Pressable accessibilityRole="link" onPress={props.onForgot} hitSlop={8} style={{ alignSelf: "center", marginTop: 16, paddingVertical: 6 }}>
          <Text style={{ color: c.link, fontSize: 15, fontWeight: "800" }}>{tr("Forgot password?", "نسيت كلمة المرور؟")}</Text>
        </Pressable>
      ) : null}

      <View style={{ flexDirection: row, alignItems: "center", gap: 12, marginTop: 26, marginBottom: 18 }}>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
        <Text style={{ color: c.muted, fontSize: 12, fontWeight: "800", letterSpacing: 1.5 }}>{tr("OR", "أو")}</Text>
        <View style={{ flex: 1, height: 1, backgroundColor: c.border }} />
      </View>

      <View style={{ gap: 12 }}>
        {apple ? (
          <View pointerEvents={busy ? "none" : "auto"} style={{ opacity: busy ? 0.55 : 1 }}>
            <AppleAuthentication.AppleAuthenticationButton
              buttonType={signup ? AppleAuthentication.AppleAuthenticationButtonType.SIGN_UP : AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
              buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.WHITE}
              cornerRadius={27}
              style={{ height: 54, width: "100%" }}
              onPress={() => props.onSocial("apple")}
            />
          </View>
        ) : null}
        <SocialButton icon="google" iconColor="#FFFFFF" label={tr("Continue with Google", "المتابعة باستخدام Google")} disabled={busy} row={row} onPress={() => props.onSocial("google")} />
        <SocialButton icon="facebook" iconColor="#4F8BFF" label={tr("Continue with Facebook", "المتابعة باستخدام Facebook")} disabled={busy} row={row} onPress={() => props.onSocial("facebook")} />
      </View>

      <Pressable accessibilityRole="button" onPress={props.onToggleMode} hitSlop={8} style={{ alignSelf: "center", marginTop: 30, paddingVertical: 8 }}>
        <Text style={{ color: c.muted, fontSize: 15, textAlign: "center" }}>
          {signup ? tr("Already have an account? ", "لديك حساب بالفعل؟ ") : tr("New to iTicket? ", "جديد على iTicket؟ ")}
          <Text style={{ color: c.text, fontWeight: "900" }}>{signup ? tr("Sign in", "سجّل الدخول") : tr("Create account", "أنشئ حساباً")}</Text>
        </Text>
      </Pressable>
      {props.onStaff ? (
        <Pressable accessibilityRole="button" onPress={props.onStaff} hitSlop={8} style={({ pressed }) => ({ marginTop: 22, minHeight: 52, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? "#1C1C20" : c.field, flexDirection: row, alignItems: "center", justifyContent: "center", gap: 10 })}>
          <Feather name="maximize" size={18} color={c.text} />
          <Text style={{ color: c.text, fontSize: 15, fontWeight: "800" }}>{tr("Door staff? Open Staff scanner", "موظف دخول؟ افتح ماسح الموظفين")}</Text>
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

function DarkField({ label, ar, style, ...props }: TextInputProps & { label: string; ar: boolean }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: c.label, fontSize: 15, fontWeight: "700", paddingHorizontal: 4, textAlign: ar ? "right" : "left" }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={c.placeholder}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={[{ height: 56, borderRadius: 999, borderWidth: 1, borderColor: focused ? c.focus : c.border, backgroundColor: c.field, color: c.text, fontSize: 16, paddingHorizontal: 22, writingDirection: ar ? "rtl" : "ltr", textAlign: ar ? "right" : "left" }, style]}
        {...props}
      />
    </View>
  );
}

function DarkPasswordField({ label, ar, showLabel, hideLabel, ...props }: TextInputProps & { label: string; ar: boolean; showLabel: string; hideLabel: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <View>
      <DarkField label={label} ar={ar} secureTextEntry={!visible} autoCapitalize="none" autoCorrect={false} style={ar ? { paddingLeft: 56 } : { paddingRight: 56 }} {...props} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={visible ? hideLabel : showLabel}
        accessibilityState={{ checked: visible }}
        onPress={() => setVisible((current) => !current)}
        hitSlop={6}
        style={{ position: "absolute", bottom: 0, height: 56, width: 56, alignItems: "center", justifyContent: "center", [ar ? "left" : "right"]: 4 }}
      >
        <Feather name={visible ? "eye-off" : "eye"} size={22} color={c.muted} />
      </Pressable>
    </View>
  );
}

function SocialButton({ icon, iconColor, label, disabled, row, onPress }: { icon: "google" | "facebook"; iconColor: string; label: string; disabled: boolean; row: "row" | "row-reverse"; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" disabled={disabled} onPress={onPress} style={({ pressed }) => ({ height: 54, borderRadius: 999, borderWidth: 1, borderColor: c.border, backgroundColor: pressed ? "#1C1C20" : c.field, flexDirection: row, alignItems: "center", justifyContent: "center", gap: 10, opacity: disabled ? 0.55 : 1 })}>
      <FontAwesome name={icon} size={19} color={iconColor} />
      <Text style={{ color: c.text, fontSize: 15, fontWeight: "800" }}>{label}</Text>
    </Pressable>
  );
}
