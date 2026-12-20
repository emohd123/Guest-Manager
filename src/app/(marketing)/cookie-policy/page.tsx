"use client";

import Link from "next/link";
import { usePublicCopy } from "@/lib/use-public-copy";
import { CONTACT_EMAIL } from "@/components/contact/contact-info-card";

const sections = [
  {
    en: ["What cookies are", "Cookies are small files a website saves in your browser. Similar technologies, like local storage in your browser or the iTicket app, work the same way."],
    ar: ["ما هي ملفات تعريف الارتباط", "ملفات تعريف الارتباط ملفات صغيرة يحفظها الموقع في متصفحك. وتعمل التقنيات المشابهة، مثل التخزين المحلي في المتصفح أو تطبيق iTicket، بالطريقة نفسها."],
  },
  {
    en: ["How iTicket uses them", "We use them to keep you signed in, remember your language, light or dark mode and favourite events, hold seats while you check out, and measure how the site performs so we can keep it reliable."],
    ar: ["كيف تستخدمها iTicket", "نستخدمها لإبقائك مسجلاً الدخول، وتذكّر لغتك ووضع الإضاءة والفعاليات المفضلة، وحجز المقاعد أثناء الدفع، وقياس أداء الموقع للحفاظ على موثوقيته."],
  },
  {
    en: ["Payments", "When you pay, you go to the bank's secure payment page (BENEFIT or card payment). That page may set its own cookies to process and protect your payment."],
    ar: ["الدفع", "عند الدفع تنتقل إلى صفحة الدفع الآمنة الخاصة بالبنك (بنفت أو الدفع بالبطاقة)، وقد تحفظ تلك الصفحة ملفاتها الخاصة لمعالجة دفعتك وحمايتها."],
  },
  {
    en: ["Your choices", "You can delete or block cookies in your browser settings. If you do, you will be signed out and some parts of iTicket, like checkout, may not work."],
    ar: ["خياراتك", "يمكنك حذف ملفات تعريف الارتباط أو حظرها من إعدادات متصفحك. عندها سيتم تسجيل خروجك وقد لا تعمل بعض أجزاء iTicket مثل الدفع."],
  },
];

export default function CookiePolicyPage() {
  const tr = usePublicCopy();
  const ar = tr.locale === "ar";
  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:px-6 sm:pt-28 lg:px-8 dark:bg-transparent dark:text-white">
      <div className="mx-auto max-w-3xl">
        <div className="border-b border-slate-200 pb-8 dark:border-white/10">
          <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600 dark:text-blue-400">{ar ? "المعلومات القانونية" : "Legal"}</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">{ar ? "سياسة ملفات تعريف الارتباط" : "Cookie Policy"}</h1>
        </div>
        <div className="mt-8 space-y-4">
          {sections.map((section) => (
            <div key={section.en[0]} className="rounded-3xl border border-slate-200 bg-slate-50 p-6 dark:border-white/10 dark:bg-white/5">
              <h2 className="text-lg font-black">{ar ? section.ar[0] : section.en[0]}</h2>
              <p className="mt-2 leading-7 text-slate-600 dark:text-white/70">{ar ? section.ar[1] : section.en[1]}</p>
            </div>
          ))}
        </div>
        <p className="mt-8 text-sm leading-6 text-slate-600 dark:text-white/65">
          {ar ? "لمزيد من المعلومات اقرأ " : "For more, read our "}
          <Link href={tr.href("/privacy-policy")} className="font-bold text-cyan-700 hover:underline dark:text-cyan-300">{ar ? "سياسة الخصوصية" : "Privacy Policy"}</Link>
          {ar ? " أو راسلنا على " : " or email us at "}
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-bold text-cyan-700 hover:underline dark:text-cyan-300">{CONTACT_EMAIL}</a>.
        </p>
      </div>
    </div>
  );
}
