"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";

/** People who asked their phone or computer for less movement or less data see the picture only. */
function prefersStill() {
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches || connection?.saveData === true;
}

/**
 * The event's cover video: silent, over and over, on top of the cover picture.
 * It stays invisible until it really plays, so the picture shows while it loads or when it can't play.
 * `active` is false while another slide is on screen; nothing is downloaded before the first time it is true.
 */
export function CoverVideo({ url, active = true, controls = false, ar = false, className }: { url: string; active?: boolean; controls?: boolean; ar?: boolean; className?: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [wanted, setWanted] = useState(false);
  const [shown, setShown] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [muted, setMuted] = useState(true);
  const [failed, setFailed] = useState(false);

  useEffect(() => { if (active && !prefersStill()) setWanted(true); }, [active]);

  // Browsers only start a video by themselves when it is silent, so this must not wait for the page to redraw.
  useEffect(() => { if (video.current) video.current.muted = muted; }, [muted]);

  useEffect(() => {
    const element = video.current;
    if (!element || !wanted) return;
    if (!active) { element.pause(); return; }
    // Out of sight it stops, to save the visitor's battery and data.
    let visible = false;
    const update = () => {
      if (visible && !document.hidden) void element.play().catch(() => undefined);
      else element.pause();
    };
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }, { threshold: 0.25 });
    observer.observe(element);
    document.addEventListener("visibilitychange", update);
    return () => { observer.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, [active, wanted]);

  if (failed) return null;

  const toggle = () => {
    // Asking for the video by hand always wins over the "less movement" setting.
    if (playing) { setWanted(false); video.current?.pause(); return; }
    setWanted(true);
    void video.current?.play().catch(() => undefined);
  };
  const button = "flex h-11 w-11 items-center justify-center rounded-full border border-white/25 bg-slate-900/60 text-white backdrop-blur transition hover:bg-slate-900/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";

  return (
    <>
      <video
        ref={video}
        src={wanted || controls ? url : undefined}
        muted={muted}
        loop
        playsInline
        disablePictureInPicture
        preload={wanted ? "auto" : "none"}
        aria-hidden={!controls}
        aria-label={controls ? (ar ? "فيديو الفعالية" : "Event video") : undefined}
        tabIndex={-1}
        onPlaying={(event) => {
          // A browser that can't show this format may still play its sound.
          if (!event.currentTarget.videoWidth) { setFailed(true); return; }
          setShown(true);
          setPlaying(true);
        }}
        onPause={() => setPlaying(false)}
        onError={() => setFailed(true)}
        className={cn("pointer-events-none transition-opacity duration-500", shown ? "opacity-100" : "opacity-0", className)}
      />
      {controls ? (
        <div className="absolute bottom-3 end-3 z-10 flex gap-2 sm:bottom-4 sm:end-4">
          <button type="button" onClick={toggle} aria-label={playing ? (ar ? "إيقاف الفيديو" : "Pause video") : ar ? "تشغيل الفيديو" : "Play video"} className={button}>
            {playing ? <Pause className="h-4 w-4 fill-white" /> : <Play className="h-4 w-4 fill-white" />}
          </button>
          <button type="button" onClick={() => setMuted((value) => !value)} aria-pressed={!muted} aria-label={ar ? "الصوت" : "Sound"} className={button}>
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
        </div>
      ) : null}
    </>
  );
}
