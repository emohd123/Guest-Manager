"use client";

import Link from "next/link";
import type { LocaleCode } from "@/lib/marketplace";
import { cn } from "@/lib/utils";

// Subject-relevant, curated category imagery (stable Unsplash photos).
const CATEGORY_IMAGE_IDS: Record<string, string> = {
  concerts: "1470229722913-7c0e2dbbafd3",
  comedy: "1527224857830-43a7acc85260",
  theatre: "1503095396549-807759245b35",
  sports: "1461896836934-ffe607ba8211",
  nightlife: "1566737236500-c8ac43014a67",
  dining: "1517248135467-4c7edcad34c4",
  family: "1502086223501-7ea6ecd79368",
  exhibitions: "1531058020387-3be344556be6",
  workshops: "1524178232363-1fb2b075b655",
  attractions: "1513889961551-628c1e5e2ee9",
  conferences: "1540575467063-178a50c2df87",
  launches: "1475721027785-f74eccf877e2",
  staffing: "1522071820081-009f0129c71c",
};

export function categoryImage(slug: string): string {
  const id = CATEGORY_IMAGE_IDS[slug] ?? CATEGORY_IMAGE_IDS.concerts;
  return `https://images.unsplash.com/photo-${id}?w=440&h=330&fit=crop&auto=format&q=70`;
}

// Photos for the round category buttons. Most reuse the category photo; a few use a
// brighter, simpler shot that still reads at circle size.
const CATEGORY_BUBBLE_PHOTO_IDS: Record<string, string> = {
  "": "1459749411175-04bf5292ceea",
  comedy: "1516280440614-37939bbacd81",
  sports: "1574629810360-7efbbe195018",
  nightlife: "1514525253161-7a46d19cd819",
};

function categoryBubbleImage(slug: string): string {
  const id = CATEGORY_BUBBLE_PHOTO_IDS[slug] ?? CATEGORY_IMAGE_IDS[slug] ?? CATEGORY_IMAGE_IDS.concerts;
  return `https://images.unsplash.com/photo-${id}?w=192&h=192&fit=crop&auto=format&q=75`;
}

export type CategoryCircle = { slug: string; label: string; labelAr: string; imageUrl?: string };

/** A sideways row of round category photos, starting with "All". They open a page (`href`) or choose a filter (`onSelect`). */
export function CategoryCircles({ locale, categories, selected, href, onSelect }: {
  locale: LocaleCode;
  categories: CategoryCircle[];
  selected?: string;
  href?: (slug: string) => string;
  onSelect?: (slug: string) => void;
}) {
  const ar = locale === "ar";
  const all: CategoryCircle = { slug: "", label: "All", labelAr: "الكل" };
  return (
    <nav aria-label={ar ? "الفئات" : "Categories"} className="scrollbar-hide flex gap-2 overflow-x-auto px-3 pb-2 pt-1 sm:gap-3 sm:px-1 lg:gap-0">
      {[all, ...categories].map((category) => {
        const active = category.slug === selected;
        const content = (
          <>
            <span className={cn("block h-[3.75rem] w-[3.75rem] overflow-hidden rounded-full bg-slate-200 transition duration-200 group-active:scale-95 dark:bg-slate-800 sm:h-[4.5rem] sm:w-[4.5rem]", active ? "ring-[3px] ring-blue-600 ring-offset-2 ring-offset-white dark:ring-offset-slate-950" : "shadow-sm group-hover:shadow-md")}>
              <img src={category.imageUrl ?? categoryBubbleImage(category.slug)} alt="" width={144} height={144} loading="lazy" className="h-full w-full object-cover transition duration-300 group-hover:scale-110" />
            </span>
            <span className={cn("line-clamp-3 text-xs font-bold leading-tight sm:text-sm lg:text-[13px]", active ? "text-blue-700 dark:text-white" : "text-slate-700 dark:text-slate-300")}>{ar ? category.labelAr : category.label}</span>
          </>
        );
        const style = "group flex w-[4.75rem] shrink-0 flex-col items-center gap-2 rounded-xl pt-1 text-center [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-600 sm:w-[5.5rem] lg:w-auto lg:min-w-[4.6rem] lg:max-w-[6.5rem] lg:flex-1";
        return href
          ? <Link key={category.slug} href={href(category.slug)} className={style}>{content}</Link>
          : <button key={category.slug} type="button" aria-pressed={active} onClick={() => onSelect?.(category.slug)} className={style}>{content}</button>;
      })}
    </nav>
  );
}
