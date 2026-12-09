"use client";

import { usePublicCopy } from "@/lib/use-public-copy";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { GuestListForm } from "@/components/guest-lists/guest-list-form";

export default function NewGuestListPage() {
  const tr = usePublicCopy();
  const router = useRouter();
  return (
    <main className="min-h-screen bg-slate-50 px-4 pb-28 pt-20 text-slate-900 dark:bg-[#080b12] dark:text-white sm:px-6 sm:pt-24">
      <div className="mx-auto max-w-2xl">
        <Link href={tr.href("/private-event/guest-lists")} className="inline-flex items-center gap-2 text-sm font-bold text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"><ArrowLeft className="h-4 w-4 rtl:rotate-180" />{tr("My guest lists")}</Link>
        <h1 className="mt-4 text-3xl font-black tracking-tight">{tr("Create guest list")}</h1>
        <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{tr("Guests sign in, then add their name and phone number. The list closes by itself at the closing time or when it's full.")}</p>
        <div className="mt-6 rounded-3xl border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-[#11131a]">
          <GuestListForm tr={tr} submitLabel={tr("Create guest list")} onSaved={(list) => router.push(tr.href(`/private-event/guest-lists/${list.id}?created=1`))} />
        </div>
      </div>
    </main>
  );
}
