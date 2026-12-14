import React, { useEffect, useState } from "react";
import { Alert, Pressable, ScrollView, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import Constants from "expo-constants";
import { Text } from "./typography";
import { NativeButton, NativeField, direction, useNativeStyles } from "./native-kit";
import { PhoneField } from "./PhoneField";
import { isPlausiblePhone, splitPhone } from "../features/countries";
import { nativeRequest } from "../api/nativeCustomer";
import { hasOrganizerAccess } from "../features/organizerAccess";
import { useAppAppearance } from "../features/appAppearance";
import { connectNativePush, disconnectNativePush, readPushPreferences } from "../features/nativePush";
import { isPushConfigured } from "../config";
import type { AccountSummary } from "../api/nativeCustomer";
import type { AppLocale } from "../features/nativeMarketplace";

type Props = {
  locale: AppLocale;
  name: string;
  email: string;
  tickets: number;
  data: AccountSummary | null;
  busy: boolean;
  error: string;
  offline: boolean;
  token: () => Promise<string>;
  onRefresh: () => void;
  onTickets: () => void;
  onStaff: () => void;
  onOpenPage: (path: string) => void;
  onSignOut: () => void;
  onLocale?: () => void;
  /** Opens "Email for receiving tickets" (shown for Apple Hide My Email accounts). */
  onReceiveEmail?: () => void;
};
export function AccountOverview(props: Props) {
  const s = useNativeStyles();
  const appearance = useAppAppearance();
  const [panel, setPanel] = useState("");
  const [editName, setEditName] = useState("");
  const [editMobile, setEditMobile] = useState("");
  const [editCountry, setEditCountry] = useState("BH");
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMessage, setProfileMessage] = useState("");
  const ar = props.locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const toggle = (key: string) =>
    setPanel((previous) => (previous === key ? "" : key));
  const name = props.name || tr("Your account", "حسابك");
  const organizer = hasOrganizerAccess(props.data);
  async function saveProfile() {
    if (savingProfile) return;
    if (editMobile && !isPlausiblePhone(splitPhone(editMobile, editCountry).number)) { setProfileMessage(tr("Enter a valid mobile number.", "أدخل رقم جوال صحيحًا.")); return; }
    setSavingProfile(true); setProfileMessage("");
    try {
      await nativeRequest("/api/mobile/v1/visitor/profile", await props.token(), { method: "PATCH", body: JSON.stringify({ name: editName.trim(), mobile: editMobile.trim(), mobileCountry: editCountry }) });
      setProfileMessage(tr("Details saved.", "تم حفظ البيانات."));
      props.onRefresh();
    } catch (error) { setProfileMessage(error instanceof Error ? error.message : tr("Unable to save details.", "تعذر حفظ البيانات.")); }
    finally { setSavingProfile(false); }
  }
  const [deleting, setDeleting] = useState(false);
  async function deleteAccount() {
    setDeleting(true);
    try {
      await nativeRequest("/api/mobile/v1/visitor/delete-account", await props.token(), { method: "POST" });
      Alert.alert(tr("Account deleted", "تم حذف الحساب"), tr("Your iTicket account has been deleted.", "تم حذف حسابك في iTicket."));
      props.onSignOut();
    } catch (error) {
      Alert.alert(tr("Could not delete account", "تعذر حذف الحساب"), error instanceof Error ? error.message : tr("Please try again.", "حاول مرة أخرى."));
    } finally { setDeleting(false); }
  }
  function confirmDeleteAccount() {
    Alert.alert(
      tr("Delete account?", "حذف الحساب؟"),
      tr("This permanently deletes your iTicket account, profile and saved settings. Order records are kept for accounting. This cannot be undone.", "سيتم حذف حسابك في iTicket وملفك الشخصي وإعداداتك نهائيًا. نحتفظ بسجلات الطلبات لأغراض المحاسبة. لا يمكن التراجع عن ذلك."),
      [
        { text: tr("Cancel", "إلغاء"), style: "cancel" },
        { text: tr("Delete", "حذف"), style: "destructive", onPress: () => void deleteAccount() },
      ],
    );
  }
  return (
    <ScrollView
      testID="account-overview"
      style={s.root}
      contentContainerStyle={[s.content, { gap: 22 }]}
    >
      <Text style={[s.title, direction(props.locale)]}>
        {tr("My profile", "ملفي الشخصي")}
      </Text>
      <View style={[s.card, { padding: 0, gap: 0, overflow: "hidden" }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: panel === "profile" }}
          onPress={() => { if (panel !== "profile") { setEditName(props.name); setEditMobile(props.data?.profile.mobile || ""); setEditCountry(props.data?.profile.mobileCountry || splitPhone(props.data?.profile.mobile).iso); setProfileMessage(""); } toggle("profile"); }}
          style={{
            padding: 20,
            flexDirection: ar ? "row-reverse" : "row",
            alignItems: "center",
            gap: 14,
          }}
        >
          <View
            style={{
              width: 58,
              height: 58,
              borderRadius: 29,
              backgroundColor: "#235CF5",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Text style={{ fontSize: 25, color: "white", fontWeight: "800" }}>
              {name.trim().slice(0, 1).toUpperCase()}
            </Text>
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text
              numberOfLines={2}
              style={[s.heading, direction(props.locale)]}
            >
              {name}
            </Text>
            <Text style={[s.muted, direction(props.locale)]}>
              {tr("Account details", "تفاصيل الحساب")}
            </Text>
          </View>
          <Feather
            name={ar ? "chevron-left" : "chevron-right"}
            size={21}
            color={s.muted.color}
          />
        </Pressable>
        {panel === "profile" ? (
          <View style={{ paddingHorizontal: 20, paddingBottom: 16, gap: 12 }}>
            <NativeField locale={props.locale} label={tr("Name", "الاسم")} value={editName} onChangeText={setEditName} autoComplete="name" />
            <PhoneField locale={props.locale} label={tr("Mobile number", "رقم الهاتف")} value={editMobile} country={editCountry} onChange={setEditMobile} onCountry={setEditCountry} />
            <Text style={s.muted}>{tr("Email (cannot be changed)", "البريد الإلكتروني (لا يمكن تغييره)")}</Text>
            <Text selectable style={[s.body, direction(props.locale)]}>{props.data?.profile.email || props.email}</Text>
            <NativeButton title={tr("Save changes", "حفظ التغييرات")} busy={savingProfile} disabled={!editName.trim()} onPress={() => void saveProfile()} />
            {profileMessage ? <Text accessibilityLiveRegion="polite" style={s.body}>{profileMessage}</Text> : null}
            <NativeButton
              secondary
              title={tr("Password help", "المساعدة في كلمة المرور")}
              onPress={() => props.onOpenPage("/forgot-password")}
            />
          </View>
        ) : null}
        <AccountRow
          locale={props.locale}
          icon="tag"
          label={tr("My tickets", "تذاكري")}
          value={props.tickets.toLocaleString(ar ? "ar-BH" : "en-BH")}
          onPress={props.onTickets}
        />
        {props.onReceiveEmail && (props.data?.profile.privateRelay || props.data?.profile.receiveEmail) ? (
          <AccountRow
            locale={props.locale}
            icon="mail"
            label={tr("Email for receiving tickets", "البريد لاستلام التذاكر")}
            value={props.data?.profile.receiveEmail || tr("Add", "إضافة")}
            onPress={props.onReceiveEmail}
          />
        ) : null}
      </View>
      {props.error ? (
        <Text accessibilityRole="alert" style={s.error}>
          {props.error}
        </Text>
      ) : null}
      {props.offline ? (
        <Text style={[s.muted, direction(props.locale)]}>
          {tr(
            "Showing saved tickets. Refresh when connected.",
            "نعرض التذاكر المحفوظة. حدّثها عند الاتصال.",
          )}
        </Text>
      ) : null}
      <View>
        <Text style={[s.heading, direction(props.locale), { marginBottom: 8 }]}>
          {tr("Settings", "الإعدادات")}
        </Text>
        <AccountRow
          locale={props.locale}
          icon="globe"
          label={tr("Language", "اللغة")}
          value={ar ? "العربية" : "English"}
          onPress={props.onLocale}
        />
        <AccountRow
          locale={props.locale}
          icon={appearance.dark ? "moon" : "sun"}
          label={tr("Appearance", "المظهر")}
          value={appearance.dark ? tr("Dark", "داكن") : tr("Light", "فاتح")}
          onPress={appearance.toggle}
        />
        <NotificationRows locale={props.locale} token={props.token} />
        <AccountRow
          locale={props.locale}
          icon="map-pin"
          label={tr("Region & currency", "المنطقة والعملة")}
          value={tr("Bahrain · BHD", "البحرين · د.ب.")}
        />
      </View>
      {organizer ? (
        <View>
          <Text
            style={[s.heading, direction(props.locale), { marginBottom: 8 }]}
          >
            {tr("Activity", "النشاط")}
          </Text>
          <AccountRow
            locale={props.locale}
            icon="shopping-bag"
            label={tr("Orders", "الطلبات")}
            value={String(props.data?.orders.length || 0)}
            onPress={() => toggle("orders")}
            expanded={panel === "orders"}
          />
          {panel === "orders" ? (
            props.data?.orders.length ? (
              props.data.orders.map((order) => (
                <View key={order.id} style={s.card}>
                  <Text style={s.heading}>{order.order_number}</Text>
                  <Text style={s.body}>
                    {order.status} · {order.currency}{" "}
                    {(order.total / 100).toFixed(3)}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={s.muted}>
                {tr("No orders yet.", "لا توجد طلبات بعد.")}
              </Text>
            )
          ) : null}
          <AccountRow
            locale={props.locale}
            icon="message-circle"
            label={tr("Updates & messages", "التحديثات والرسائل")}
            onPress={() => toggle("updates")}
            expanded={panel === "updates"}
          />
          {panel === "updates" ? (
            <View style={{ gap: 10 }}>
              {props.data?.notifications.map((item) => (
                <View key={item.id} style={s.card}>
                  <Text style={s.heading}>{item.title}</Text>
                  <Text style={s.body}>{item.body}</Text>
                </View>
              ))}
              {props.data?.messages.map((item) => (
                <View key={item.id} style={s.card}>
                  <Text style={s.heading}>{item.subject}</Text>
                  <Text style={s.body}>{item.body}</Text>
                  {item.admin_reply ? (
                    <Text style={s.body}>{item.admin_reply}</Text>
                  ) : null}
                </View>
              ))}
              {!props.data?.notifications.length &&
              !props.data?.messages.length ? (
                <Text style={s.muted}>
                  {tr("You're all caught up.", "لا توجد تحديثات جديدة.")}
                </Text>
              ) : null}
            </View>
          ) : null}
          <AccountRow
            locale={props.locale}
            icon="refresh-cw"
            label={
              props.busy
                ? tr("Refreshing…", "جار التحديث…")
                : tr("Refresh account", "تحديث الحساب")
            }
            onPress={props.busy ? undefined : props.onRefresh}
          />
          <AccountRow
            locale={props.locale}
            icon="briefcase"
            label={tr("Organiser dashboard", "لوحة تحكم المنظم")}
            onPress={() => props.onOpenPage("/dashboard")}
          />
        </View>
      ) : null}
      <AccountRow locale={props.locale} icon="maximize" label={tr("Staff scanner", "ماسح تذاكر الموظفين")} onPress={props.onStaff} />
      <View style={{ gap: 10 }}>
        <NativeButton
          secondary
          title={tr("Support center", "مركز الدعم")}
          onPress={() => props.onOpenPage("/contact")}
        />
        <AccountRow
          locale={props.locale}
          icon="shield"
          label={tr("Privacy policy", "سياسة الخصوصية")}
          onPress={() => props.onOpenPage("/privacy-policy")}
        />
        <AccountRow
          locale={props.locale}
          icon="file-text"
          label={tr("Refund policy", "سياسة الاسترداد")}
          onPress={() => props.onOpenPage("/refund-policy")}
        />
        <Pressable
          accessibilityRole="button"
          onPress={props.onSignOut}
          style={[s.card, { minHeight: 48, alignItems: "center" }]}
        >
          <Text
            style={{
              color: appearance.dark ? "#FB7185" : "#BE123C",
              fontWeight: "700",
              fontSize: 15,
            }}
          >
            {tr("Log out", "تسجيل الخروج")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          testID="delete-account"
          disabled={deleting}
          onPress={confirmDeleteAccount}
          style={{ minHeight: 44, alignItems: "center", justifyContent: "center", opacity: deleting ? 0.5 : 1 }}
        >
          <Text style={{ color: appearance.dark ? "#FB7185" : "#BE123C", fontWeight: "600", fontSize: 14 }}>
            {deleting ? tr("Deleting account...", "جارٍ حذف الحساب...") : tr("Delete account", "حذف الحساب")}
          </Text>
        </Pressable>
        <Text style={[s.muted, { textAlign: "center" }]}>
          {tr("Version", "الإصدار")} {Constants.expoConfig?.version || ""}
        </Text>
      </View>
    </ScrollView>
  );
}

function AccountRow({
  locale,
  icon,
  label,
  value,
  onPress,
  expanded,
}: {
  locale: AppLocale;
  icon: React.ComponentProps<typeof Feather>["name"];
  label: string;
  value?: string;
  onPress?: () => void;
  expanded?: boolean;
}) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const content = (
    <>
      <Feather name={icon} size={21} color={s.body.color} />
      <Text
        style={[
          s.body,
          direction(locale),
          { flex: 1, fontWeight: "600", fontSize: 15 },
        ]}
      >
        {label}
      </Text>
      {value ? (
        <Text
          style={[
            s.muted,
            { maxWidth: "42%", textAlign: ar ? "left" : "right" },
          ]}
        >
          {value}
        </Text>
      ) : null}
      {onPress ? (
        <Feather
          name={
            expanded ? "chevron-down" : ar ? "chevron-left" : "chevron-right"
          }
          size={19}
          color={s.muted.color}
        />
      ) : null}
    </>
  );
  const style = {
    flexDirection: ar ? ("row-reverse" as const) : ("row" as const),
    alignItems: "center" as const,
    gap: 12,
    minHeight: 58,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 1,
    borderColor: s.card.borderColor,
  };
  return onPress ? (
    <Pressable
      accessibilityRole="button"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
      onPress={onPress}
      style={style}
    >
      {content}
    </Pressable>
  ) : (
    <View style={style}>{content}</View>
  );
}

/** On/off switches for push notifications on this phone. */
function NotificationRows({ locale, token }: { locale: AppLocale; token: () => Promise<string> }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => (ar ? arabic : en);
  const [enabled, setEnabled] = useState(false);
  const [newEvents, setNewEvents] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  useEffect(() => {
    let active = true;
    void readPushPreferences().then((prefs) => { if (active) { setEnabled(prefs.enabled); setNewEvents(prefs.newEvents); } }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  if (!isPushConfigured()) return null;
  async function save(nextEnabled: boolean, nextNewEvents: boolean) {
    if (busy) return;
    setBusy(true); setMessage("");
    try {
      if (nextEnabled) await connectNativePush(await token().catch(() => undefined), undefined, nextNewEvents);
      else await disconnectNativePush();
      setEnabled(nextEnabled); setNewEvents(nextNewEvents);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : tr("Please try again.", "يرجى المحاولة مرة أخرى."));
    } finally { setBusy(false); }
  }
  const on = tr("On", "مفعّل");
  const off = tr("Off", "متوقف");
  return (
    <>
      <AccountRow
        locale={locale}
        icon={enabled ? "bell" : "bell-off"}
        label={busy ? tr("Updating…", "جار التحديث…") : tr("Notifications", "الإشعارات")}
        value={enabled ? on : off}
        onPress={busy ? undefined : () => void save(!enabled, enabled ? newEvents : true)}
      />
      {enabled ? (
        <AccountRow
          locale={locale}
          icon="star"
          label={tr("New event alerts", "تنبيهات الفعاليات الجديدة")}
          value={newEvents ? on : off}
          onPress={busy ? undefined : () => void save(true, !newEvents)}
        />
      ) : null}
      {message ? <Text accessibilityRole="alert" style={[s.error, direction(locale)]}>{message}</Text> : null}
    </>
  );
}
