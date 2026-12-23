"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { Moon, Search, Sun, UserRound } from "lucide-react";
import { useTheme } from "next-themes";
import { BrandWordmark } from "@/components/brand/brand-wordmark";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";

type AccountIdentity = {
  name: string;
  avatarUrl: string | null;
};

function accountIdentity(user: User): AccountIdentity {
  const metadata = user.user_metadata ?? {};
  const name = typeof metadata.name === "string" && metadata.name.trim()
    ? metadata.name
    : user.email?.split("@")[0] ?? "My profile";
  const avatarUrl = typeof metadata.avatar_url === "string"
    ? metadata.avatar_url
    : typeof metadata.picture === "string"
      ? metadata.picture
      : null;

  return { name, avatarUrl };
}

export function MarketingNavbar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const lang = searchParams.get("locale") === "ar" ? "ar" : "en";
  const [account, setAccount] = useState<AccountIdentity | null>(null);
  const [mounted, setMounted] = useState(false);
  const { resolvedTheme, setTheme } = useTheme();
  const nextLang = lang === "ar" ? "en" : "ar";
  const darkModeActive = mounted && resolvedTheme === "dark";
  // On the home page the bar lies over the featured pictures, and its buttons are circles, as in the app.
  const isHome = pathname === "/";
  // The search page has its own, bigger search box.
  const showSearch = !isHome && pathname !== "/search";
  const headerRef = useRef<HTMLElement>(null);
  const languageParams = new URLSearchParams(searchParams.toString());
  languageParams.set("locale", nextLang);
  const languageHref = `${pathname || "/"}?${languageParams.toString()}`;

  useEffect(() => {
    setMounted(true);
    const supabase = createClient();
    let active = true;

    supabase.auth.getUser().then(({ data }) => {
      if (active) setAccount(data.user ? accountIdentity(data.user) : null);
    });

    try {
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        setAccount(session?.user ? accountIdentity(session.user) : null);
      });
      return () => {
        active = false;
        listener.subscription.unsubscribe();
      };
    } catch {
      return () => {
        active = false;
      };
    }
  }, []);

  // Scrolling down slowly turns the clear bar solid, before the event's name reaches it.
  useEffect(() => {
    const header = headerRef.current;
    if (!header || !isHome) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const hero = document.querySelector<HTMLElement>("[data-featured-hero]");
      const end = Math.max(90, Math.min(190, (hero?.offsetHeight ?? 0) - 376));
      const start = end / 4;
      const solid = Math.max(0, Math.min(1, (window.scrollY - start) / (end - start)));
      header.style.setProperty("--home-bar", solid.toFixed(3));
      header.toggleAttribute("data-solid", solid > 0.5);
    };
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [isHome]);

  const circle = isHome ? "home-bar-button max-sm:h-10 max-sm:w-10 max-sm:justify-center max-sm:px-0" : "";

  return (
    <header ref={headerRef} data-app-chrome dir="ltr" className={cn("fixed top-0 z-50 w-full text-slate-950 transition-colors dark:text-white", isHome && "home-bar")}>
      <div aria-hidden className="home-bar-background absolute inset-0 border-b border-slate-200/90 bg-white/95 shadow-sm backdrop-blur-xl dark:border-slate-700 dark:bg-slate-950/95" />
      <div className="relative mx-auto flex h-14 max-w-[1600px] items-center justify-between gap-2 px-3 sm:h-16 sm:px-8 lg:px-12">
        <div dir="ltr" className="flex shrink-0 items-center">
          <Link href={`/?locale=${lang}`} aria-label="iTicket home">
            <BrandWordmark
              className="gap-x-2 sm:gap-x-4"
              markClassName="h-9 w-9 sm:h-12 sm:w-12"
              textClassName="text-[1.45rem] sm:text-[2.1rem]"
            />
          </Link>
        </div>

        {showSearch ? (
          <form action="/search" method="get" className="mx-5 hidden w-full max-w-md items-center rounded-full border border-slate-200 bg-slate-50 px-4 transition focus-within:border-cyan-500 focus-within:bg-white dark:border-slate-700 dark:bg-slate-900 dark:focus-within:bg-slate-900 sm:flex">
            <input type="hidden" name="locale" value={lang} />
            <Search className="h-4 w-4 shrink-0 text-slate-500 dark:text-slate-400" />
            <input
              name="q"
              type="search"
              placeholder={lang === "ar" ? "ابحث عن فعاليات..." : "Search events..."}
              className="h-10 w-full bg-transparent px-3 text-sm text-slate-900 outline-none placeholder:text-slate-400 dark:text-white dark:placeholder:text-slate-500"
            />
            <button type="submit" aria-label={lang === "ar" ? "البحث عن فعاليات" : "Search events"} className="rounded-full p-1 text-slate-500 transition hover:text-cyan-700 dark:text-slate-400 dark:hover:text-cyan-300">
              <Search className="h-4 w-4" />
            </button>
          </form>
        ) : null}

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-3">
          {isHome ? (
            <Link href={`/search?locale=${lang}`} aria-label={lang === "ar" ? "البحث عن فعاليات" : "Search events"} className="home-bar-button hidden h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-cyan-300 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:text-cyan-300 sm:inline-flex">
              <Search className="h-4 w-4" />
            </Link>
          ) : null}
          <button
            type="button"
            onClick={() => setTheme(darkModeActive ? "light" : "dark")}
            aria-label={lang === "ar" ? (darkModeActive ? "التبديل إلى الوضع الفاتح" : "التبديل إلى الوضع الداكن") : (darkModeActive ? "Switch to light mode" : "Switch to dark mode")}
            title={lang === "ar" ? (darkModeActive ? "الوضع الفاتح" : "الوضع الداكن") : (darkModeActive ? "Light mode" : "Dark mode")}
            className={cn("inline-flex h-9 w-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 transition hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800 dark:hover:text-cyan-300 sm:h-10 sm:w-10", circle)}
          >
            {darkModeActive ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>
          {account ? (
            <Link
              href={`/account?locale=${lang}`}
              aria-label={lang === "ar" ? "فتح ملفي وتذاكري" : "Open my profile and tickets"}
              title={lang === "ar" ? "ملفي وتذاكري" : "My profile and tickets"}
              className={cn("flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-cyan-300 bg-cyan-50 text-cyan-800 transition hover:scale-105 hover:border-cyan-500 dark:bg-cyan-400/10 dark:text-cyan-200", isHome && "home-bar-button")}
            >
              {account.avatarUrl ? (
                <img src={account.avatarUrl} alt={account.name} className="h-full w-full object-cover" />
              ) : (
                <span className="text-sm font-black">{account.name.slice(0, 1).toUpperCase()}</span>
              )}
            </Link>
          ) : (
            <Link
              href={`/account/login?locale=${lang}`}
              aria-label={lang === "ar" ? "تسجيل الدخول" : "Login"}
              className={cn("inline-flex h-9 items-center gap-1.5 rounded-full bg-cyan-600 px-3 text-xs font-black text-white transition hover:bg-cyan-700 sm:h-10 sm:gap-2 sm:px-4 sm:text-sm", isHome && "border border-cyan-600", circle)}
            >
              <UserRound className="h-4 w-4" />
              <span className={isHome ? "max-sm:hidden" : undefined}>{lang === "ar" ? "تسجيل الدخول" : "Login"}</span>
            </Link>
          )}
          <Link
            href={languageHref}
            onClick={(event) => {
              event.preventDefault();
              try { localStorage.setItem("iticket-locale", nextLang); } catch {}
              window.location.assign(`${languageHref}${window.location.hash}`);
            }}
            aria-label={lang === "ar" ? "English" : "العربية"}
            className={cn("inline-flex h-9 items-center rounded-full border border-slate-200 px-3 text-xs font-bold text-slate-700 transition hover:border-cyan-300 hover:bg-cyan-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800 sm:h-10 sm:px-4 sm:text-sm", isHome && "bg-white dark:bg-slate-900", circle)}
          >
            {isHome ? <span aria-hidden className="text-sm sm:hidden">{lang === "ar" ? "EN" : "ع"}</span> : null}
            <span className={isHome ? "max-sm:hidden" : undefined}>{lang === "ar" ? "English" : "العربية"}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

