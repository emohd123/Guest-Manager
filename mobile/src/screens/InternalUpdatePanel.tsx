import React, { useState } from "react";
import { UpdatePanel } from "../ui/UpdatePanel";
import type { AppLocale } from "../features/nativeMarketplace";

const copy = {
  en: { title: "iTicket has a new update", body: "The app closes and opens again by itself. It takes a few seconds.", button: "Update now" },
  ar: { title: "تحديث جديد لتطبيق iTicket", body: "يُغلق التطبيق ويُفتح من جديد تلقائيًا خلال ثوانٍ.", button: "حدّث الآن" },
} as const;

/** For updates that don't need the store: they are already on the phone and only wait for the app to open again. */
export function InternalUpdatePanel({ locale, onRestart }: { locale: AppLocale; onRestart: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return <UpdatePanel locale={locale} {...copy[locale]} busy={busy} onPress={() => { setBusy(true); void onRestart(); }} />;
}
