"use client";

import Link from "next/link";
import { useState } from "react";
import { Loader2, Trash2 } from "lucide-react";

type Labels = {
  title: string;
  body: string;
  button: string;
  confirm: string;
  signIn: string;
  signInBody: string;
  done: string;
  failed: string;
};

export function DeleteAccountButton({ labels, locale }: { labels: Labels; locale: "en" | "ar" }) {
  const [state, setState] = useState<"idle" | "working" | "done" | "signin" | "error">("idle");
  const [message, setMessage] = useState("");

  async function onDelete() {
    if (!window.confirm(labels.confirm)) return;
    setState("working");
    try {
      const response = await fetch("/api/account/delete", { method: "POST" });
      const data = (await response.json().catch(() => ({}))) as { error?: string };
      if (response.status === 401) return setState("signin");
      if (!response.ok) {
        setMessage(data.error ?? labels.failed);
        return setState("error");
      }
      setState("done");
    } catch {
      setMessage(labels.failed);
      setState("error");
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-red-100 bg-red-50/60 p-5">
      <h3 className="text-base font-bold text-slate-900">{labels.title}</h3>
      <p className="text-sm leading-7 text-slate-600">{labels.body}</p>
      {state === "done" ? (
        <p className="text-sm font-semibold text-green-700">{labels.done}</p>
      ) : (
        <button
          type="button"
          onClick={onDelete}
          disabled={state === "working"}
          className="inline-flex items-center gap-2 rounded-full bg-red-600 px-6 py-3 text-sm font-bold text-white shadow hover:bg-red-700 disabled:opacity-60"
        >
          {state === "working" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
          {labels.button}
        </button>
      )}
      {state === "signin" && (
        <p className="text-sm text-slate-700">
          {labels.signInBody}{" "}
          <Link href={`/account/login?redirectTo=${encodeURIComponent("/delete-account")}&locale=${locale}`} className="font-semibold text-purple-600 underline">
            {labels.signIn}
          </Link>
        </p>
      )}
      {state === "error" && <p className="text-sm font-semibold text-red-700">{message}</p>}
    </div>
  );
}
