"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Photo } from "@/components/shared/photo";
import { ChevronLeft, ChevronRight, Play } from "lucide-react";

type EventMediaSliderProps = {
  items: string[];
  title: string;
  locale: "en" | "ar";
  onOpen: (index: number) => void;
};

const isVideo = (url: string) => /\.(mp4|webm|mov)(?:[?#].*)?$/i.test(url);

/**
 * Swipeable photo/video slider for the public event page.
 * Uses native horizontal scrolling with scroll-snap, so touch swipe works
 * everywhere (website, phone browsers and the app's WebView) without extra
 * libraries. Arrows show on bigger screens, dots show the current slide.
 */
export function EventMediaSlider({ items, title, locale, onOpen }: EventMediaSliderProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const isAr = locale === "ar";

  const updateActive = useCallback(() => {
    const track = trackRef.current;
    if (!track) return;
    const box = track.getBoundingClientRect();
    const anchor = isAr ? box.right : box.left;
    let best = 0;
    let bestDistance = Number.POSITIVE_INFINITY;
    Array.from(track.children).forEach((child, index) => {
      const rect = (child as HTMLElement).getBoundingClientRect();
      const edge = isAr ? rect.right : rect.left;
      const distance = Math.abs(edge - anchor);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = index;
      }
    });
    // When scrolled to the very end, the last slide may never reach the edge.
    const maxScroll = track.scrollWidth - track.clientWidth;
    if (maxScroll > 0 && Math.abs(track.scrollLeft) >= maxScroll - 4) best = items.length - 1;
    setActive(best);
  }, [isAr, items.length]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(updateActive);
    };
    track.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      cancelAnimationFrame(frame);
      track.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [updateActive]);

  const goTo = (index: number) => {
    const track = trackRef.current;
    if (!track) return;
    const target = Math.max(0, Math.min(items.length - 1, index));
    const slide = track.children[target] as HTMLElement | undefined;
    if (!slide) return;
    const trackBox = track.getBoundingClientRect();
    const slideBox = slide.getBoundingClientRect();
    const delta = isAr ? slideBox.right - trackBox.right : slideBox.left - trackBox.left;
    track.scrollBy({ left: delta, behavior: "smooth" });
  };

  const atStart = active <= 0;
  const atEnd = active >= items.length - 1;
  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;

  return (
    <div className="relative">
      <div
        ref={trackRef}
        className="-mx-4 flex scroll-px-4 sm:scroll-px-0 snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
        aria-roledescription="carousel"
        aria-label={isAr ? "صور الفعالية" : "Event photos"}
      >
        {items.map((media, index) => (
          <button
            key={`${media}-${index}`}
            type="button"
            onClick={() => onOpen(index)}
            className="relative w-[86%] shrink-0 snap-start overflow-hidden rounded-2xl bg-zinc-100 text-left sm:w-[calc(50%-6px)]"
            aria-label={isAr ? `فتح الصورة ${index + 1}` : `Open media ${index + 1} full size`}
            aria-roledescription="slide"
          >
            {isVideo(media) ? (
              <video src={media} muted playsInline preload="metadata" className="aspect-[4/3] w-full object-cover" />
            ) : (
              <Photo
                src={media}
                sizes="(max-width: 640px) 86vw, 420px"
                alt={`${title} ${isAr ? "صورة" : "photo"} ${index + 1}`}
                loading={index > 1 ? "lazy" : "eager"}
                draggable={false}
                className="aspect-[4/3] w-full select-none object-cover"
              />
            )}
            {isVideo(media) ? (
              <span className="absolute inset-0 flex items-center justify-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full bg-black/60 text-white">
                  <Play className="h-5 w-5 fill-white" />
                </span>
              </span>
            ) : null}
            <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-[11px] font-bold text-white" dir="ltr">
              {index + 1} / {items.length}
            </span>
          </button>
        ))}
      </div>

      {items.length > 1 ? (
        <>
          <button
            type="button"
            onClick={() => goTo(active - 1)}
            disabled={atStart}
            className="absolute start-2 top-[calc(50%-14px)] hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-zinc-950 shadow-lg ring-1 ring-black/5 transition hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
            aria-label={isAr ? "الصورة السابقة" : "Previous photo"}
          >
            <PrevIcon className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => goTo(active + 1)}
            disabled={atEnd}
            className="absolute end-2 top-[calc(50%-14px)] hidden h-10 w-10 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-zinc-950 shadow-lg ring-1 ring-black/5 transition hover:bg-white disabled:pointer-events-none disabled:opacity-0 sm:flex"
            aria-label={isAr ? "الصورة التالية" : "Next photo"}
          >
            <NextIcon className="h-5 w-5" />
          </button>
          <div className="mt-3 flex justify-center gap-1.5">
            {items.map((media, index) => (
              <button
                key={`dot-${media}-${index}`}
                type="button"
                onClick={() => goTo(index)}
                className={`h-2 rounded-full transition-all ${index === active ? "w-6 bg-cyan-500" : "w-2 bg-zinc-300 hover:bg-zinc-400"}`}
                aria-label={isAr ? `الانتقال إلى الصورة ${index + 1}` : `Go to photo ${index + 1}`}
                aria-current={index === active}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
