import React, { useEffect, useState } from "react";
import { ActivityIndicator, Linking, Pressable, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { DrawTicket } from "./DrawTicket";
import { PhoneField } from "./PhoneField";
import { Text } from "./typography";
import { direction, NativeButton, NativeField } from "./native-kit";
import { NativeApiError } from "../api/nativeCustomer";
import { loadDrawEntry, sendDrawEntry, type DrawEntry } from "../api/ticketDraw";
import { useAppAppearance } from "../features/appAppearance";
import { useCustomer } from "../features/customerContext";
import { formatDate } from "../features/format";
import type { AppLocale } from "../features/nativeMarketplace";
import { drawIsOpen, whatsOnDates, whatsOnDay, type WhatsOnItem } from "../features/whatsOn";

const INSTAGRAM = "iticket_bahrain";

type DrawItem = WhatsOnItem & { draw: NonNullable<WhatsOnItem["draw"]> };

export const winTickets = (tickets: number, ar: boolean) => ar ? tickets === 2 ? "اربح تذكرتين" : `اربح ${tickets} تذاكر` : `Win ${tickets} tickets`;

/** The ticket draw on the event's page: a yellow box, and the form in its place once the person presses the button. */
export function TicketDraw({ item, locale, startOpen, onSignIn }: { item: DrawItem; locale: AppLocale; /** Back from signing in: open the form straight away. */ startOpen: boolean; onSignIn: () => void }) {
  const { dark } = useAppAppearance();
  const customer = useCustomer();
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const row = ar ? "row-reverse" as const : "row" as const, align = ar ? "right" as const : "left" as const;
  const fg = dark ? "#F1F5F9" : "#101B32", muted = dark ? "#CBD5E1" : "#475569", gold = dark ? "#FCD34D" : "#B45309";
  const open = drawIsOpen(item);
  const userId = customer.session?.userId;
  const [form, setForm] = useState(startOpen && !!userId && open);
  const [loading, setLoading] = useState(false);
  const [entry, setEntry] = useState<DrawEntry | null>(null);
  // The details to start the form with. Empty until the account's answer is here.
  const [known, setKnown] = useState<DrawEntry | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [failed, setFailed] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const { token } = customer;

  useEffect(() => {
    if (!userId) { setEntry(null); setKnown(null); setForm(false); return; }
    let active = true;
    setLoading(true); setFailed(false);
    void (async () => {
      try {
        const found = await loadDrawEntry(await token(), item.id);
        if (!active) return;
        setEntry(found.entry);
        setKnown(found.entry ?? { name: found.name || customer.session?.name || "", phone: found.phone, instagram: "" });
        if (found.entry) setForm(false);
      } catch { if (active) setFailed(true); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [attempt, item.id, token, userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const at = new Date(item.draw.closes);
  const time = { timeZone: "Asia/Bahrain", hour: "numeric", minute: "2-digit", hour12: true } as const;
  const closes = `${formatDate(at, ar ? "ar-BH" : "en-GB", { timeZone: "Asia/Bahrain", weekday: "long", day: "numeric", month: "long" })}${ar ? "، " : ", "}${formatDate(at, ar ? "ar-BH" : "en-GB", time)}`;
  const announced = whatsOnDay(item.draw.announced, locale, { weekday: "long", day: "numeric", month: "long" });
  const line = (text: string) => <Text style={{ color: muted, fontSize: 14, lineHeight: 22, textAlign: align }}>{text}</Text>;
  const link = (title: string, onPress: () => void) => <Pressable accessibilityRole="button" onPress={onPress} hitSlop={6} style={{ alignSelf: ar ? "flex-end" : "flex-start", minHeight: 36, justifyContent: "center" }}><Text style={{ color: gold, fontSize: 13, fontWeight: "800" }}>{title}</Text></Pressable>;

  const rules = <>
    {link(showRules ? tr("Hide the rules", "إخفاء الشروط") : tr("Draw rules", "شروط السحب"), () => setShowRules((value) => !value))}
    {showRules ? <View style={{ gap: 9 }}>{drawRules(item, closes, announced, ar).map((rule) => <Text key={rule} style={{ color: muted, fontSize: 13, lineHeight: 21, textAlign: align }}>{`• ${rule}`}</Text>)}</View> : null}
  </>;

  if (entry && !form) return <View testID="ticket-draw" style={{ gap: 10 }}>
    <DrawTicket locale={locale} prize={winTickets(item.draw.tickets, ar)} title={(ar && item.titleAr) || item.title} date={whatsOnDates(item, locale)} venue={(ar && item.venueAr) || item.venue} entry={entry} conditions={[
      ...(open ? [
        tr(`Follow @${INSTAGRAM} on Instagram.`, `تابع \u200E@${INSTAGRAM}\u200E على إنستغرام.`),
        tr("Tag a friend under the draw post. More tags = more chances!", "منشن صديقًا في تعليقات منشور السحب. كل ما زاد المنشن، زادت فرصك!"),
        tr(`The draw closes ${closes}.`, `يُغلق السحب ${closes}.`),
      ] : [tr("The draw has closed.", "أُغلق السحب.")]),
      tr(`One winner is picked at random and announced on ${announced}.`, `يُختار فائز واحد عشوائيًا ويُعلن يوم ${announced}.`),
      tr("This is your entry in the draw. It does not let you into the event.", "هذه مشاركتك في السحب، ولا تتيح دخول الفعالية."),
    ]} />
    {open ? <>
      <NativeButton title={tr("Open Instagram", "افتح إنستغرام")} onPress={() => void Linking.openURL(`https://www.instagram.com/${INSTAGRAM}/`)} />
      {link(tr("Change my details", "تعديل بياناتي"), () => setForm(true))}
    </> : null}
    {rules}
  </View>;

  return <View testID="ticket-draw" style={{ borderRadius: 16, borderWidth: 1, borderColor: dark ? "#FCD34D66" : "#FCD34D", backgroundColor: dark ? "#FCD34D14" : "#FFFBEB", padding: 15, gap: 10 }}>
    <View style={{ flexDirection: row, alignItems: "center", gap: 9 }}><Feather name="gift" size={20} color={gold} /><Text accessibilityRole="header" style={{ flex: 1, color: fg, fontSize: 17, lineHeight: 26, fontWeight: "900", textAlign: align }}>{winTickets(item.draw.tickets, ar)}</Text></View>
    {entry ? null : !open ? line(tr("The draw has closed.", "أُغلق السحب.")) : form ? null : <>
      {line(tr(`Register to enter the draw before ${closes}.`, `سجّل لدخول السحب قبل ${closes}.`))}
      <NativeButton title={tr("Register for the draw", "سجّل في السحب")} busy={!customer.ready} onPress={() => userId ? setForm(true) : onSignIn()} />
      {userId ? null : line(tr("You need an iTicket account to enter.", "تحتاج إلى حساب iTicket للمشاركة."))}
    </>}
    {form && open ? loading ? <ActivityIndicator color={gold} style={{ padding: 20 }} accessibilityLabel={tr("Loading", "جار التحميل")} /> : failed || !known ? <>
      {line(tr("We couldn't open the form. Check your connection and try again.", "تعذر فتح النموذج. تحقق من الاتصال وحاول مرة أخرى."))}
      <NativeButton title={tr("Try again", "حاول مرة أخرى")} onPress={() => setAttempt((value) => value + 1)} />
    </> : <DrawForm key={userId} locale={locale} known={known} editing={!!entry} onSend={async (details) => {
      const saved = await sendDrawEntry(await token(), item.id, details);
      setEntry(saved.entry); setKnown(saved.entry); setForm(false);
    }} /> : null}
    {rules}
  </View>;
}

function DrawForm({ locale, known, editing, onSend }: { locale: AppLocale; known: DrawEntry; editing: boolean; onSend: (entry: DrawEntry) => Promise<void> }) {
  const ar = locale === "ar";
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [name, setName] = useState(known.name);
  const [phone, setPhone] = useState(known.phone);
  const [instagram, setInstagram] = useState(known.instagram);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send() {
    if (busy) return;
    const handle = instagram.trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "");
    const digits = phone.replace(/\D/g, "");
    if (name.trim().length < 2) { setError(tr("Enter your full name.", "أدخل اسمك الكامل.")); return; }
    if (phone.startsWith("+973") ? !/^973[1-9]\d{7}$/.test(digits) : digits.length < 8) { setError(tr("Enter a valid mobile number.", "أدخل رقم هاتف صحيحًا.")); return; }
    if (!/^[a-z0-9_.]{1,30}$/i.test(handle)) { setError(tr("Enter your Instagram username, like iticket_bahrain.", "أدخل اسم حسابك في إنستغرام، مثل iticket_bahrain.")); return; }
    setBusy(true); setError("");
    try { await onSend({ name: name.trim(), phone, instagram: handle }); }
    catch (cause) {
      const status = cause instanceof NativeApiError ? cause.status : 0;
      setError(status === 409 ? tr("This mobile number is already in the draw.", "رقم الهاتف هذا مسجل في السحب بالفعل.")
        : status === 410 ? tr("The draw has closed.", "أُغلق السحب.")
        : status === 400 ? tr("Please check your name, mobile number and Instagram username.", "يرجى التحقق من الاسم ورقم الهاتف واسم حساب إنستغرام.")
        : status === 401 ? tr("Please sign in again.", "يرجى تسجيل الدخول مرة أخرى.")
        : status === 429 ? tr("Too many attempts. Please wait a few minutes.", "محاولات كثيرة. يرجى الانتظار بضع دقائق.")
        : tr("We couldn't save it. Check your connection and try again.", "تعذر الحفظ. تحقق من الاتصال وحاول مرة أخرى."));
      setBusy(false);
    }
  }

  return <View style={{ gap: 12 }}>
    <NativeField label={tr("Full name", "الاسم الكامل")} locale={locale} value={name} onChangeText={setName} autoComplete="name" textContentType="name" maxLength={120} />
    <PhoneField label={tr("Mobile number", "رقم الهاتف")} locale={locale} value={phone} onChange={setPhone} />
    <NativeField label={tr("Instagram username", "اسم حسابك في إنستغرام")} locale={locale} value={instagram} onChangeText={setInstagram} autoCapitalize="none" autoCorrect={false} autoComplete="off" placeholder="@username" maxLength={80} returnKeyType="done" onSubmitEditing={() => void send()} />
    {error ? <ErrorText text={error} locale={locale} /> : null}
    <NativeButton title={editing ? tr("Save", "حفظ") : tr("Enter the draw", "دخول السحب")} busy={busy} onPress={() => void send()} />
    <SmallPrint locale={locale} text={tr("We use these details only for this draw.", "نستخدم هذه البيانات لهذا السحب فقط.")} />
  </View>;
}

function ErrorText({ text, locale }: { text: string; locale: AppLocale }) {
  return <Text accessibilityRole="alert" style={[{ backgroundColor: "#FEF2F2", borderRadius: 14, padding: 12, color: "#B91C1C", fontSize: 14, lineHeight: 22, fontWeight: "700" }, direction(locale)]}>{text}</Text>;
}

function SmallPrint({ text, locale }: { text: string; locale: AppLocale }) {
  const { dark } = useAppAppearance();
  return <Text style={[{ color: dark ? "#A4B4CB" : "#64748B", fontSize: 12, lineHeight: 19 }, direction(locale)]}>{text}</Text>;
}

/** Apple asks for the full rules inside the app, with a line saying that Apple has no part in the draw. */
function drawRules(item: DrawItem, closes: string, announced: string, ar: boolean) {
  const handle = `\u200E@${INSTAGRAM}\u200E`;
  const day = whatsOnDay(item.from, ar ? "ar" : "en", { day: "numeric", month: "long", year: "numeric" });
  const tickets = item.draw.tickets;
  return ar ? [
    "ينظم السحب \u200EOneStone Ads\u200E، مالكة iTicket.",
    `الجائزة: ${tickets === 2 ? "تذكرتان" : `${tickets} تذاكر`} لفعالية ${item.titleAr || item.title}، ${day}. ${tickets === 2 ? "يحصل فائز واحد على التذكرتين" : "يحصل فائز واحد عليها كلها"}.`,
    `للمشاركة: تابع ${handle} في إنستغرام، ومنشن صديقًا في تعليقات منشور السحب، ثم سجّل هنا في التطبيق.`,
    "المشاركة مجانية ولا يلزم شراء أي شيء.",
    "كل ما زاد المنشن، زادت فرصك: يسجّل كل شخص مرة واحدة في التطبيق، بحساب واحد ورقم هاتف واحد. كل صديق مختلف تمنشنه في تعليقات منشور السحب قبل إغلاقه يُحسب فرصة واحدة، ولا يُحسب منشن الصديق نفسه أكثر من مرة.",
    `يُغلق السحب ${closes} (بتوقيت البحرين). يُعلن الفائز يوم ${announced}.`,
    "يفوز فقط من سجّل في التطبيق. يختار نظام iTicket الفائز عشوائيًا، وتزيد احتمالية الفوز بعدد الفرص: منشن 3 أصدقاء يعني 3 فرص.",
    `نتواصل مع الفائز عبر الهاتف أو إنستغرام. إذا لم يرد الفائز حتى الساعة 12:00 ظهرًا يوم ${day}، أو لم يلتزم بهذه الشروط، نختار فائزًا آخر عشوائيًا.`,
    "لا يجوز بيع التذاكر أو استبدالها بمبلغ نقدي. تطبق شروط الدخول الخاصة بالمكان. إذا أُلغيت الفعالية أو تغيّر موعدها، يُطبق قرار منظمها بشأن التذاكر.",
    "نستخدم اسمك ورقم هاتفك واسم حسابك في إنستغرام وبريد حسابك فقط لإدارة هذا السحب والتواصل مع الفائز.",
    "هذا السحب من تنظيم iTicket وليس من منظم الفعالية أو المكان. Apple وGoogle وInstagram ليست راعية لهذا السحب ولا علاقة لها به بأي شكل.",
    "للاستفسار: support@iticket.info",
  ] : [
    "The draw is run by OneStone Ads, owner of iTicket.",
    `Prize: ${tickets} tickets to ${item.title}, ${day}. One winner gets ${tickets === 2 ? "both" : "them all"}.`,
    `To enter: follow @${INSTAGRAM} on Instagram, tag a friend in the comments of the draw post, then register here in the app.`,
    "Entering is free. You don't need to buy anything.",
    "More tags = more chances: each person registers once in the app, with one account and one mobile number. Each different friend you tag in the comments of the draw post before it closes counts as one chance. Tagging the same friend again does not count again.",
    `The draw closes ${closes} (Bahrain time). The winner is announced on ${announced}.`,
    "Only people registered in the app can win. The iTicket system picks the winner at random, and more chances make you more likely to be picked: 3 friends tagged means 3 chances.",
    `We contact the winner by mobile number or Instagram. If the winner does not answer by 12:00 noon on ${day}, or did not follow these rules, we pick another winner at random.`,
    "The tickets cannot be sold or exchanged for cash. The venue's own entry rules apply. If the event is cancelled or moved, its organizer's decision on the tickets applies.",
    "We use your name, mobile number, Instagram username and account email only to run this draw and contact the winner.",
    "This draw is run by iTicket, not by the event's organizer or venue. Apple, Google and Instagram are not sponsors of this draw and are not involved in it in any way.",
    "Questions: support@iticket.info",
  ];
}
