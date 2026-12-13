"use client";

import Link from "next/link";
import { BrandWordmark } from "@/components/brand/brand-wordmark";
import { cn } from "@/lib/utils";

/** Shared card used by the buyer sign-in, forgot-password and reset-password pages. */
export function AuthCard({
  homeHref,
  title,
  subtitle,
  children,
  className,
}: {
  homeHref: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="min-h-screen bg-white px-4 pb-32 pt-24 text-slate-900 sm:pt-28 dark:bg-transparent dark:text-white">
      <div
        className={cn(
          "mx-auto max-w-md rounded-[2rem] border border-slate-200 bg-white p-6 shadow-2xl shadow-slate-200/70 sm:p-8 dark:border-white/10 dark:bg-white/5 dark:shadow-none",
          className
        )}
      >
        <Link href={homeHref} className="mb-6 flex justify-center">
          <BrandWordmark className="gap-3" markClassName="h-11 w-11" textClassName="text-[1.9rem] text-slate-900 dark:text-white" />
        </Link>
        <h1 className="text-center text-2xl font-black sm:text-3xl">{title}</h1>
        {subtitle ? (
          <p className="mt-2 text-center text-sm leading-6 text-slate-600 dark:text-white/65">{subtitle}</p>
        ) : null}
        {children}
      </div>
    </div>
  );
}

export const authInputClass =
  "h-12 rounded-2xl border-slate-200 bg-slate-50 px-4 text-base text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white";

export const authPrimaryButtonClass =
  "h-12 w-full rounded-2xl bg-gradient-to-r from-blue-600 to-violet-600 text-base font-black text-white shadow-lg shadow-blue-600/20 hover:opacity-95 disabled:opacity-70";

export function AuthMessage({ tone = "info", children }: { tone?: "info" | "error" | "success"; children: React.ReactNode }) {
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "rounded-2xl p-3 text-sm leading-6",
        tone === "error" && "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
        tone === "success" && "bg-emerald-50 text-emerald-800 dark:bg-emerald-500/10 dark:text-emerald-300",
        tone === "info" && "bg-slate-100 text-slate-700 dark:bg-white/10 dark:text-white/80"
      )}
    >
      {children}
    </p>
  );
}
