"use client";

import { useSearchParams } from "next/navigation";
import { usePublicCopy } from "@/lib/use-public-copy";
import { findService } from "@/lib/services-content";
import { ContactForm } from "@/components/contact/contact-form";
import { ContactInfoCard } from "@/components/contact/contact-info-card";

export default function ContactPage() {
  const tr = usePublicCopy();
  // Older links send ?service=corporate etc. Pass it on so the email says what they asked about.
  const serviceParam = (useSearchParams().get("service") ?? "").slice(0, 60);
  const service = serviceParam
    ? findService(serviceParam)?.name ?? serviceParam.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : undefined;
  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:px-6 sm:pt-28 lg:px-8 dark:bg-transparent dark:text-white">
      <div className="mx-auto max-w-5xl">
        <div className="border-b border-slate-200 pb-8 dark:border-white/10">
          <p className="text-xs font-black uppercase tracking-[0.28em] text-blue-600 dark:text-blue-400">{tr("Get in Touch")}</p>
          <h1 className="mt-3 text-4xl font-black tracking-tight sm:text-5xl">{tr("Contact us")}</h1>
          <p className="mt-3 max-w-2xl text-slate-600 dark:text-white/65">
            {tr("Have questions about iTicket? Our team is here to help you find the right solution for your events.")}
          </p>
        </div>
        <div className="mt-8 grid gap-6 md:grid-cols-5">
          <div className="md:col-span-3">
            <ContactForm service={service} />
          </div>
          <div className="md:col-span-2">
            <ContactInfoCard />
          </div>
        </div>
      </div>
    </div>
  );
}
