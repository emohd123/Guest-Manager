"use client";

import Link from "next/link";
import { Clock, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { usePublicCopy } from "@/lib/use-public-copy";

export const CONTACT_EMAIL = "support@iticket.info";
const CONTACT_PHONE = "+973 3338 2466";
const CONTACT_PHONE_LINK = "+97333382466";

/** Email, phone, WhatsApp, office and response time card. */
export function ContactInfoCard() {
  const tr = usePublicCopy();
  const contactItems = [
    {
      icon: Mail,
      label: tr("Email"),
      value: CONTACT_EMAIL,
      href: `mailto:${CONTACT_EMAIL}`,
    },
    {
      icon: Phone,
      label: tr("Phone"),
      value: CONTACT_PHONE,
      href: `tel:${CONTACT_PHONE_LINK}`,
      ltr: true,
    },
    {
      icon: MessageCircle,
      label: tr("WhatsApp"),
      value: CONTACT_PHONE,
      href: `https://wa.me/${CONTACT_PHONE_LINK.replace("+", "")}`,
      ltr: true,
    },
    { icon: MapPin, label: tr("Office"), value: tr("Bahrain, Seef Area") },
    { icon: Clock, label: tr("Response Time"), value: tr("Within 24 hours") },
  ];
  return (
    <div className="rounded-[2rem] border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-white/5">
      <h2 className="text-lg font-black">{tr("Other ways to reach us")}</h2>
      <div className="mt-5 space-y-4">
        {contactItems.map((item) => {
          const body = (
            <>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-cyan-50 text-cyan-700 dark:bg-cyan-400/10 dark:text-cyan-300">
                <item.icon className="h-5 w-5" />
              </span>
              <span className="min-w-0">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-white/50">
                  {item.label}
                </span>
                <span
                  dir={item.ltr ? "ltr" : undefined}
                  className="block truncate font-bold text-slate-900 dark:text-white"
                >
                  {item.value}
                </span>
              </span>
            </>
          );
          return item.href ? (
            <Link
              key={item.label}
              href={item.href}
              target={item.href.startsWith("http") ? "_blank" : undefined}
              rel={
                item.href.startsWith("http") ? "noopener noreferrer" : undefined
              }
              className="-m-2 flex items-center gap-4 rounded-2xl p-2 transition hover:bg-slate-50 dark:hover:bg-white/5"
            >
              {body}
            </Link>
          ) : (
            <div key={item.label} className="flex items-center gap-4">
              {body}
            </div>
          );
        })}
      </div>
    </div>
  );
}
