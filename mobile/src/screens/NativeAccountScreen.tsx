import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, BackHandler, Image, Pressable, ScrollView, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { Text } from "../ui/typography";
import { BrandWordmark } from "../ui/BrandWordmark";
import { customerSummary, NativeApiError, type AccountSummary, type WalletTicket } from "../api/nativeCustomer";
import { useCustomer } from "../features/customerContext";
import { nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import { groupWalletTickets, sortWalletGroups, walletGroupEnded, type WalletEventGroup } from "../features/walletGroups";
import { readWallet, storeWallet } from "../storage/nativeWallet";
import { QrCode } from "../ui/QrCode";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { AccountOverview } from "../ui/AccountOverview";

export function NativeAccountScreen({ locale, wallet, onStaff, onOpenPage, onLocale }: { locale: AppLocale; wallet?: boolean; onStaff: () => void; onOpenPage: (path: string) => void; onLocale?: () => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [signup, setSignup] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [data, setData] = useState<AccountSummary | null>(null);
  const [tickets, setTickets] = useState<WalletTicket[]>([]);
  const [openEvent, setOpenEvent] = useState<string | null>(null);
  useEffect(() => {
    if (!openEvent) return;
    // Android back returns from an event's tickets to the list of events.
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setOpenEvent(null); return true; });
    return () => subscription.remove();
  }, [openEvent]);
  const userId = customer.session?.userId;
  const activeUser = useRef(userId);
  activeUser.current = userId;
  const { token, signOut } = customer;
  const load = useCallback(async () => {
    if (!userId) return;
    setBusy(true); setError(""); setOffline(false);
    try {
      const next = await customerSummary(await token());
      if (activeUser.current !== userId) return;
      setData(next); setTickets(next.tickets);
      await storeWallet(userId, next.tickets).catch(() => undefined);
      if (activeUser.current !== userId) await import("../storage/nativeWallet").then(({ clearWallet }) => clearWallet(userId));
    } catch (cause) {
      if (cause instanceof NativeApiError && [401, 403].includes(cause.status)) { await signOut(); setTickets([]); setData(null); }
      else {
        const cached = await readWallet(userId).catch(() => []);
        if (activeUser.current !== userId) return;
        setTickets(cached); setOffline(cached.length > 0);
      }
      setError(cause instanceof Error ? cause.message : tr("Unable to load tickets.", "تعذر تحميل التذاكر"));
    } finally { setBusy(false); }
  }, [userId, token, signOut]);
  useEffect(() => { activeUser.current = userId; void load(); return () => { activeUser.current = undefined; }; }, [load, userId]);
  async function login() {
    if (!email.trim() || !password || (signup && !name.trim())) { setError(tr("Complete all fields.", "يرجى ملء جميع الحقول")); return; }
    setBusy(true); setError("");
    try {
      const result = await customer.login(email, password, signup ? name.trim() : undefined);
      setPassword("");
      if (result === "verify-email") { setSignup(false); setError(tr("Check your email to confirm your account, then sign in.", "تحقق من بريدك الإلكتروني لتأكيد الحساب، ثم سجل الدخول")); }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Sign in failed.", "تعذر تسجيل الدخول")); }
    finally { setBusy(false); }
  }
  async function loginSocial(provider: "google" | "facebook") {
    if (busy) return;
    setBusy(true); setError("");
    try { await customer.loginSocial(provider); }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Sign in failed.", "تعذر تسجيل الدخول")); }
    finally { setBusy(false); }
  }
  if (!customer.ready) return <ActivityIndicator accessibilityLabel={tr("Loading", "جار التحميل")} />;
  const groups = sortWalletGroups(groupWalletTickets(tickets));
  const selected = customer.session ? groups.find((group) => group.key === openEvent) : undefined;
  if (selected) return <EventTickets group={selected} locale={locale} offline={offline} onBack={() => setOpenEvent(null)} />;
  if (customer.session && !wallet) return <AccountOverview locale={locale} name={data?.profile.name || customer.session.name} email={customer.session.email} tickets={tickets.length} data={data} busy={busy} error={error} offline={offline} token={token} onRefresh={() => void load()} onTickets={() => onOpenPage("/account/tickets")} onStaff={onStaff} onOpenPage={onOpenPage} onLocale={onLocale} onSignOut={() => void signOut().catch(cause => setError(String(cause)))} />;
  return <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {customer.session ? <Text style={[s.title, direction(locale)]}>{wallet ? tr("My tickets", "تذاكري") : tr("My account", "حسابي")}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {!customer.session ? <View style={[s.card, { marginTop: 32, padding: 28, borderRadius: 32, gap: 16 }]}>
      <View style={{ alignItems: "center", paddingVertical: 8 }}><BrandWordmark /></View>
      <Text style={[s.title, { textAlign: "center" }]}>{signup ? tr("Create an account", "إنشاء حساب") : tr("Open your tickets", "افتح تذاكرك")}</Text>
      <Text style={[s.body, { textAlign: "center", marginBottom: 12 }]}>{tr("Use the same email you used at checkout to see your orders, QR tickets, favorites, and event updates.", "استخدم البريد الإلكتروني نفسه الذي استخدمته عند الدفع لعرض طلباتك وتذاكر QR والمفضلة وتحديثات الفعاليات.")}</Text>
      {signup ? <NativeField label={tr("Full name", "الاسم الكامل")} locale={locale} value={name} onChangeText={setName} autoComplete="name" /> : null}
      <NativeField label={tr("Email", "البريد الإلكتروني")} locale={locale} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
      <NativeField label={tr("Password", "كلمة المرور")} locale={locale} value={password} onChangeText={setPassword} secureTextEntry autoCapitalize="none" autoComplete={signup ? "new-password" : "current-password"} />
      <NativeButton title={signup ? tr("Create account", "إنشاء حساب") : tr("Sign in", "تسجيل الدخول")} onPress={() => void login()} busy={busy} />
      <NativeButton secondary title={tr("Continue with Google", "المتابعة باستخدام Google")} disabled={busy} onPress={() => void loginSocial("google")} />
      <NativeButton secondary title={tr("Continue with Facebook", "المتابعة باستخدام Facebook")} disabled={busy} onPress={() => void loginSocial("facebook")} />
      <NativeButton secondary title={signup ? tr("Already have an account? Sign in", "لديك حساب؟ سجل الدخول") : tr("New here? Create an account", "مستخدم جديد؟ أنشئ حساباً")} onPress={() => { setSignup(!signup); setError(""); }} />
      <NativeButton secondary title={tr("Password help", "المساعدة في كلمة المرور")} onPress={() => onOpenPage("/forgot-password")} />
    </View> : <>
      {!wallet ? <View style={s.card}><Text style={s.heading}>{data?.profile.name || customer.session.name}</Text><Text style={s.body}>{customer.session.email}</Text><NativeButton secondary title={tr("Staff scanner", "ماسح تذاكر الموظفين")} onPress={onStaff} /><NativeButton secondary title={tr("Sign out", "تسجيل الخروج")} onPress={() => void signOut().catch((cause) => setError(String(cause)))} /></View> : null}
      <NativeButton secondary busy={busy} title={tr("Refresh", "تحديث")} onPress={() => void load()} />
      {offline ? <Text style={s.error}>{tr("Offline copy. Entry is always verified by the event scanner; ticket status may have changed.", "نسخة محفوظة دون اتصال. يتحقق الماسح من صلاحية الدخول وقد تكون حالة التذكرة تغيرت")}</Text> : null}
      {groups.map((group) => <WalletGroup key={group.key} group={group} locale={locale} onOpen={() => setOpenEvent(group.key)} />)}
      {!busy && tickets.length === 0 ? <Text style={s.body}>{tr("Your tickets will appear here after your booking is confirmed.", "ستظهر تذاكرك هنا بعد تأكيد الحجز")}</Text> : null}
      {!wallet ? <>
        {data?.adminAccess ? <NativeButton secondary title={tr("Open organiser dashboard (web)", "فتح لوحة تحكم المنظم (الويب)")} onPress={() => onOpenPage("/dashboard")} /> : null}
        <Text style={s.heading}>{tr("Orders", "الطلبات")}</Text>
        {data?.orders.map((order) => <View key={order.id} style={s.card}><Text style={s.heading}>{order.order_number}</Text><Text style={s.body}>{order.status} · {order.currency} {(order.total / 100).toFixed(3)}</Text></View>)}
        <Text style={s.heading}>{tr("Updates", "التحديثات")}</Text>
        {data?.notifications.map((item) => <View key={item.id} style={s.card}><Text style={s.heading}>{item.title}</Text><Text style={s.body}>{item.body}</Text></View>)}
        {data?.messages.map((item) => <View key={item.id} style={s.card}><Text style={s.heading}>{item.subject}</Text><Text style={s.body}>{item.body}</Text>{item.admin_reply ? <Text style={s.body}>{item.admin_reply}</Text> : null}</View>)}
      </> : null}
    </>}
    {customer.session ? <>
      <NativeButton secondary title={tr("Privacy policy", "سياسة الخصوصية")} onPress={() => onOpenPage("/privacy-policy")} />
      <NativeButton secondary title={tr("Refund policy", "سياسة الاسترداد")} onPress={() => onOpenPage("/refund-policy")} />
    </> : null}
  </ScrollView>;
}

function ticketCount(count: number, ar: boolean) {
  return ar ? `عدد التذاكر: ${count.toLocaleString("ar-BH")}` : `${count} ${count === 1 ? "ticket" : "tickets"}`;
}

/** One tappable card per event; its tickets open on their own screen. */
function WalletGroup({ group, locale, onOpen }: { group: WalletEventGroup; locale: AppLocale; onOpen: () => void }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const { event, tickets } = group;
  const ended = walletGroupEnded(group);
  const title = event?.title || (ar ? "تذاكر الفعالية" : "Event tickets");
  return <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${ticketCount(tickets.length, ar)}`} accessibilityHint={ar ? "عرض تذاكر هذه الفعالية" : "Shows the tickets for this event"} onPress={onOpen} style={({ pressed }) => [s.card, { padding: 0, overflow: "hidden", opacity: pressed ? 0.85 : ended ? 0.7 : 1 }]}>
    {event?.cover_image_url ? <Image source={{ uri: event.cover_image_url }} style={{ width: "100%", aspectRatio: 2.4 }} resizeMode="cover" /> : null}
    <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, padding: 16 }}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text numberOfLines={2} style={[s.heading, direction(locale)]}>{title}</Text>
        {event?.starts_at ? <Text style={[s.body, direction(locale)]}>{nativeEventDate(event.starts_at, locale, "Asia/Bahrain", true)}</Text> : null}
        <Text style={[s.muted, direction(locale), { color: ended ? undefined : "#0891B2", fontWeight: "700" }]}>{ended ? `${ar ? "انتهت" : "Ended"} · ${ticketCount(tickets.length, ar)}` : ticketCount(tickets.length, ar)}</Text>
      </View>
      <Feather name={ar ? "chevron-left" : "chevron-right"} size={22} color="#0891B2" />
    </View>
  </Pressable>;
}

/** The tickets (with QR codes) for one event, with a way back to the event list. */
function EventTickets({ group, locale, offline, onBack }: { group: WalletEventGroup; locale: AppLocale; offline: boolean; onBack: () => void }) {
  const s = useNativeStyles();
  const ar = locale === "ar";
  const { event, tickets } = group;
  return <ScrollView style={s.root} contentContainerStyle={s.content}>
    <Pressable accessibilityRole="button" onPress={onBack} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 6, minHeight: 44, alignSelf: ar ? "flex-end" : "flex-start" }}>
      <Feather name={ar ? "chevron-right" : "chevron-left"} size={22} color="#0891B2" />
      <Text style={{ color: "#0891B2", fontWeight: "800" }}>{ar ? "كل الفعاليات" : "All events"}</Text>
    </Pressable>
    {event?.cover_image_url ? <Image source={{ uri: event.cover_image_url }} style={{ width: "100%", aspectRatio: 2.4, borderRadius: 16 }} resizeMode="cover" /> : null}
    <Text style={[s.title, direction(locale)]}>{event?.title || (ar ? "تذاكر الفعالية" : "Event tickets")}</Text>
    {event?.starts_at ? <Text style={[s.body, direction(locale)]}>{nativeEventDate(event.starts_at, locale, "Asia/Bahrain", true)}</Text> : null}
    <Text style={[s.muted, direction(locale)]}>{ticketCount(tickets.length, ar)}</Text>
    {offline ? <Text style={s.error}>{ar ? "نسخة محفوظة دون اتصال. يتحقق الماسح من صلاحية الدخول وقد تكون حالة التذكرة تغيرت" : "Offline copy. Entry is always verified by the event scanner; ticket status may have changed."}</Text> : null}
    {tickets.map((ticket, index) => <WalletCard key={ticket.id} ticket={ticket} locale={locale} index={index + 1} />)}
  </ScrollView>;
}

function WalletCard({ ticket, locale, index }: { ticket: WalletTicket; locale: AppLocale; index: number }) {
  const s = useNativeStyles();
  const event = Array.isArray(ticket.events) ? ticket.events[0] : ticket.events;
  const ended = event?.ends_at ? Date.parse(event.ends_at) <= Date.now() : false;
  const valid = ticket.status === "valid" && !ended;
  return <View style={s.card}>
    <Text style={[s.heading, direction(locale)]}>{locale === "ar" ? `التذكرة ${index.toLocaleString("ar-BH")}` : `Ticket ${index}`}</Text><Text style={s.body}>{ticket.attendee_name}</Text>
    <Text style={s.body}>{ticket.ticket_types?.name} · {ticket.status}{ticket.checked_in ? locale === "ar" ? " · تم تسجيل الدخول" : " · Checked in" : ""}</Text>
    {valid && ticket.barcode ? <View style={{ alignItems: "center", padding: 10 }}><QrCode value={JSON.stringify({ v: 1, ticket: ticket.barcode, ...(event?.ends_at ? { expiresAt: event.ends_at } : {}) })} size={220} /><Text selectable style={s.muted}>{ticket.barcode}</Text></View> : null}
    {ended ? <Text style={s.muted}>{locale === "ar" ? "انتهت الفعالية" : "This event has ended."}</Text> : null}
  </View>;
}
