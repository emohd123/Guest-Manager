"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Film, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { createClient } from "@/lib/supabase/client";
import { WIDE_VIDEO, type CoverVideo } from "@/lib/cover-video";

const MAX_MB = 50;
const LONG_SECONDS = 60;
const EXTENSIONS: Record<string, string> = { "video/mp4": "mp4", "video/webm": "webm", "video/quicktime": "mov" };

const BOXES = {
  upright: { title: "Phone and app video", size: "1080 × 1920", shape: "upright (9:16)", width: 1080, height: 1920, text: "Fills the screen on phones.", input: "Phone cover video file" },
  wide: { title: "Computer video", size: "1920 × 1080", shape: "wide (16:9)", width: 1920, height: 1080, text: "Covers the whole area on the website. Without it, computers show a wide cover picture instead.", input: "Computer cover video file" },
};

type Opened = { width: number; height: number; seconds: number; still: Blob | null };

/** Opens the video in this browser: its size, its length, and one picture from it. */
async function openVideo(file: File): Promise<Opened> {
  const video = document.createElement("video");
  const address = URL.createObjectURL(file);
  const wait = (event: string) => new Promise<void>((resolve, reject) => {
    const timer = window.setTimeout(() => reject(new Error("timeout")), 20_000);
    video.addEventListener(event, () => { window.clearTimeout(timer); resolve(); }, { once: true });
    video.addEventListener("error", () => { window.clearTimeout(timer); reject(new Error("unreadable")); }, { once: true });
  });
  try {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    const loaded = wait("loadeddata");
    video.src = address;
    await loaded;
    const { videoWidth: width, videoHeight: height } = video;
    if (!width || !height) throw new Error("unreadable");
    const seconds = Number.isFinite(video.duration) ? video.duration : 0;
    // The first frame is often black, so take one from a little later.
    const sought = wait("seeked");
    video.currentTime = Math.min(1, seconds / 2);
    await sought;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(video, 0, 0, width, height);
    const still = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    return { width, height, seconds, still };
  } catch {
    throw new Error("This video can't be opened here. Save it as MP4 (H.264) and try again.");
  } finally {
    video.removeAttribute("src");
    URL.revokeObjectURL(address);
  }
}

/** iPhones often record in HEVC, which many Android phones and computers can't play. */
async function isHevc(file: File) {
  // The description of the format sits at the start or at the end of the file.
  const edge = 2_000_000;
  const parts = file.size > edge * 2 ? [file.slice(0, edge), file.slice(-edge)] : [file];
  for (const part of parts) if (/hvc1|hev1/.test(new TextDecoder("latin1").decode(await part.arrayBuffer()))) return true;
  return false;
}

/** Optional video for the event cover, for phones or for computers. When the event has no cover picture yet, one is taken from the video. */
export function CoverVideoUpload({ shape, value, picture, onChange, onPicture }: { shape: keyof typeof BOXES; value: CoverVideo | null; picture: string; onChange: (video: CoverVideo | null) => void; onPicture: (url: string) => void }) {
  const box = BOXES[shape];
  // The right shape, and at least two thirds of the best size, still looks sharp.
  const right = value ? Math.abs(value.width / value.height / (box.width / box.height) - 1) < 0.05 && value.width >= box.width * 0.66 : false;
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<string[]>([]);

  const upload = async (file: File) => {
    const extension = EXTENSIONS[file.type];
    if (!extension) { toast.error("Please choose an MP4, MOV or WebM video."); return; }
    if (file.size > MAX_MB * 1024 * 1024) { toast.error(`This video is ${Math.ceil(file.size / 1024 / 1024)} MB. The limit is ${MAX_MB} MB.`); return; }
    setBusy(true);
    try {
      const opened = await openVideo(file);
      if (shape === "wide" && opened.width / opened.height < WIDE_VIDEO) throw new Error("This video is upright, so it can't cover a computer screen. Use a 1920 × 1080 one here, and put this one in the phone box.");
      const bucket = createClient().storage.from("events");
      const send = async (path: string, body: Blob, contentType: string) => {
        const { error } = await bucket.upload(path, body, { contentType, cacheControl: "31536000" });
        if (error) throw error;
        return bucket.getPublicUrl(path).data.publicUrl;
      };
      const url = await send(`event-videos/${crypto.randomUUID()}.${extension}`, file, file.type);
      if (!picture && opened.still) onPicture(await send(`event-images/${crypto.randomUUID()}.jpg`, opened.still, "image/jpeg"));
      onChange({ url, width: opened.width, height: opened.height });
      setNotes([
        ...(await isHevc(file) ? ["This video is in the iPhone HEVC format. Some phones and computers can't play it and will show the cover picture instead. For everyone to see it, save it as MP4 (H.264)."] : []),
        ...(opened.seconds > LONG_SECONDS ? ["This video is long. A short one of 10 to 30 seconds opens faster."] : []),
      ]);
      toast.success("Cover video uploaded. Press Save Configuration to publish it.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The video upload failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-sm font-bold uppercase tracking-wider text-muted-foreground">{box.title} (optional)</p>
        <p className="text-base font-black text-foreground">Correct size: <span dir="ltr" className="whitespace-nowrap">{box.size}</span> pixels, {box.shape}</p>
        <p className="text-xs text-muted-foreground">{box.text}</p>
      </div>
      {value ? (
        <video key={value.url} src={value.url} controls muted playsInline preload="metadata" className="max-h-80 w-full rounded-[2rem] bg-black" />
      ) : (
        <button
          type="button"
          disabled={busy}
          onClick={() => input.current?.click()}
          className="flex min-h-40 w-full flex-col items-center justify-center rounded-[2rem] border-2 border-dashed border-zinc-200 bg-zinc-50/50 p-6 text-center transition hover:border-primary/50 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-900/30 dark:hover:bg-zinc-900/50"
        >
          {busy ? <Loader2 className="mb-3 h-8 w-8 animate-spin text-primary" /> : <Film className="mb-3 h-8 w-8 text-primary" />}
          <span className="text-sm font-black text-foreground">{busy ? "Uploading video…" : `Click to upload, ${box.size}`}</span>
          <span className="mt-1 text-xs text-muted-foreground">MP4, MOV or WebM, up to {MAX_MB} MB</span>
        </button>
      )}
      {value ? (
        <p role="status" className={cn("flex items-start gap-2 text-sm font-bold", right ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400")}>
          {right ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />}
          {right ? `Good size (${value.width} × ${value.height}).` : `This video is ${value.width} × ${value.height}. It works, but ${box.size} looks best here.`}
        </p>
      ) : null}
      {value ? (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" className="rounded-xl font-bold" disabled={busy} onClick={() => input.current?.click()}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}{busy ? "Uploading video…" : "Change video"}</Button>
          <Button type="button" variant="outline" className="rounded-xl font-bold text-destructive hover:text-destructive" disabled={busy} onClick={() => { onChange(null); setNotes([]); }}>Remove video</Button>
        </div>
      ) : null}
      {notes.map((note) => <p key={note} role="status" className="flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{note}</p>)}
      <input ref={input} type="file" accept="video/mp4,video/quicktime,video/webm" className="hidden" aria-label={box.input} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void upload(file); }} />
    </div>
  );
}
