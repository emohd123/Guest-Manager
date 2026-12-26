import React, { useEffect, useRef, useState } from "react";
import { Image, Linking, Modal, PanResponder, Platform, Pressable, ScrollView, Share, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Text } from "../ui/typography";
import Feather from "@expo/vector-icons/Feather";
import { nativeRequest } from "../api/nativeCustomer";
import { getApiBaseUrl } from "../config";
import { formatCurrency } from "../features/format";
import { Picture } from "../ui/Picture";
import { useCustomer } from "../features/customerContext";
import { appPageUrl, checkoutAmounts, eventTitle, nativeEventDate, type AppLocale } from "../features/nativeMarketplace";
import type { DiscoverEvent } from "../types";
import { direction, NativeButton, NativeField, useNativeStyles } from "../ui/native-kit";
import { InAppPaymentSheet, type InAppPaymentOutcome } from "../ui/InAppPaymentSheet";
import { page, useScreen } from "../ui/page";
import { CoverVideo } from "../ui/CoverVideo";
import { EventGallerySlider } from "../ui/EventGallerySlider";

type PaymentMethod = "card" | "benefit" | "mpgs";
function plainText(value: string) { return value.replace(/<br\s*\/?\s*>|<\/p>/gi, "\n").replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&"); }
export function NativeEventScreen({ event, locale, saved, onSave, onSignIn, onTickets, onOpenPage, quantities, onQuantitiesChange, relatedEvents = [], onSelectRelated }: { event: DiscoverEvent; locale: AppLocale; saved: boolean; onSave: () => void; onSignIn: () => void; onTickets: (eventId?: string) => void; onOpenPage: (path: string) => void; quantities: Record<string, number>; onQuantitiesChange: (next: Record<string, number>) => void; relatedEvents?: DiscoverEvent[]; onSelectRelated?: (event: DiscoverEvent) => void }) {
  const ar = locale === "ar";
  const base = useNativeStyles();
  // A compact event-specific hierarchy; other account/conference screens retain
  // their existing sizing, and interactive controls keep 44dp touch targets.
  const s = { ...base,
    content: { ...base.content, padding: 12, paddingBottom: 100, gap: 12 },
    card: { ...base.card, padding: 12, borderRadius: 14, gap: 8 },
    title: { ...base.title, fontSize: 22, lineHeight: 29 },
    heading: { ...base.heading, fontSize: 16, lineHeight: 23 },
    body: { ...base.body, fontSize: 13, lineHeight: 21 },
    muted: { ...base.muted, fontSize: 11, lineHeight: 18 },
  };
  const tr = (en: string, arabic: string) => ar ? arabic : en;
  const highlights = (ar && event.highlightsAr?.length ? event.highlightsAr : event.highlights) ?? [];
  const faq = (ar && event.faqAr?.length ? event.faqAr : event.faq) ?? [];
  const terms = (ar && event.termsAr?.length ? event.termsAr : event.terms) ?? [];
  const [openFaq, setOpenFaq] = useState(0);
  const scheduleTime = (value: string) => {
    const options: Intl.DateTimeFormatOptions = { hour: "numeric", minute: "2-digit" };
    try { return new Date(value).toLocaleTimeString(ar ? "ar-BH" : "en-BH", { ...options, timeZone: event.timezone || "Asia/Bahrain" }); }
    catch { return new Date(value).toLocaleTimeString(ar ? "ar-BH" : "en-BH", { ...options, timeZone: "Asia/Bahrain" }); }
  };
  const { width: windowWidth, twoColumns } = useScreen();
  const customer = useCustomer();
  const setQuantities = (next: Record<string, number> | ((previous: Record<string, number>) => Record<string, number>)) => onQuantitiesChange(typeof next === "function" ? next(quantities) : next);
  const [busy, setBusy] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [promoCode, setPromoCode] = useState("");
  const [promo, setPromo] = useState<{ code: string; percentage: number } | null>(null);
  const [promoBusy, setPromoBusy] = useState(false);
  const [error, setError] = useState("");
  const [complete, setComplete] = useState(false);
  const insets = useSafeAreaInsets();
  const busyRef = useRef(busy);
  busyRef.current = busy;
  const closeReview = () => { if (!busyRef.current) setReviewing(false); };
  // iOS has no back button: a swipe right from the left edge closes the checkout, like a normal iPhone screen.
  const edgeSwipe = useRef(PanResponder.create({
    onMoveShouldSetPanResponderCapture: (event, gesture) => Platform.OS === "ios" && event.nativeEvent.pageX - gesture.dx < 40 && gesture.dx > 12 && Math.abs(gesture.dy) < Math.abs(gesture.dx),
    onPanResponderRelease: (_event, gesture) => { if (gesture.dx > 80) closeReview(); },
  })).current;
  const checkoutInFlight = useRef(false);
  const checkoutComplete = useRef(false);
  const [hasReservedSeating, setHasReservedSeating] = useState(false);
  const [seatKind, setSeatKind] = useState<"tables" | "seats" | "mixed">("tables");
  const [seatChips, setSeatChips] = useState<Array<{ label: string; price: number; color: string }>>([]);
  const [seatingBusy, setSeatingBusy] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("benefit");
  const [paymentStatus, setPaymentStatus] = useState<{ benefit: boolean; mpgs: boolean; stripe: boolean; loaded: boolean }>({ benefit: false, mpgs: false, stripe: false, loaded: false });
  const [paymentOpened, setPaymentOpened] = useState(false);
  const [paymentUrl, setPaymentUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    // Same source the website checkout uses to decide which payment options to offer.
    void nativeRequest<{ enabled?: boolean; mpgsEnabled?: boolean; stripeEnabled?: boolean }>("/api/payments/benefit/status")
      .then((result) => { if (active) setPaymentStatus({ benefit: Boolean(result.enabled), mpgs: Boolean(result.mpgsEnabled), stripe: Boolean(result.stripeEnabled), loaded: true }); })
      // If the options cannot be loaded, the server still validates the order.
      .catch(() => undefined);
    return () => { active = false; };
  }, []);
  useEffect(() => {
    let active = true;
    setHasReservedSeating(false);
    void nativeRequest<{ hasReservedSeating?: boolean; seatChips?: Array<{ label: string; price: number; color: string }>; seatKind?: "tables" | "seats" | "mixed" }>(`/api/mobile/v1/events/${event.id}/booking-options`).then((result) => { if (active) { setHasReservedSeating(result.hasReservedSeating === true); setSeatChips(Array.isArray(result.seatChips) ? result.seatChips : []); setSeatKind(result.seatKind === "seats" || result.seatKind === "mixed" ? result.seatKind : "tables"); } }).catch(() => { if (active) setHasReservedSeating(false); });
    return () => { active = false; };
  }, [event.id]);
  async function openReservedSeating() {
    if (seatingBusy || !hasReservedSeating) return;
    setSeatingBusy(true);
    try {
      const result = await nativeRequest<{ hasReservedSeating?: boolean }>(`/api/mobile/v1/events/${event.id}/booking-options`);
      setHasReservedSeating(result.hasReservedSeating === true);
      // Opens the website seat map straight away, full screen, in the app's colours.
      if (result.hasReservedSeating === true) onOpenPage(`${event.publicUrl}${event.publicUrl.includes("?") ? "&" : "?"}openSeats=1#tickets`);
      else setError(tr("Reserved seating is no longer available for this event.", "لم تعد المقاعد المحجوزة متاحة لهذه الفعالية."));
    } catch { setHasReservedSeating(false); setError(tr("Unable to verify reserved seating. Please reopen this event and retry.", "تعذر التحقق من المقاعد. يرجى فتح الفعالية مجددًا والمحاولة.")); }
    finally { setSeatingBusy(false); }
  }
  const gallery = [...new Set([event.coverImageUrl, ...(event.galleryImages || [])].filter((value): value is string => Boolean(value)))];
  const cart = event.ticketTypes.filter((item) => quantities[item.id] > 0).map((item) => ({ ticketTypeId: item.id, name: item.name, quantity: quantities[item.id], price: item.price, currency: item.currency }));
  const amounts = checkoutAmounts(cart);
  const discount = promo ? amounts.subtotal * promo.percentage / 100 : 0;
  const discountedSubtotal = Math.max(0, amounts.subtotal - discount);
  const fee = discountedSubtotal * 0.1;
  const total = discountedSubtotal + fee;
  // Mirrors the website checkout: BENEFIT and Visa / Mastercard (MPGS) for BHD,
  // falling back to the Stripe card option only when MPGS is not configured.
  const isBhd = (event.currency || "BHD").toUpperCase() === "BHD";
  const showBenefit = paymentStatus.benefit && total > 0 && isBhd;
  const showMpgs = paymentStatus.mpgs && total > 0 && isBhd;
  const cardMethod: PaymentMethod | null = showMpgs ? "mpgs" : paymentStatus.stripe ? "card" : null;
  const availableMethods: PaymentMethod[] = [...(showBenefit ? ["benefit" as const] : []), ...(cardMethod ? [cardMethod] : [])];
  const effectivePaymentMethod: PaymentMethod = availableMethods.includes(paymentMethod) ? paymentMethod : (availableMethods[0] ?? "card");
  const onlinePaymentUnavailable = paymentStatus.loaded && total > 0 && availableMethods.length === 0;
  const paymentOptions: Array<{ value: PaymentMethod; label: string; hint: string }> = [
    { value: "benefit", label: tr("BENEFIT debit card", "بطاقة بنفت للخصم المباشر"), hint: tr("Bahrain debit (ATM) cards", "بطاقات الصراف الآلي في البحرين") },
    { value: "mpgs", label: tr("Visa / Mastercard", "فيزا / ماستركارد"), hint: tr("Credit and debit cards", "بطاقات الائتمان والخصم") },
    { value: "card", label: tr("Credit card", "بطاقة ائتمان"), hint: tr("Visa, Mastercard and others", "فيزا وماستركارد وغيرها") },
  ];
  async function applyPromo() {
    if (promoBusy || !promoCode.trim()) return;
    setPromoBusy(true); setError("");
    try {
      const parts = new URL(event.publicUrl, getApiBaseUrl()).pathname.split("/");
      const result = await nativeRequest<{ code: string; percentage: number }>("/api/promotions/validate", undefined, { method: "POST", body: JSON.stringify({ companySlug: parts[2], eventSlug: parts[3], code: promoCode.trim(), ticketCount: cart.reduce((sum, item) => sum + item.quantity, 0) }) });
      if (!Number.isFinite(Number(result.percentage)) || Number(result.percentage) < 0 || Number(result.percentage) > 100) throw new Error(tr("Invalid discount.", "خصم غير صالح."));
      setPromo({ code: result.code, percentage: Number(result.percentage) });
    } catch (cause) { setPromo(null); setError(cause instanceof Error ? cause.message : tr("Invalid promo code.", "رمز خصم غير صالح.")); }
    finally { setPromoBusy(false); }
  }
  const money = (value: number) => formatCurrency(value / 100, ar ? "ar-BH" : "en-BH", event.currency || "BHD");
  async function checkout() {
    if (checkoutInFlight.current || checkoutComplete.current || busy || !cart.length || !accepted) return;
    if (!customer.session) { onSignIn(); return; }
    checkoutInFlight.current = true;
    setBusy(true); setError("");
    try {
      const parts = new URL(event.publicUrl, getApiBaseUrl()).pathname.split("/");
      if (onlinePaymentUnavailable) throw new Error(tr("Online payment is not available right now. Please try again later.", "الدفع الإلكتروني غير متاح حاليًا. يرجى المحاولة لاحقًا."));
      const response = await nativeRequest<{ checkoutUrl?: string; success?: boolean }>("/api/orders", await customer.token(), { method: "POST", body: JSON.stringify({ eventId: event.id, companySlug: parts[2], eventSlug: parts[3], attendeeName: customer.session.name, attendeeEmail: customer.session.email, cartItems: cart, promoCode: promo?.code, paymentMethod: effectivePaymentMethod }) });
      if (response.checkoutUrl) {
        // Visa / Mastercard returns a relative /checkout/card-pay page on the iTicket
        // site, which hands over to the Mastercard hosted payment page.
        const url = new URL(response.checkoutUrl, getApiBaseUrl());
        const siteHost = new URL(getApiBaseUrl()).hostname;
        const trustedPaymentHosts = new Set(["checkout.stripe.com", "test.benefit-gateway.bh", "www.benefit-gateway.bh", "eazypay.gateway.mastercard.com"]);
        const isSiteCardPage = url.hostname === siteHost && url.pathname === "/checkout/card-pay";
        if (url.protocol !== "https:" || !(trustedPaymentHosts.has(url.hostname) || isSiteCardPage)) throw new Error("Invalid payment destination.");
        // Hosted checkout keeps card data out of the app. A browser return is
        // never treated as payment confirmation; wallet uses server-issued tickets.
        // BENEFIT and Visa / Mastercard open inside the app (InAppPaymentSheet).
        if (url.hostname === "checkout.stripe.com") await Linking.openURL(url.href);
        else setPaymentUrl(url.href);
        setPaymentOpened(true);
      } else if (response.success) { checkoutComplete.current = true; setComplete(true); setQuantities({}); }
      else throw new Error(tr("Unable to start checkout.", "تعذر بدء الدفع"));
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Checkout unavailable."); }
    finally { checkoutInFlight.current = false; setBusy(false); }
  }
  function onPaymentFinished(outcome: InAppPaymentOutcome | null) {
    setPaymentUrl(null);
    setPaymentOpened(false);
    if (!outcome) { setError(tr("Payment cancelled. Your tickets were not booked.", "تم إلغاء الدفع. لم يتم حجز تذاكرك.")); return; }
    if (outcome.status === "paid" || outcome.status === "review") {
      checkoutComplete.current = true; setComplete(true); setQuantities({}); setError("");
      // Go straight to the new tickets for this event.
      setReviewing(false);
      onTickets(event.id);
      return;
    }
    setError(outcome.message || tr("Payment was not completed. Please try again.", "لم يكتمل الدفع. يرجى المحاولة مرة أخرى."));
  }
  const about = <>
    {event.coverVideo ? <View style={{ width: "100%", aspectRatio: Math.min(Math.max(event.coverVideo.width / event.coverVideo.height, 4 / 5), 16 / 9), borderRadius: 14, overflow: "hidden", backgroundColor: "#0B1120" }}>
      {event.coverImageUrl ? <Picture uri={event.coverImageUrl} width={windowWidth} style={{ width: "100%", height: "100%" }} resizeMode="cover" /> : null}
      <CoverVideo url={event.coverVideo.url} controls ar={ar} active={!reviewing && !paymentUrl} />
    </View> : event.coverImageUrl ? <Picture uri={event.coverImageUrl} width={windowWidth} style={{ width: "100%", aspectRatio: 2, borderRadius: 14 }} resizeMode="cover" /> : null}
    <View style={s.card}>
    <Text style={[s.title, direction(locale)]}>{eventTitle(event, locale)}</Text>
    <View style={[s.row, { flexDirection: ar ? "row-reverse" : "row" }]}><Feather name="calendar" size={15} color="#0891B2" /><Text style={[s.body, direction(locale), { flex: 1 }]}>{nativeEventDate(event.startsAt, locale, event.timezone, true)}</Text></View>
    <View style={[s.row, { flexDirection: ar ? "row-reverse" : "row" }]}><Feather name="map-pin" size={15} color="#0891B2" /><Text style={[s.body, direction(locale), { flex: 1 }]}>{(ar ? event.venueNameAr : null) || event.venueName || event.locationText || event.companyName}</Text></View>
    <View style={s.row}><NativeButton secondary title={saved ? tr("Saved ♥", "محفوظة ♥") : tr("Save ♡", "حفظ ♡")} onPress={onSave} /><NativeButton secondary title={tr("Share", "مشاركة")} onPress={() => void Share.share({ message: `${eventTitle(event, locale)} ${appPageUrl(getApiBaseUrl(), event.publicUrl, locale)}` }).catch(() => undefined)} /></View>
    <Text style={s.heading}>{tr("About the event", "عن الفعالية")}</Text>
    <Text style={[s.body, direction(locale)]}>{plainText((ar ? event.descriptionAr : null) || event.description || event.shortDescription || "")}</Text>
    </View>
    {highlights.length ? <View style={s.card}><Text style={[s.heading, direction(locale)]}>{tr("Important information", "معلومات مهمة")}</Text>{highlights.map((item, index) => <Text key={index} style={[s.body, direction(locale)]}>• {item}</Text>)}</View> : null}
    {gallery.length ? <Text style={s.heading}>{tr("Event gallery", "صور الفعالية")}</Text> : null}
    <EventGallerySlider images={gallery} ar={ar} horizontalPadding={12} />
    <Text style={s.heading}>{tr("Location", "الموقع")}</Text>
    <View style={s.card}><View style={s.row}><Feather name="map-pin" size={20} color="#0891B2" /><Text style={s.heading}>{(ar ? event.venueNameAr : null) || event.venueName || event.companyName}</Text></View><Text style={s.body}>{(ar ? event.locationTextAr : null) || event.locationText}</Text><NativeButton secondary title={tr("Open in Google Maps", "افتح في خرائط جوجل")} onPress={() => void Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(event.venueName || event.locationText || event.companyName)}`).catch(() => setError(tr("Unable to open maps.", "تعذر فتح الخرائط")))} /></View>
    {event.lineup?.length ? <><Text style={[s.heading, direction(locale)]}>{tr("Lineup", "الفنانون")}</Text>{event.lineup.map((person) => <View key={person.id} style={[s.card, { flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 16 }]}>{person.imageUrl ? <Picture uri={person.imageUrl} width={128} style={{ width: 72, height: 72, borderRadius: 20 }} resizeMode="cover" /> : null}<View style={{ flex: 1 }}><Text style={[s.muted, direction(locale), { color: "#7C3AED", fontWeight: "900" }]}>{(ar ? person.roleAr : null) || person.role}</Text><Text style={[s.heading, direction(locale)]}>{(ar ? person.nameAr : null) || person.name}</Text><Text numberOfLines={3} style={[s.body, direction(locale)]}>{(ar ? person.bioAr : null) || person.bio}</Text></View></View>)}</> : null}
    {event.schedule?.length ? <View style={s.card}><Text style={[s.heading, direction(locale)]}>{tr("Schedule", "البرنامج")}</Text>{event.schedule.map((item) => <View key={item.id} style={{ flexDirection: ar ? "row-reverse" : "row", gap: 12, alignItems: "flex-start", paddingVertical: 6 }}><Text style={[s.muted, { color: "#0891B2", fontWeight: "900", minWidth: 64, textAlign: ar ? "right" : "left" }]}>{item.startsAt ? scheduleTime(item.startsAt) : tr("TBA", "لاحقاً")}</Text><View style={{ flex: 1, gap: 2 }}><Text style={[s.body, direction(locale), { fontWeight: "800" }]}>{(ar ? item.titleAr : null) || item.title}</Text>{((ar ? item.descriptionAr : null) || item.description) ? <Text style={[s.muted, direction(locale)]}>{(ar ? item.descriptionAr : null) || item.description}</Text> : null}</View></View>)}</View> : null}
    {event.sponsors?.length ? <><Text style={[s.heading, direction(locale)]}>{tr("Sponsors & partners", "الرعاة والشركاء")}</Text>{event.sponsors.map((sponsor) => <Pressable key={sponsor.id} disabled={!sponsor.url} accessibilityRole={sponsor.url ? "link" : undefined} onPress={() => { if (sponsor.url) void Linking.openURL(sponsor.url).catch(() => undefined); }} style={[s.card, { flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 14 }]}>{sponsor.imageUrl ? <Image source={{ uri: sponsor.imageUrl }} style={{ width: 52, height: 52, borderRadius: 14 }} resizeMode="cover" /> : <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: "#ECFEFF", alignItems: "center", justifyContent: "center" }}><Text style={{ color: "#7C3AED", fontWeight: "900", fontSize: 20 }}>{sponsor.name.slice(0, 1).toUpperCase()}</Text></View>}<View style={{ flex: 1, gap: 2 }}><Text style={[s.muted, direction(locale), { color: "#0891B2", fontWeight: "900" }]}>{sponsor.kind === "exhibitor" ? tr("Exhibitor", "عارض") : sponsor.kind === "partner" ? tr("Partner", "شريك") : tr("Sponsor", "راعٍ")}</Text><Text style={[s.heading, direction(locale)]}>{sponsor.name}</Text>{sponsor.headline ? <Text numberOfLines={2} style={[s.muted, direction(locale)]}>{sponsor.headline}</Text> : null}</View></Pressable>)}</> : null}
    {faq.length ? <View style={s.card}><Text style={[s.heading, direction(locale)]}>{tr("Frequently asked questions", "الأسئلة الشائعة")}</Text>{faq.map((item, index) => { const open = openFaq === index; return <View key={index} style={{ borderTopWidth: index ? 1 : 0, borderColor: s.header.borderColor, paddingVertical: 8 }}><Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpenFaq(open ? -1 : index)} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8, minHeight: 36 }}><Text style={[s.body, direction(locale), { flex: 1, fontWeight: "800" }]}>{item.question}</Text><Feather name={open ? "chevron-up" : "chevron-down"} size={18} color="#7C3AED" /></Pressable>{open ? <Text style={[s.body, direction(locale)]}>{item.answer}</Text> : null}</View>; })}</View> : null}
    {terms.length ? <View style={s.card}><Text style={[s.heading, direction(locale)]}>{tr("Event terms", "شروط الفعالية")}</Text>{terms.map((item, index) => <Text key={index} style={[s.body, direction(locale)]}>• {item}</Text>)}</View> : null}
  </>;
  const tickets = <>
    <View style={s.card}>
    <Text style={s.heading}>{tr("Tickets", "التذاكر")}</Text>
    {hasReservedSeating ? <View style={[s.card, { gap: 12 }]}>
      <Text style={[s.muted, direction(locale), { color: "#0891B2", fontWeight: "900", letterSpacing: 2, textTransform: "uppercase" }]}>{tr("Reserved seating", "مقاعد محجوزة")}</Text>
      <Text style={[s.heading, direction(locale)]}>{seatKind === "seats" ? tr("Choose your seats", "اختر مقاعدك") : seatKind === "mixed" ? tr("Choose your table or seats", "اختر طاولتك أو مقاعدك") : tr("Choose your table", "اختر طاولتك")}</Text>
      {seatChips.length ? <View style={{ flexDirection: ar ? "row-reverse" : "row", flexWrap: "wrap", gap: 8 }}>{seatChips.map((chip) => <View key={`${chip.label}-${chip.price}`} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 8, borderWidth: 1, borderColor: s.header.borderColor, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7 }}><View style={{ width: 11, height: 11, borderRadius: 3, backgroundColor: chip.color }} /><Text style={[s.body, { fontWeight: "800", fontSize: 13 }]}>{chip.label} · {money(chip.price)}</Text></View>)}</View> : null}
      <NativeButton title={seatKind === "seats" ? tr("Select your seats", "اختر مقاعدك") : seatKind === "mixed" ? tr("Select your table or seats", "اختر طاولتك أو مقاعدك") : tr("Select your table", "اختر طاولتك")} busy={seatingBusy} disabled={busy} onPress={() => void openReservedSeating()} />
    </View> : null}
    {event.ticketTypes.map((item) => <View style={s.card} key={item.id}>
      <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}><Text style={[s.heading, direction(locale), { flex: 1 }]}>{item.name}</Text><Text style={[s.heading, { color: "#0891B2" }]}>{item.price === 0 ? tr("Free", "مجاني") : money(item.price)}</Text></View>
      {item.description ? <Text style={[s.body, direction(locale)]}>{item.description}</Text> : null}
      <View style={s.row}>
        <NativeButton secondary title="−" disabled={busy || !quantities[item.id]} onPress={() => setQuantities((previous) => ({ ...previous, [item.id]: previous[item.id] <= item.minPerOrder ? 0 : previous[item.id] - 1 }))} />
        <Text accessibilityLiveRegion="polite" style={s.heading}>{quantities[item.id] || 0}</Text>
        <NativeButton secondary title="+" disabled={busy || !item.available || Math.max(item.minPerOrder, (quantities[item.id] || 0) + 1) > Math.min(item.maxPerOrder, item.quantityTotal == null ? item.maxPerOrder : item.quantityTotal - (item.quantitySold || 0))} onPress={() => setQuantities((previous) => ({ ...previous, [item.id]: (previous[item.id] || 0) === 0 ? item.minPerOrder : previous[item.id] + 1 }))} />
      </View>
    </View>)}
    <View style={[s.card, { borderRadius: 20, padding: 14 }]}>
      <Text style={[s.muted, { fontWeight: "900", textTransform: "uppercase" }]}>{tr("Total amount", "المبلغ الإجمالي")}</Text>
      <Text style={[s.heading, { fontSize: 22 }]}>{cart.length === 0 ? money(0) : amounts.total === 0 ? tr("Free", "مجاني") : money(amounts.total)}</Text>
      {amounts.subtotal > 0 ? <Text style={s.muted}>{tr("Includes a 10% service fee", "يشمل رسوم خدمة ١٠٪")}: {money(amounts.fee)}</Text> : null}
      <NativeButton title={tr("Proceed to checkout", "المتابعة لتأكيد التذاكر")} disabled={!cart.length || complete} onPress={() => { setError(""); setPromo(null); setPromoCode(""); setAccepted(false); setReviewing(true); }} />
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {complete ? <><Text style={s.body}>{tr("Booking confirmed. Your tickets are ready in your wallet.", "تم تأكيد الحجز. التذاكر متاحة في محفظتك")}</Text><NativeButton title={tr("Open my tickets", "فتح تذاكري")} onPress={onTickets} /></> : null}
    </View>
    </View>
    <PolicyRow title={tr("Terms and conditions", "الشروط والأحكام")} onPress={() => onOpenPage("/terms-of-service")} />
    <PolicyRow title={tr("Refund policy", "سياسة الاسترداد")} onPress={() => onOpenPage("/refund-policy")} />
  </>;
  return <ScrollView style={s.root} contentContainerStyle={[s.content, twoColumns && page(1240)]}>
    {/* Held sideways, a tablet shows the tickets beside the event. */}
    {twoColumns ? <View style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "flex-start", gap: 20 }}>
      <View style={{ flex: 3, minWidth: 0, gap: 12 }}>{about}</View>
      <View style={{ flex: 2, minWidth: 0, gap: 12 }}>{tickets}</View>
    </View> : <>{about}{tickets}</>}
    <Modal visible={reviewing} animationType="slide" onRequestClose={closeReview}>
      <InAppPaymentSheet url={paymentUrl} siteHost={new URL(getApiBaseUrl()).hostname} locale={locale} onFinish={onPaymentFinished} />
      <View style={[s.root, { flex: 1 }]} {...edgeSwipe.panHandlers}>
      <ScrollView style={s.root} contentContainerStyle={[s.content, { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 32, gap: 16 }]} keyboardShouldPersistTaps="handled">
        <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}>
          <NativeButton secondary disabled={busy} title={tr("Back to tickets", "العودة إلى التذاكر")} onPress={() => setReviewing(false)} />
          <View style={[s.row, { gap: 5 }]}><Feather name="lock" size={13} color="#0891B2" /><Text style={s.muted}>{tr("Secure checkout", "دفع آمن")}</Text></View>
        </View>
        <View style={{ gap: 4 }}>
          <Text style={[s.title, direction(locale)]}>{tr("Confirm your tickets", "تأكيد تذاكرك")}</Text>
          <Text style={[s.muted, direction(locale)]}>{tr("Check your event, tickets and payment total.", "راجع الفعالية والتذاكر وإجمالي الدفع.")}</Text>
        </View>
        <View style={[s.card, { flexDirection: ar ? "row-reverse" : "row", gap: 12 }]}>
          {event.coverImageUrl ? <Picture uri={event.coverImageUrl} width={136} style={{ width: 64, height: 76, borderRadius: 8 }} resizeMode="cover" /> : null}
          <View style={{ flex: 1, gap: 5 }}><Text style={[s.heading, direction(locale)]}>{eventTitle(event, locale)}</Text>
            <View style={[s.row, { flexWrap: "nowrap", flexDirection: ar ? "row-reverse" : "row", gap: 6 }]}><Feather name="calendar" size={12} color="#0891B2" /><Text style={[s.muted, direction(locale), { flex: 1 }]}>{nativeEventDate(event.startsAt, locale, event.timezone, true)}</Text></View>
            <View style={[s.row, { flexWrap: "nowrap", flexDirection: ar ? "row-reverse" : "row", gap: 6 }]}><Feather name="map-pin" size={12} color="#0891B2" /><Text style={[s.muted, direction(locale), { flex: 1 }]}>{(ar ? event.venueNameAr : null) || event.venueName || event.locationText}</Text></View>
          </View>
        </View>
        {customer.session ? <View style={s.card}><Text style={[s.muted, direction(locale)]}>{tr("Ticket holder", "صاحب التذاكر")}</Text><Text style={[s.heading, direction(locale)]}>{customer.session.name}</Text><Text selectable style={[s.body, { writingDirection: "ltr", textAlign: ar ? "right" : "left" }]}>{customer.session.email}</Text></View> : null}
        <View style={[s.card, { gap: 12 }]}>
          <Text style={[s.heading, direction(locale)]}>{tr("Order summary", "ملخص الطلب")}</Text>
          {cart.map((item) => <View key={item.ticketTypeId} style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row", alignItems: "flex-start" }]}><View style={{ flex: 1, gap: 2 }}><Text style={[s.body, direction(locale)]}>{item.name} ×{item.quantity}</Text><Text style={[s.muted, direction(locale)]}>{money(item.price)} {tr("per ticket", "للتذكرة")}</Text></View><Text style={s.heading}>{money(item.price * item.quantity)}</Text></View>)}
          <View style={{ height: 1, backgroundColor: s.header.borderColor }} />
          <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}><Text style={[s.body, { flex: 1 }]}>{tr("Subtotal", "المجموع الفرعي")} ({cart.reduce((sum, item) => sum + item.quantity, 0)})</Text><Text style={s.body}>{money(amounts.subtotal)}</Text></View>
          {promo ? <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}><Text style={[s.body, { flex: 1 }]}>{tr("Discount", "الخصم")} ({promo.code})</Text><Text style={s.body}>−{money(discount)}</Text></View> : null}
          <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}><Text style={[s.body, { flex: 1 }]}>{tr("Service fee (10%)", "رسوم الخدمة (١٠٪)")}</Text><Text style={s.body}>{money(fee)}</Text></View>
          <View style={{ height: 1, backgroundColor: s.header.borderColor }} />
          <View style={[s.row, { justifyContent: "space-between", flexDirection: ar ? "row-reverse" : "row" }]}><Text style={s.heading}>{tr("Total", "الإجمالي")}</Text><Text accessibilityLiveRegion="polite" style={[s.heading, { fontSize: 22, lineHeight: 30, color: "#0891B2" }]}>{money(total)}</Text></View>
        </View>
        <View style={[s.card, { flexDirection: ar ? "row-reverse" : "row", alignItems: "flex-end", gap: 8 }]}>
          <View style={{ flex: 1 }}><NativeField label={tr("Promo code", "رمز الخصم")} placeholder={tr("Enter code", "أدخل الرمز")} locale={locale} value={promoCode} editable={!busy && !promoBusy} onChangeText={(value) => { setPromoCode(value); setPromo(null); }} autoCapitalize="characters" /></View>
          <NativeButton secondary title={tr("Apply", "تطبيق")} busy={promoBusy} disabled={busy || !promoCode.trim()} onPress={() => void applyPromo()} />
        </View>
        {availableMethods.length > 1 || showBenefit || showMpgs ? <View style={[s.card, { gap: 10 }]}>
          <Text style={[s.heading, direction(locale)]}>{tr("Payment method", "طريقة الدفع")}</Text>
          {paymentOptions.filter((option) => availableMethods.includes(option.value)).map((option) => {
            const selected = effectivePaymentMethod === option.value;
            return <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={() => setPaymentMethod(option.value)} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: selected ? 2 : 1, borderColor: selected ? "#0891B2" : s.header.borderColor }}>
              <Feather name={selected ? "check-circle" : "circle"} size={20} color={selected ? "#0891B2" : "#94A3B8"} />
              <View style={{ flex: 1, gap: 2 }}><Text style={[s.body, direction(locale), { fontWeight: "700" }]}>{option.label}</Text><Text style={[s.muted, direction(locale)]}>{option.hint}</Text></View>
            </Pressable>;
          })}
        </View> : null}
        {onlinePaymentUnavailable ? <Text accessibilityRole="alert" style={s.error}>{tr("Online payment is not available right now. Please try again later.", "الدفع الإلكتروني غير متاح حاليًا. يرجى المحاولة لاحقًا.")}</Text> : null}
        <View style={{ gap: 12 }}>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: accepted, disabled: busy }} disabled={busy} onPress={() => setAccepted(!accepted)} style={{ flexDirection: ar ? "row-reverse" : "row", alignItems: "center", gap: 12, minHeight: 52, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: accepted ? 2 : 1, borderColor: accepted ? "#0891B2" : s.header.borderColor }}>
            <Feather name={accepted ? "check-square" : "square"} size={22} color={accepted ? "#0891B2" : "#94A3B8"} />
            <Text style={[s.body, direction(locale), { flex: 1 }]}>{tr("I agree to the terms and conditions and the refund policy", "أوافق على الشروط والأحكام وسياسة الاسترداد")}</Text>
          </Pressable>
          {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
          {paymentOpened && !complete ? <View style={[s.card, { gap: 8 }]}><Text style={[s.body, direction(locale)]}>{tr("Finish paying in the secure payment page. Once your payment is confirmed, your tickets appear in My tickets.", "أكمل الدفع في صفحة الدفع الآمنة. بعد تأكيد الدفع ستظهر تذاكرك في تذاكري.")}</Text><NativeButton secondary title={tr("Open my tickets", "فتح تذاكري")} onPress={() => { setReviewing(false); onTickets(); }} /></View> : null}
          {complete ? <><Text style={s.body}>{tr("Booking confirmed", "تم تأكيد الحجز")}</Text><NativeButton title={tr("Open my tickets", "فتح تذاكري")} onPress={() => { setReviewing(false); onTickets(); }} /></> : <NativeButton title={customer.session ? cart.length > 0 && amounts.total === 0 ? tr("Get free tickets", "احصل على التذاكر المجانية") : tr("Continue to secure payment", "المتابعة للدفع الآمن") : tr("Sign in to book", "سجل الدخول للحجز")} disabled={!accepted || !cart.length || promoBusy} busy={busy} onPress={() => { if (!customer.session) { setReviewing(false); onSignIn(); } else void checkout(); }} />}
        </View>
      </ScrollView>
      </View>
    </Modal>
  </ScrollView>;
}

function PolicyRow({ title, onPress }: { title: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" onPress={onPress} style={{ minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderRadius: 20, paddingHorizontal: 20, backgroundColor: "#09171F" }}><View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}><Feather name="shield" color="#67E8F9" size={18} /><Text style={{ color: "white", fontSize: 14, fontWeight: "900" }}>{title}</Text></View><Feather name="chevron-right" color="#67E8F9" size={16} /></Pressable>;
}
