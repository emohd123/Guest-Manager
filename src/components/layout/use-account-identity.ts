"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import type { User } from "@supabase/supabase-js";
import { hasSignInCookie, loadSupabase } from "@/lib/supabase/lazy";

export type AccountIdentity = {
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

/** The signed-in customer's name and picture for the top bar, or null for visitors. */
export function useAccountIdentity(): AccountIdentity | null {
  const pathname = usePathname();
  const [account, setAccount] = useState<AccountIdentity | null>(null);
  const [signedIn, setSignedIn] = useState(false);

  // Signing in or out moves to another page, so looking again on each page is enough.
  useEffect(() => { setSignedIn(hasSignInCookie()); }, [pathname]);

  useEffect(() => {
    if (!signedIn) {
      setAccount(null);
      return;
    }
    let active = true;
    let stop: (() => void) | undefined;
    void loadSupabase().then((supabase) => {
      if (!active) return;
      void supabase.auth.getUser().then(({ data }) => {
        if (active) setAccount(data.user ? accountIdentity(data.user) : null);
      });
      const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
        if (active) setAccount(session?.user ? accountIdentity(session.user) : null);
      });
      stop = () => listener.subscription.unsubscribe();
    }).catch(() => undefined);
    return () => {
      active = false;
      stop?.();
    };
  }, [signedIn]);

  return account;
}
