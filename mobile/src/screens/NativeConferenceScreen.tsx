import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Linking, Platform, Pressable, ScrollView, View } from "react-native";
import Feather from "@expo/vector-icons/Feather";
import { LinearGradient } from "expo-linear-gradient";
import { BrandWordmark } from "../ui/BrandWordmark";
import { Text } from "../ui/typography";
import * as DocumentPicker from "expo-document-picker";
import { accessPrivateEvent, fetchPrivateConference, submitPrivateConferenceQuestion, updatePrivateConferenceAgenda, UnauthorizedError } from "../api/mobileClient";
import { answerQuestion, conferenceList, NativeApiError, speakerData, uploadSpeakerFile, type ConferenceListing, type SpeakerData } from "../api/nativeCustomer";
import type { AppLocale } from "../features/nativeMarketplace";
import { clearPrivateConferenceSession, loadPrivateConferenceSession, savePrivateConferenceSession } from "../storage/conferenceSession";
import type { PrivateConferenceData, PrivateConferenceSession } from "../types";
import { QrCode } from "../ui/QrCode";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { NativePushSettings } from "../ui/NativePushSettings";
import { disconnectNativePush } from "../features/nativePush";
import { GuestListsSection } from "./NativeGuestLists";

type Section = "home" | "agenda" | "speakers" | "resources" | "questions";
export function NativeConferenceScreen({ locale, onExit, onSignIn }: { locale: AppLocale; onExit: () => void; onSignIn?: () => void }) {
  const ar = locale === "ar";
  const s = useNativeStyles();
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const [session, setSession] = useState<PrivateConferenceSession | null>(null);
  const [ready, setReady] = useState(false);
  const [listing, setListing] = useState<ConferenceListing[]>([]);
  const [listingBusy, setListingBusy] = useState(true);
  const [chosen, setChosen] = useState<ConferenceListing | null>(null);
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [speakerMode, setSpeakerMode] = useState(false);
  const [data, setData] = useState<PrivateConferenceData | null>(null);
  const [speaker, setSpeaker] = useState<SpeakerData | null>(null);
  const [section, setSection] = useState<Section>("home");
  const [busy, setBusy] = useState(false);
  const [action, setAction] = useState("");
  const [error, setError] = useState("");
  const [question, setQuestion] = useState("");
  const [questionSession, setQuestionSession] = useState("");
  const [resourceTitle, setResourceTitle] = useState("");
  const [message, setMessage] = useState("");
  const live = useRef(true);
  const inFlight = useRef(false);
  const currentToken = useRef("");
  currentToken.current = session?.token ?? "";
  const signOut = useCallback(async () => {
    await disconnectNativePush("conference");
    currentToken.current = "";
    setSession(null); setData(null); setSpeaker(null); setCode(""); setSection("home");
    await clearPrivateConferenceSession();
  }, []);
  useEffect(() => {
    live.current = true;
    void loadPrivateConferenceSession().then((next) => { if (live.current) setSession(next); }).catch(() => undefined).finally(() => { if (live.current) setReady(true); });
    void conferenceList().then((result) => { if (live.current) setListing(result.conferences); }).catch((cause) => { if (live.current) setError(cause.message); }).finally(() => { if (live.current) setListingBusy(false); });
    return () => { live.current = false; };
  }, []);
  const load = useCallback(async () => {
    if (!session || inFlight.current) return;
    const requestToken = session.token;
    inFlight.current = true;
    try {
      if (Date.parse(session.expiresAt) <= Date.now()) { await signOut(); return; }
      const next = session.role === "speaker" ? await speakerData(requestToken) : await fetchPrivateConference(requestToken);
      if (!live.current || requestToken !== currentToken.current) return;
      if (session.role === "speaker") setSpeaker(next as SpeakerData); else setData(next as PrivateConferenceData);
      setError("");
    } catch (cause) {
      if (!live.current || requestToken !== currentToken.current) return;
      if ((cause instanceof NativeApiError || cause instanceof UnauthorizedError) && [401, 403].includes(cause.status)) await signOut();
      setError(cause instanceof Error ? cause.message : "Unable to load conference.");
    } finally { inFlight.current = false; }
  }, [session, signOut]);
  useEffect(() => {
    if (!session) return;
    void load();
    const timer = setInterval(() => void load(), 10000);
    return () => clearInterval(timer);
  }, [load, session]);
  async function login() {
    setBusy(true); setError("");
    try {
      const result = await accessPrivateEvent(username, code, chosen?.id, speakerMode ? "speaker" : "attendee");
      const next: PrivateConferenceSession = { token: result.accessToken, eventId: result.eventId, guestId: result.guestId,
        username: result.username, expiresAt: result.expiresAt, role: result.role === "speaker" ? "speaker" : "attendee" };
      await savePrivateConferenceSession(next);
      setSession(next); setCode(""); setMessage("");
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to sign in."); }
    finally { setBusy(false); }
  }
  async function perform(id: string, work: () => Promise<unknown>) {
    if (action) return;
    setAction(id); setError(""); setMessage("");
    try { await work(); await load(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Please try again."); }
    finally { setAction(""); }
  }
  async function upload() {
    if (!session || !resourceTitle.trim()) { setError(tr("Add a file title first.", "أدخل عنوان الملف أولاً")); return; }
    const result = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false, type: ["application/pdf", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "image/jpeg", "image/png"] });
    if (result.canceled) return;
    const file = result.assets[0];
    if (file.size && file.size > 25 * 1024 * 1024) { setError(tr("The file must be 25 MB or smaller.", "يجب ألا يتجاوز الملف ٢٥ ميغابايت")); return; }
    const form = new FormData();
    form.append("title", resourceTitle.trim());
    if (questionSession) form.append("sessionId", questionSession);
    if (Platform.OS === "web" && file.file) form.append("file", file.file);
    else form.append("file", { uri: file.uri, name: file.name, type: file.mimeType || "application/pdf" } as unknown as Blob);
    await perform("upload", async () => { await uploadSpeakerFile(session.token, form); setResourceTitle(""); setMessage(tr("Resource uploaded.", "تم رفع الملف")); });
  }
  function openResource(url: string) {
    if (!/^https?:\/\//i.test(url)) { setError(tr("This link is unavailable.", "هذا الرابط غير متاح")); return; }
    void Linking.openURL(url).catch(() => setError(tr("Could not open this resource.", "تعذر فتح الملف")));
  }
  if (!ready) return <ActivityIndicator />;
  const sessions = data?.sessions || speaker?.sessions || [];
  const active = sessions.find((item) => item.id === questionSession);
  const sections: Section[] = session?.role === "speaker" ? ["home", "agenda", "questions", "resources"] : ["home", "agenda", "speakers", "resources"];
  const labels = { home: tr("Overview", "نظرة عامة"), agenda: tr("Schedule", "البرنامج"), speakers: tr("Speakers", "المتحدثون"), resources: tr("Resources", "الملفات"), questions: tr("Guest questions", "أسئلة الحضور") };
  return <View style={s.root}>
    <View style={s.header}><Pressable accessibilityRole="button" accessibilityLabel={tr("Back to events", "العودة للفعاليات")} onPress={onExit} style={{ paddingVertical: 16, paddingRight: 8 }}><Feather name="arrow-left" size={20} color={s.body.color} /></Pressable>{session ? <Text numberOfLines={1} style={[s.heading, { flex: 1, fontSize: 13 }]}>{data?.conference.title || speaker?.conference.title || tr("Your conference", "مؤتمرك")}</Text> : <BrandWordmark />}{session ? <Pressable accessibilityRole="button" accessibilityLabel={tr("Sign out of conference", "تسجيل الخروج من المؤتمر")} onPress={() => void signOut().catch((cause) => setError(cause.message))} style={{ paddingVertical: 16, paddingLeft: 8 }}><Feather name="log-out" size={20} color={s.body.color} /></Pressable> : <View style={{ width: 20 }} />}</View>
    <ScrollView style={s.root} contentContainerStyle={s.content} keyboardShouldPersistTaps="handled">
    {chosen || session ? <Text style={[s.title, direction(locale)]}>{session ? data?.conference.title || speaker?.conference.title || tr("Your conference", "مؤتمرك") : chosen?.title}</Text> : <>
      <LinearGradient colors={["#13263B", "#090C14", "#151222"]} style={{ borderRadius: 32, padding: 24, paddingVertical: 36, gap: 18 }}><View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}><Feather name="shield" size={18} color="#A5F3FC" /><Text style={{ color: "#CFFAFE", fontSize: 11, fontWeight: "900" }}>{tr("PRIVATE CONFERENCES", "المؤتمرات الخاصة")}</Text></View><Text style={{ color: "white", fontSize: 30, lineHeight: 39, fontWeight: "900" }}>{tr("Your private event space", "مساحتك للفعاليات الخاصة")}</Text><Text style={{ color: "#E2E8F0", fontSize: 15, lineHeight: 26 }}>{tr("Choose your conference first. Its access page will securely ask for the attendee name and code supplied by that organiser.", "اختر مؤتمرك أولاً. ستطلب صفحة الدخول اسم الحاضر ورمز الدخول المقدم من المنظم بشكل آمن.")}</Text></LinearGradient>
      <GuestListsSection locale={locale} onSignIn={onSignIn} />
      <Text style={s.body}>{tr("Private access is kept separate for every conference.", "يُحفظ الوصول الخاص بشكل منفصل لكل مؤتمر.")}</Text><Text style={{ color: "#0891B2", fontWeight: "900", fontSize: 12 }}>{listing.length} {tr("available", "متاح")}</Text><Text style={s.heading}>{tr("Available private events", "الفعاليات الخاصة المتاحة")}</Text>
    </>}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {message ? <Text accessibilityLiveRegion="polite" style={s.body}>{message}</Text> : null}
    {!session ? <>
      {chosen ? <View style={s.card}>
        <Text style={s.body}>{chosen.description}</Text>
        <NativeField label={tr("Username", "اسم المستخدم")} locale={locale} value={username} onChangeText={setUsername} autoCapitalize="none" />
        <NativeField label={tr("Your access code", "رمز الدخول الخاص بك")} locale={locale} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} secureTextEntry />
        <NativeButton secondary title={speakerMode ? tr("Speaker access selected — switch to guest", "دخول المتحدث — التبديل إلى ضيف") : tr("Guest access selected — switch to speaker", "دخول الضيف — التبديل إلى متحدث")} onPress={() => setSpeakerMode(!speakerMode)} />
        <NativeButton title={tr("Open conference", "فتح المؤتمر")} busy={busy} disabled={!username.trim() || !code.trim()} onPress={() => void login()} />
        <NativeButton secondary title={tr("Choose another conference", "اختيار مؤتمر آخر")} onPress={() => setChosen(null)} />
      </View> : listing.map((item) => <View key={item.id} style={[s.card, { padding: 0, overflow: "hidden", borderRadius: 24 }]}>
        {item.coverImageUrl ? <Image source={{ uri: item.coverImageUrl }} style={{ width: "100%", height: 176 }} /> : null}
        <View style={{ padding: 20, gap: 12 }}><Text style={{ color: "#0891B2", fontSize: 12, fontWeight: "700" }}>{new Date(item.startsAt).toLocaleDateString(ar ? "ar-BH" : "en-BH", { timeZone: "Asia/Bahrain", month: "short", day: "numeric", year: "numeric" })}</Text><Text style={s.heading}>{item.title}</Text><Text numberOfLines={3} style={s.body}>{item.description}</Text><View style={s.row}><Feather name="map-pin" size={16} color="#0891B2" /><Text style={s.muted}>{item.venueName}</Text></View>
        <NativeButton title={item.hasEnded ? tr("Conference ended", "انتهى المؤتمر") : item.accessConfigured === false ? tr("Access code pending", "رمز الدخول قيد الإعداد") : tr("Open access page", "فتح صفحة الدخول")} disabled={item.hasEnded || item.accessConfigured === false} onPress={() => { setChosen(item); setError(""); }} />
        </View>
      </View>)}
      {listingBusy ? <ActivityIndicator /> : null}
      {!listingBusy && !chosen && listing.length === 0 ? <Text style={s.body}>{tr("No conferences are currently available.", "لا توجد مؤتمرات متاحة حالياً")}</Text> : null}
    </> : <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>{sections.map((item) => <NativeButton key={item} secondary={section !== item} title={labels[item]} onPress={() => setSection(item)} />)}</ScrollView>
      {!data && !speaker && !error ? <ActivityIndicator /> : null}
      <NativeButton secondary title={tr("Refresh", "تحديث")} onPress={() => void load()} />
      {section === "home" ? <>
        <NativePushSettings locale={locale} conferenceToken={session.token} />
        <View style={s.card}><Text style={s.heading}>{tr("Conference overview", "نظرة عامة على المؤتمر")}</Text><Text style={s.body}>{data?.conference.description || speaker?.speakerName}</Text></View>
        {data ? <View style={s.card}><Text style={s.heading}>{tr("Your access pass", "بطاقة دخولك")}</Text>{data.attendee.ticketBarcode ? <View style={{ alignItems: "center" }}><QrCode value={JSON.stringify({ v: 1, ticket: data.attendee.ticketBarcode, expiresAt: data.conference.endsAt || session.expiresAt })} /></View> : <Text style={s.body}>{tr("Your organiser has not issued a valid entry pass yet. Please contact registration.", "لم يصدر المنظم بطاقة دخول صالحة بعد. يرجى التواصل مع مكتب التسجيل")}</Text>}<Text style={s.body}>{data.attendee.name}</Text><Text style={s.muted}>{data.conference.venueName}</Text></View> : null}
        {data?.announcements.map((item) => <View key={item.id} style={s.card}><Text style={s.heading}>{item.title}</Text><Text style={s.body}>{item.body}</Text></View>)}
        {data?.venueMapUrl ? <NativeButton secondary title={tr("Venue map", "خريطة المكان")} onPress={() => openResource(data.venueMapUrl)} /> : null}
      </> : null}
      {section === "agenda" ? [...sessions].sort((a, b) => (a.startsAt || "").localeCompare(b.startsAt || "")).map((item) => <View key={item.id} style={s.card}>
        <Text style={s.heading}>{item.title}</Text><Text style={s.muted}>{item.startsAt ? new Date(item.startsAt).toLocaleString(ar ? "ar-BH" : "en-BH", { timeZone: "Asia/Bahrain" }) : ""} · {item.location}</Text><Text style={s.body}>{item.speaker}</Text><Text style={s.body}>{item.description}</Text>
        {data ? <NativeButton secondary title={data.attendee.savedSessionIds.includes(item.id) ? tr("Remove from my agenda", "إزالة من برنامجي") : tr("Save to my agenda", "حفظ في برنامجي")} busy={action === item.id} disabled={Boolean(action)} onPress={() => void perform(item.id, () => updatePrivateConferenceAgenda(session.token, item.id, !data.attendee.savedSessionIds.includes(item.id)))} /> : null}
        <NativeButton secondary title={tr("Session questions", "أسئلة الجلسة")} onPress={() => { setQuestionSession(item.id); setSection("questions"); }} />
      </View>) : null}
      {section === "questions" ? <>
        {speaker ? speaker.questions.map((item) => <View key={item.id} style={s.card}><Text style={s.heading}>{item.attendeeName}</Text><Text style={s.muted}>{sessions.find((row) => row.id === item.sessionId)?.title}</Text><Text style={s.body}>{item.body}</Text><NativeButton secondary title={item.status === "answered" ? tr("Reopen question", "إعادة فتح السؤال") : tr("Mark answered", "تمت الإجابة")} disabled={Boolean(action)} busy={action === item.id} onPress={() => void perform(item.id, () => answerQuestion(session.token, item.id, item.status === "answered" ? "open" : "answered"))} /></View>) : <View style={s.card}>
          <Text style={s.heading}>{active?.title || tr("Choose a session in the schedule", "اختر جلسة من البرنامج")}</Text>
          <NativeField label={tr("Your question (up to 600 characters)", "سؤالك (حتى ٦٠٠ حرف)")} locale={locale} value={question} onChangeText={setQuestion} multiline maxLength={600} />
          <NativeButton title={tr("Send to speaker", "إرسال إلى المتحدث")} busy={action === "question"} disabled={!active || !question.trim()} onPress={() => void perform("question", async () => { await submitPrivateConferenceQuestion(session.token, session.eventId, questionSession, question.trim()); setQuestion(""); setMessage(tr("Your question was sent with your registered name.", "تم إرسال سؤالك باسمك المسجل")); })} />
        </View>}
        {speaker && speaker.questions.length === 0 ? <Text style={s.body}>{tr("No questions yet. New questions refresh automatically.", "لا توجد أسئلة بعد. يتم تحديث الأسئلة تلقائياً")}</Text> : null}
      </> : null}
      {section === "speakers" ? data?.speakers.map((person) => <View key={person.id} style={s.card}>{person.imageUrl ? <Image source={{ uri: person.imageUrl }} style={{ height: 230, width: "100%", borderRadius: 16 }} resizeMode="contain" /> : null}<Text style={s.heading}>{person.name}</Text><Text style={s.body}>{person.role}</Text><Text style={s.body}>{person.bio}</Text></View>) : null}
      {section === "resources" ? <>
        {speaker ? <View style={s.card}><NativeField label={tr("File title", "عنوان الملف")} locale={locale} value={resourceTitle} onChangeText={setResourceTitle} /><Text style={s.muted}>{tr("Files are visible to conference guests. Up to 25 MB.", "الملفات متاحة لضيوف المؤتمر. الحد الأقصى ٢٥ ميغابايت")}</Text><NativeButton title={tr("Select and upload a file", "اختيار ملف ورفعه")} busy={action === "upload"} onPress={() => void upload().catch((cause) => setError(cause.message))} /></View> : null}
        {(data?.resources || speaker?.resources || []).map((item) => <NativeButton key={item.id} secondary title={item.title} onPress={() => openResource(item.url)} />)}
      </> : null}
      <NativeButton secondary title={tr("Sign out of conference", "تسجيل الخروج من المؤتمر")} onPress={() => void signOut().catch((cause) => setError(cause.message))} />
    </>}
  </ScrollView></View>;
}
