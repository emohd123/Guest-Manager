import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, ScrollView, View } from "react-native";
import { Text } from "../ui/typography";
import { answerTicketTransfer, customerSummary, NativeApiError, sendTicketTransfer, type AccountSummary, type WalletTicket } from "../api/nativeCustomer";
import { useCustomer } from "../features/customerContext";
import type { SocialProvider } from "../features/socialLogin";
import type { AppLocale } from "../features/nativeMarketplace";
import { groupWalletTickets, isTransferredOut, splitWalletGroups } from "../features/walletGroups";
import { readWallet, storeWallet } from "../storage/nativeWallet";
import { EventSliders, EventTicketsDetail, type TransferActions } from "../ui/TicketWallet";
import { direction, NativeButton, useNativeStyles } from "../ui/native-kit";
import { AccountOverview } from "../ui/AccountOverview";
import { NativeAuthForm } from "../ui/NativeAuthForm";
import { useForcedDark } from "../features/appAppearance";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ReceiveEmailSheet } from "../ui/ReceiveEmailSheet";

export function NativeAccountScreen({ locale, wallet, initialSignup = false, initialEventId, onStaff, onOpenPage, onLocale }: { locale: AppLocale; wallet?: boolean; /** Start on "Create your account" instead of "Welcome back". */ initialSignup?: boolean; initialEventId?: string | null; onStaff: () => void; onOpenPage: (path: string) => void; onLocale?: () => void }) {
  const s = useNativeStyles();
  const customer = useCustomer();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [signup, setSignup] = useState(initialSignup);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [offline, setOffline] = useState(false);
  const [data, setData] = useState<AccountSummary | null>(null);
  const [tickets, setTickets] = useState<WalletTicket[]>([]);
  const [receiveSheet, setReceiveSheet] = useState<"" | "prompt" | "edit">("");
  const [openEvent, setOpenEvent] = useState<string | null>(initialEventId ? `event:${initialEventId}` : null);
  useEffect(() => {
    if (!openEvent) return;
    // Android back returns from an event's tickets to the list of events.
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setOpenEvent(null); return true; });
    return () => subscription.remove();
  }, [openEvent]);
  const userId = customer.session?.userId;
  // The last server answer on screen, to tell whether a refresh brought anything new.
  const shownSummary = useRef("");
  const activeUser = useRef(userId);
  activeUser.current = userId;
  const { token, signOut } = customer;
  const load = useCallback(async () => {
    if (!userId) return;
    setBusy(true); setError(""); setOffline(false);
    // Show the tickets saved on this phone straight away; the fresh copy replaces them.
    let fresh = false;
    void readWallet(userId).then((saved) => {
      if (!fresh && activeUser.current === userId && saved.length) setTickets(saved);
    }).catch(() => undefined);
    try {
      const next = await customerSummary(await token());
      fresh = true;
      if (activeUser.current !== userId) return;
      shownSummary.current = JSON.stringify(next);
      setData(next); setTickets(next.tickets);
      await storeWallet(userId, next.tickets).catch(() => undefined);
      if (activeUser.current !== userId) await import("../storage/nativeWallet").then(({ clearWallet }) => clearWallet(userId));
    } catch (cause) {
      if (cause instanceof NativeApiError && [401, 403].includes(cause.status)) { await signOut(); shownSummary.current = ""; setTickets([]); setData(null); }
      else {
        const cached = await readWallet(userId).catch(() => []);
        if (activeUser.current !== userId) return;
        shownSummary.current = "";
        setTickets(cached); setOffline(cached.length > 0);
      }
      setError(cause instanceof Error ? cause.message : tr("Unable to load tickets.", "تعذر تحميل التذاكر"));
    } finally { setBusy(false); }
  }, [userId, token, signOut]);
  useEffect(() => { activeUser.current = userId; void load(); return () => { activeUser.current = undefined; }; }, [load, userId]);
  // Keep tickets current without closing the app: a scan at the door, a
  // transfer or a new purchase shows within seconds. Quiet refresh (no
  // spinner, errors ignored) every 10 s while the app is open, and at once
  // when the app comes back to the front.
  const refreshQuietly = useCallback(async () => {
    if (!userId || activeUser.current !== userId) return;
    try {
      const next = await customerSummary(await token());
      if (activeUser.current !== userId) return;
      setOffline(false);
      // Usually nothing changed since the last look, so leave the screen (and its QR codes) alone.
      const text = JSON.stringify(next);
      if (text === shownSummary.current) return;
      shownSummary.current = text;
      setData(next); setTickets(next.tickets);
      await storeWallet(userId, next.tickets).catch(() => undefined);
    } catch { /* keep what is on screen; the next try may work */ }
  }, [userId, token]);
  useEffect(() => {
    if (!userId) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const start = () => { if (!timer) timer = setInterval(() => void refreshQuietly(), 10_000); };
    const stop = () => { if (timer) clearInterval(timer); timer = undefined; };
    if (AppState.currentState === "active") start();
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") { void refreshQuietly(); start(); } else stop();
    });
    return () => { stop(); sub.remove(); };
  }, [userId, refreshQuietly]);
  // Signed in with Apple's Hide My Email and no real email added yet: ask once
  // (Skip remembers the choice on this phone for this account).
  const skipKey = userId ? `iticket-receive-email-asked:${userId}` : "";
  useEffect(() => {
    if (!skipKey || !data?.profile.privateRelay || data.profile.receiveEmail) return;
    let active = true;
    void AsyncStorage.getItem(skipKey).then((asked) => { if (active && !asked) setReceiveSheet("prompt"); }).catch(() => undefined);
    return () => { active = false; };
  }, [skipKey, data?.profile.privateRelay, data?.profile.receiveEmail]);
  const closeReceiveSheet = () => {
    if (receiveSheet === "prompt" && skipKey) void AsyncStorage.setItem(skipKey, "1").catch(() => undefined);
    setReceiveSheet("");
  };
  const receiveEmailSheet = customer.session ? <ReceiveEmailSheet visible={Boolean(receiveSheet)} prompt={receiveSheet === "prompt"} locale={locale} current={data?.profile.receiveEmail ?? null} token={token} onClose={closeReceiveSheet} onSaved={() => void load()} /> : null;
  async function login() {
    if (!email.trim() || !password || (signup && (!name.trim() || !confirmPassword))) { setError(tr("Complete all fields.", "يرجى ملء جميع الحقول")); return; }
    if (signup && password !== confirmPassword) { setError(tr("The two passwords do not match.", "كلمتا المرور غير متطابقتين")); return; }
    setBusy(true); setError("");
    try {
      const result = await customer.login(email, password, signup ? name.trim() : undefined);
      setPassword(""); setConfirmPassword("");
      if (result === "verify-email") { setSignup(false); setError(tr("Check your email to confirm your account, then sign in.", "تحقق من بريدك الإلكتروني لتأكيد الحساب، ثم سجل الدخول")); }
    }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Sign in failed.", "تعذر تسجيل الدخول")); }
    finally { setBusy(false); }
  }
  async function loginSocial(provider: SocialProvider) {
    if (busy) return;
    setBusy(true); setError("");
    try { await customer.loginSocial(provider); }
    catch (cause) { setError(cause instanceof Error ? cause.message : tr("Sign in failed.", "تعذر تسجيل الدخول")); }
    finally { setBusy(false); }
  }
  // Ticket transfers: each action reloads the tickets so the screen shows the new state.
  const transferActions: TransferActions = {
    send: async (ticketId, toEmail) => { await sendTicketTransfer(await token(), ticketId, toEmail); await load(); },
    answer: async (transferId, action) => { await answerTicketTransfer(await token(), transferId, action); await load(); },
  };
  // Sign in / create account always uses the dark look, like the rest of the screen around it.
  useForcedDark(customer.ready && !customer.session);
  if (!customer.ready) return <ActivityIndicator accessibilityLabel={tr("Loading", "جار التحميل")} />;
  const { upcoming, past } = splitWalletGroups(groupWalletTickets(tickets));
  const selected = customer.session ? [...upcoming, ...past].find((group) => group.key === openEvent) : undefined;
  if (selected) return <>{receiveEmailSheet}<EventTicketsDetail group={selected} locale={locale} offline={offline} transfers={transferActions} onBack={() => setOpenEvent(null)} onOpenPage={onOpenPage} /></>;
  if (customer.session && !wallet) return <>{receiveEmailSheet}<AccountOverview onReceiveEmail={() => setReceiveSheet("edit")} locale={locale} name={data?.profile.name || customer.session.name} email={customer.session.email} tickets={tickets.filter((ticket) => !isTransferredOut(ticket)).length} data={data} busy={busy} error={error} offline={offline} token={token} onRefresh={() => void load()} onTickets={() => onOpenPage("/account/tickets")} onStaff={onStaff} onOpenPage={onOpenPage} onLocale={onLocale} onSignOut={() => void signOut().catch(cause => setError(String(cause)))} /></>;
  if (!customer.session) return <NativeAuthForm
    locale={locale} signup={signup} busy={busy} error={error}
    name={name} email={email} password={password} confirmPassword={confirmPassword}
    onName={setName} onEmail={setEmail} onPassword={setPassword} onConfirmPassword={setConfirmPassword}
    onSubmit={() => void login()}
    onSocial={(provider) => void loginSocial(provider)}
    onToggleMode={() => { setSignup(!signup); setError(""); setConfirmPassword(""); }}
    onForgot={() => onOpenPage(email.trim() ? `/forgot-password?email=${encodeURIComponent(email.trim())}` : "/forgot-password")}
  />;
  return <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {receiveEmailSheet}
    {customer.session ? <Text style={[s.title, direction(locale)]}>{wallet ? tr("My tickets", "تذاكري") : tr("My account", "حسابي")}</Text> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {!customer.session ? null : <>
      {!wallet ? <View style={s.card}><Text style={s.heading}>{data?.profile.name || customer.session.name}</Text><Text style={s.body}>{customer.session.email}</Text><NativeButton secondary title={tr("Staff scanner", "ماسح تذاكر الموظفين")} onPress={onStaff} /><NativeButton secondary title={tr("Sign out", "تسجيل الخروج")} onPress={() => void signOut().catch((cause) => setError(String(cause)))} /></View> : null}
      <NativeButton secondary busy={busy} title={tr("Refresh", "تحديث")} onPress={() => void load()} />
      {offline ? <Text style={s.error}>{tr("Offline copy. Entry is always verified by the event scanner; ticket status may have changed.", "نسخة محفوظة دون اتصال. يتحقق الماسح من صلاحية الدخول وقد تكون حالة التذكرة تغيرت")}</Text> : null}
      {wallet && (tickets.length > 0 || !busy) ? <EventSliders upcoming={upcoming} past={past} incoming={data?.incomingTransfers ?? []} transfers={transferActions} locale={locale} onOpen={setOpenEvent} onBrowse={() => onOpenPage("/")} /> : null}
      {!wallet && !busy && tickets.length === 0 ? <Text style={s.body}>{tr("Your tickets will appear here after your booking is confirmed.", "ستظهر تذاكرك هنا بعد تأكيد الحجز")}</Text> : null}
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

