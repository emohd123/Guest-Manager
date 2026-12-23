"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useTheme } from "next-themes";
import { loadSupabase } from "@/lib/supabase/lazy";

const EMBED_KEY = "iticket-app-embed";

type AppBridgeGlobals = {
  __ITICKET_APP__?: { embed?: boolean; theme?: "dark" | "light"; token?: string | null };
};

/**
 * Pages the iTicket app opens inside its own window (?app_embed=1):
 * - hide the website's own header, footer and bottom bar (the app has its own),
 * - follow the app's light or dark mode (?theme=dark|light),
 * - sign in as the app's customer, so buyers are not asked to log in twice.
 * Older app builds load the whole website with ?mobile_app=1 only; nothing
 * changes for them.
 */
export function AppEmbedBridge() {
  const router = useRouter();
  const { setTheme } = useTheme();

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const injected = (window as unknown as AppBridgeGlobals).__ITICKET_APP__;
    let embedded = params.get("app_embed") === "1" || injected?.embed === true;
    try {
      if (embedded) window.sessionStorage.setItem(EMBED_KEY, "1");
      embedded = embedded || window.sessionStorage.getItem(EMBED_KEY) === "1";
    } catch {
      // Storage can be blocked; the URL and app flag still work.
    }
    if (!embedded) return;
    document.documentElement.dataset.appEmbed = "1";

    const theme = params.get("theme") ?? injected?.theme;
    if (theme === "dark" || theme === "light") setTheme(theme);

    const appToken = injected?.token;
    if (!appToken) return;
    let cancelled = false;
    void (async () => {
      const supabase = await loadSupabase();
      const { data } = await supabase.auth.getSession();
      if (data.session || cancelled) return;
      const response = await fetch("/api/mobile/v1/visitor/web-session", {
        method: "POST",
        headers: { Authorization: `Bearer ${appToken}` },
      });
      if (!response.ok || cancelled) return;
      const { tokenHash } = (await response.json()) as { tokenHash?: string };
      if (!tokenHash) return;
      const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: "email" });
      if (!error && !cancelled) router.refresh();
    })().catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [router, setTheme]);

  return null;
}
