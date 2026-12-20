"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { usePublicCopy } from "@/lib/use-public-copy";
import { services } from "@/lib/services-content";

export default function ServicesPage() {
  const tr = usePublicCopy();
  const ar = tr.locale === "ar";
  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:px-6 sm:pt-28 lg:px-8 dark:bg-transparent dark:text-white">
      <div className="mx-auto max-w-5xl">
        <div className="border-b border-slate-200 pb-8 dark:border-white/10">
          <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600 dark:text-blue-400">{ar ? "خدماتنا" : "Our services"}</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">{ar ? "كل ما تحتاجه لفعاليتك" : "Everything your event needs"}</h1>
          <p className="mt-3 max-w-2xl text-slate-600 dark:text-white/65">
            {ar
              ? "يقدّم فريق iTicket وون ستون للإعلان التذاكر وتسجيل الدخول وطواقم العمل للفعاليات في البحرين."
              : "The iTicket and OneStone Ads team provides ticketing, check-in and event staff for events in Bahrain."}
          </p>
        </div>
        <div className="mt-8 grid gap-5 sm:grid-cols-2">
          {services.map((service) => (
            <Link
              key={service.slug}
              href={tr.href(`/services/${service.slug}`)}
              className="group rounded-[2rem] border border-slate-200 bg-white p-6 transition hover:border-cyan-300 hover:shadow-xl hover:shadow-slate-200/70 dark:border-white/10 dark:bg-white/5 dark:hover:border-cyan-400/40 dark:hover:shadow-none"
            >
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300">
                <service.icon className="h-6 w-6" />
              </span>
              <h2 className="mt-4 text-xl font-black">{ar ? service.title.ar : service.title.en}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-white/65">{ar ? service.short.ar : service.short.en}</p>
              <span className="mt-4 inline-flex items-center gap-1 text-sm font-black text-cyan-700 dark:text-cyan-300">
                {ar ? "اعرف المزيد" : "Learn more"}
                <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5 rtl:-scale-x-100" />
              </span>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
