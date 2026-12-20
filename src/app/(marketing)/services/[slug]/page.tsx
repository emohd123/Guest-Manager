"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { usePublicCopy } from "@/lib/use-public-copy";
import { findService, services } from "@/lib/services-content";
import { ContactForm } from "@/components/contact/contact-form";
import { ContactInfoCard } from "@/components/contact/contact-info-card";

export default function ServicePage() {
  const tr = usePublicCopy();
  const ar = tr.locale === "ar";
  const { slug } = useParams<{ slug: string }>();
  const service = findService(slug);
  if (!service) notFound();
  const others = services.filter((item) => item.slug !== service.slug);

  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:px-6 sm:pt-28 lg:px-8 dark:bg-transparent dark:text-white">
      <div className="mx-auto max-w-5xl">
        <Link href={tr.href("/services")} className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-500 hover:text-cyan-700 dark:text-white/55 dark:hover:text-cyan-300">
          <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" />
          {ar ? "كل الخدمات" : "All services"}
        </Link>
        <div className="mt-4 flex flex-col gap-5 border-b border-slate-200 pb-8 sm:flex-row sm:items-start dark:border-white/10">
          <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300">
            <service.icon className="h-7 w-7" />
          </span>
          <div>
            <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600 dark:text-blue-400">{ar ? "خدماتنا" : "Our services"}</p>
            <h1 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">{ar ? service.title.ar : service.title.en}</h1>
            <p className="mt-3 max-w-2xl text-slate-600 dark:text-white/65">{ar ? service.intro.ar : service.intro.en}</p>
          </div>
        </div>

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {service.points.map((point) => (
            <div key={point.title.en} className="flex gap-3 rounded-3xl border border-slate-200 bg-slate-50 p-5 dark:border-white/10 dark:bg-white/5">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-cyan-600 dark:text-cyan-300" />
              <div>
                <h2 className="font-black">{ar ? point.title.ar : point.title.en}</h2>
                <p className="mt-1 text-sm leading-6 text-slate-600 dark:text-white/65">{ar ? point.body.ar : point.body.en}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-10 grid gap-6 md:grid-cols-5">
          <div className="md:col-span-3">
            <ContactForm
              service={service.name}
              title={ar ? "اطلب عرض سعر" : "Request a quote"}
              subtitle={ar ? "أخبرنا عن فعاليتك وسنرد عليك خلال 24 ساعة." : "Tell us about your event and we'll get back to you within 24 hours."}
            />
          </div>
          <div className="md:col-span-2">
            <ContactInfoCard />
          </div>
        </div>

        <div className="mt-10">
          <h2 className="text-lg font-black">{ar ? "خدمات أخرى" : "Other services"}</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {others.map((item) => (
              <Link
                key={item.slug}
                href={tr.href(`/services/${item.slug}`)}
                className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:border-cyan-300 hover:text-cyan-700 dark:border-white/10 dark:bg-white/5 dark:text-white/80 dark:hover:text-cyan-300"
              >
                <item.icon className="h-4 w-4" />
                {ar ? item.title.ar : item.title.en}
              </Link>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
