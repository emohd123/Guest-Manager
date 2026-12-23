"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { BEST_PICTURE_SIZE, checkAppPicture } from "@/lib/app-picture";
import { cn } from "@/lib/utils";

/** The best picture size, a warning when the picture is too small, and how it looks on the app's home page. */
export function AppPictureCheck({ url, className }: { url?: string; className?: string }) {
  const [loaded, setLoaded] = useState<{ url: string; width: number; height: number } | null>(null);
  useEffect(() => {
    if (!url) return;
    const picture = new Image();
    picture.onload = () => setLoaded({ url, width: picture.naturalWidth, height: picture.naturalHeight });
    picture.src = url;
    return () => { picture.onload = null; };
  }, [url]);
  const size = url && loaded?.url === url ? loaded : null;
  const check = size ? checkAppPicture(size.width, size.height) : null;

  return (
    <div className={cn("space-y-3", className)}>
      <p className="text-xs text-muted-foreground">{BEST_PICTURE_SIZE}</p>
      {url ? (
        <div className="flex items-start gap-4">
          <div aria-hidden className="relative h-40 w-[100px] shrink-0 overflow-hidden rounded-2xl border-2 border-zinc-800 bg-zinc-950">
            {check && !check.fillsScreen ? <img src={url} alt="" className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-md" /> : null}
            <img
              src={url}
              alt=""
              className={check?.fillsScreen ? "absolute inset-0 h-full w-full object-cover" : "absolute inset-x-0 top-[14%] h-[44%] w-full object-contain"}
            />
            <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-t from-black/90 to-transparent" />
            <div className="absolute inset-x-2 bottom-3 space-y-1.5">
              <div className="h-2 w-3/4 rounded-full bg-white" />
              <div className="h-1.5 w-1/2 rounded-full bg-white/50" />
              <div className="h-3.5 rounded-full bg-white" />
            </div>
          </div>
          <div role="status" className="min-w-0 flex-1 space-y-1 text-sm">
            <p className="font-bold">In the app</p>
            {check ? (
              <p className={cn("flex items-start gap-2", check.good ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
                {check.good ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
                <span>{check.message}</span>
              </p>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
