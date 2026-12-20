"use client";

import Link from "next/link";
import { CalendarDays, CreditCard, LayoutGrid, QrCode, Send, Smartphone, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePublicCopy } from "@/lib/use-public-copy";

const forGuests = [
  { icon: CalendarDays, en: ["Find events", "Concerts, comedy, theatre, parties and more across Bahrain."], ar: ["اكتشف الفعاليات", "حفلات وكوميديا ومسرح وسهرات والمزيد في أنحاء البحرين."] },
  { icon: CreditCard, en: ["Pay your way", "BENEFIT debit cards, Visa and Mastercard."], ar: ["ادفع بطريقتك", "بطاقات بنفت وفيزا وماستركارد."] },
  { icon: Smartphone, en: ["Tickets on your phone", "Your QR tickets live in My Tickets on the website and the iTicket app."], ar: ["تذاكرك على هاتفك", "تذاكر QR في صفحة تذاكري على الموقع وتطبيق iTicket."] },
  { icon: Send, en: ["Send a ticket to a friend", "Can't go? Transfer your ticket safely to someone else."], ar: ["أرسل تذكرة لصديق", "لا تستطيع الحضور؟ انقل تذكرتك بأمان لشخص آخر."] },
];

const forOrganizers = [
  { icon: LayoutGrid, en: ["Seat and table maps", "Draw your venue and let buyers pick their seat in 3D."], ar: ["خرائط المقاعد والطاولات", "ارسم قاعتك ودع المشترين يختارون مقاعدهم بتقنية ثلاثية الأبعاد."] },
  { icon: Users, en: ["Guest lists", "Private guest lists for parties and invitation-only events."], ar: ["قوائم الضيوف", "قوائم ضيوف خاصة للسهرات والفعاليات بالدعوة فقط."] },
  { icon: QrCode, en: ["Door scanning", "Scan tickets at the door with the iTicket app."], ar: ["مسح التذاكر عند الباب", "امسح التذاكر عند الدخول بتطبيق iTicket."] },
];

export default function AboutPage() {
  const tr = usePublicCopy();
  const ar = tr.locale === "ar";
  const card = "rounded-3xl border border-slate-200 bg-slate-50 p-5 dark:border-white/10 dark:bg-white/5";
  const iconBox = "flex h-11 w-11 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300";
  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:px-6 sm:pt-28 lg:px-8 dark:bg-transparent dark:text-white">
      <div className="mx-auto max-w-5xl">
        <div className="border-b border-slate-200 pb-8 dark:border-white/10">
          <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600 dark:text-blue-400">{ar ? "من نحن" : "About iTicket"}</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">{ar ? "تذاكر فعاليات البحرين في مكان واحد" : "Bahrain's events, in one place"}</h1>
          <p className="mt-3 max-w-2xl text-slate-600 dark:text-white/65">
            {ar
              ? "iTicket منصة بحرينية لاكتشاف الفعاليات وشراء التذاكر وإدارة الدخول، يقدمها فريق ون ستون للإعلان. نساعد الجمهور على إيجاد ما يحبونه، ونساعد المنظمين على بيع التذاكر واستقبال ضيوفهم بسهولة."
              : "iTicket is a Bahrain platform for finding events, buying tickets and managing entry, brought to you by the OneStone Ads team. We help people find what they love, and help organizers sell tickets and welcome their guests with ease."}
          </p>
        </div>

        <h2 className="mt-10 text-2xl font-black">{ar ? "للجمهور" : "For guests"}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {forGuests.map((item) => (
            <div key={item.en[0]} className={card}>
              <span className={iconBox}><item.icon className="h-5 w-5" /></span>
              <h3 className="mt-3 font-black">{ar ? item.ar[0] : item.en[0]}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-white/65">{ar ? item.ar[1] : item.en[1]}</p>
            </div>
          ))}
        </div>

        <h2 className="mt-10 text-2xl font-black">{ar ? "للمنظمين" : "For organizers"}</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          {forOrganizers.map((item) => (
            <div key={item.en[0]} className={card}>
              <span className={iconBox}><item.icon className="h-5 w-5" /></span>
              <h3 className="mt-3 font-black">{ar ? item.ar[0] : item.en[0]}</h3>
              <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-white/65">{ar ? item.ar[1] : item.en[1]}</p>
            </div>
          ))}
        </div>

        <div className="mt-10 flex flex-wrap gap-3">
          <Button asChild className="h-12 rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 px-6 text-base font-black text-white hover:opacity-95">
            <Link href={tr.href("/")}>{ar ? "تصفح الفعاليات" : "Browse events"}</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-2xl border-slate-200 bg-white px-6 text-base font-bold text-slate-900 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10">
            <Link href={tr.href("/services")}>{ar ? "خدماتنا للمنظمين" : "Services for organizers"}</Link>
          </Button>
          <Button asChild variant="outline" className="h-12 rounded-2xl border-slate-200 bg-white px-6 text-base font-bold text-slate-900 hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white dark:hover:bg-white/10">
            <Link href={tr.href("/contact")}>{ar ? "تواصل معنا" : "Contact us"}</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
