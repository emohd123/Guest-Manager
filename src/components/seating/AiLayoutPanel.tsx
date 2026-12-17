"use client";

import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import type { CustomBuilderInput } from "@/lib/seating-builder";

/** Shrinks a photo in the browser so it uploads fast (long side ~1568px, JPEG). */
async function shrinkImage(file: File): Promise<{ data: string; mediaType: "image/jpeg" }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("That file is not a picture we can read. Try a JPG or PNG."));
      el.src = url;
    });
    const ratio = Math.min(1, 1568 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * ratio));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Your browser could not read the picture.");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.85);
    return { data: dataUrl.slice(dataUrl.indexOf(",") + 1), mediaType: "image/jpeg" };
  } finally {
    URL.revokeObjectURL(url);
  }
}

const STEPS = ["Reading your plan", "Counting tables and seats", "Placing everything on the map", "Almost done"];

export function AiLayoutPanel({
  eventId,
  onLayout,
}: {
  eventId: string;
  onLayout: (layout: CustomBuilderInput, photo: File | null) => boolean | Promise<boolean>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [summary, setSummary] = useState<string | null>(null);
  const [step, setStep] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const mutation = trpc.seating.aiLayout.useMutation();

  useEffect(() => {
    if (!file) return setPreview(null);
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  useEffect(() => {
    if (!mutation.isPending) return setStep(0);
    const timer = window.setInterval(() => setStep((s) => Math.min(STEPS.length - 1, s + 1)), 12000);
    return () => window.clearInterval(timer);
  }, [mutation.isPending]);

  const build = async () => {
    if (!file && notes.trim().length < 10) {
      toast.error("Add a picture of the plan, or describe the room in a few words.");
      return;
    }
    setSummary(null);
    try {
      const image = file ? await shrinkImage(file) : null;
      const result = await mutation.mutateAsync({ eventId, image, notes });
      if (result.error) {
        toast.error(`The AI layout needs a fix before saving: ${result.error}`);
      }
      const applied = await onLayout(result.layout, file);
      if (applied) {
        setSummary(result.summary);
        toast.success("Your layout is ready. Check it and drag anything that needs moving.");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The AI could not build a layout.");
    }
  };

  return (
    <div className="rounded-2xl border-2 border-dashed border-violet-300 bg-gradient-to-br from-violet-50 via-white to-cyan-50 p-4 dark:border-violet-500/40 dark:from-violet-950/40 dark:via-slate-900 dark:to-cyan-950/30">
      <div className="flex items-start gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-violet-600 to-cyan-500 text-white shadow">
          <Sparkles className="h-5 w-5" />
        </span>
        <div>
          <p className="font-black">Build it with AI from a picture</p>
          <p className="text-sm text-slate-600 dark:text-white/60">
            Upload a photo of the venue&apos;s floor plan, or a quick sketch on paper. Add notes if you like (for example
            &ldquo;tables 1 to 6 are VIP, 10 seats each&rdquo;). AI draws the tables, rows, stage and bar, then you adjust anything.
          </p>
        </div>
      </div>

      <div className="mt-4 grid gap-3 md:grid-cols-[220px_1fr]">
        <div>
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const picked = e.target.files?.[0] ?? null;
              e.target.value = "";
              if (picked && picked.size > 20 * 1024 * 1024) return toast.error("Please use a picture under 20 MB.");
              setFile(picked);
            }}
          />
          {preview ? (
            <div className="relative h-40 overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-white/10">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Your floor plan" className="h-full w-full object-contain" />
              <button
                type="button"
                onClick={() => setFile(null)}
                className="absolute right-2 top-2 grid h-7 w-7 place-items-center rounded-full bg-slate-900/80 text-white"
                aria-label="Remove picture"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="flex h-40 w-full flex-col items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-black text-slate-600 hover:border-violet-400 hover:text-violet-700 dark:border-white/15 dark:bg-slate-900 dark:text-white/70"
            >
              <ImagePlus className="h-7 w-7" />
              Upload plan or sketch
              <span className="text-xs font-semibold text-slate-400">Photo, screenshot or drawing</span>
            </button>
          )}
        </div>
        <div className="flex flex-col gap-3">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={4000}
            rows={4}
            placeholder="Notes for the AI (optional with a picture). E.g. 20 round tables of 10, VIP near the stage at 300 BHD per table, bar on the right, entrance at the back."
            className="w-full flex-1 rounded-xl border border-slate-300 bg-white p-3 text-sm font-semibold text-slate-900 outline-none focus:border-violet-500 focus:ring-2 focus:ring-violet-200 dark:border-white/15 dark:bg-slate-900 dark:text-white"
          />
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={build}
              disabled={mutation.isPending}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-5 py-3 text-sm font-black text-white shadow hover:opacity-95 disabled:opacity-70"
            >
              {mutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {mutation.isPending ? `${STEPS[step]}…` : "Build my layout with AI"}
            </button>
            {mutation.isPending ? (
              <span className="text-xs font-semibold text-slate-500 dark:text-white/50">This usually takes under a minute.</span>
            ) : null}
          </div>
        </div>
      </div>

      {summary ? (
        <p className="mt-3 rounded-xl bg-white/80 p-3 text-sm text-slate-700 dark:bg-slate-900/80 dark:text-white/80">
          <span className="font-black">What the AI built: </span>
          {summary}
        </p>
      ) : null}
    </div>
  );
}
