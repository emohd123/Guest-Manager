"use client";

import { useSyncExternalStore } from "react";
import { SUPPORT_EMAIL } from "@/lib/support-email";

const COPY = {
  en: { title: "Something went wrong", text: "Sorry about that. Our team has been told. Please try again.", paid: "If you were paying, check My tickets before paying again.", retry: "Try again", tickets: "My tickets", help: "Need help?" },
  ar: { title: "حدث خطأ ما", text: "نعتذر عن ذلك. تم إبلاغ فريقنا. يرجى المحاولة مرة أخرى.", paid: "إذا كنت تدفع، فتحقق من تذاكري قبل الدفع مرة أخرى.", retry: "حاول مرة أخرى", tickets: "تذاكري", help: "تحتاج مساعدة؟" },
};
const isArabic = () => document.documentElement.lang === "ar" || new URLSearchParams(window.location.search).get("locale") === "ar";

/** Written with plain styles, because the page's own styles may be what failed. */
export function ProblemPage({ onRetry }: { onRetry: () => void }) {
  const arabic = useSyncExternalStore(() => () => undefined, isArabic, () => false);
  const copy = COPY[arabic ? "ar" : "en"];
  const button = { display: "inline-block", padding: "12px 24px", borderRadius: 999, fontSize: 15, fontWeight: 700, cursor: "pointer", textDecoration: "none" } as const;
  return (
    <main dir={arabic ? "rtl" : "ltr"} style={{ minHeight: "70vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, fontFamily: "system-ui, sans-serif", textAlign: "center", color: "#0f172a", background: "#f6f7fb" }}>
      <div style={{ maxWidth: 420 }}>
        <h1 style={{ margin: "0 0 12px", fontSize: 26, fontWeight: 800 }}>{copy.title}</h1>
        <p style={{ margin: "0 0 8px", lineHeight: 1.6 }}>{copy.text}</p>
        <p style={{ margin: "0 0 24px", lineHeight: 1.6, color: "#475569" }}>{copy.paid}</p>
        <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={onRetry} style={{ ...button, border: 0, background: "#0369a1", color: "#fff" }}>{copy.retry}</button>
          {/* A full page load on purpose: after a fault, moving inside the broken page may not work. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/account/tickets" style={{ ...button, border: "1px solid #94a3b8", color: "#0f172a" }}>{copy.tickets}</a>
        </div>
        <p style={{ margin: "24px 0 0", fontSize: 14, color: "#475569" }}>{copy.help} <a href={`mailto:${SUPPORT_EMAIL}`} style={{ color: "#0369a1" }}>{SUPPORT_EMAIL}</a></p>
      </div>
    </main>
  );
}
