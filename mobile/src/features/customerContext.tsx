import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { customerLogin, customerRegister, NativeApiError, refreshCustomer } from "../api/nativeCustomer";
import { clearCustomer, loadCustomer, storeCustomer } from "../storage/customerSession";
import { clearSession as clearScannerSession } from "../storage/session";
import { clearWallet } from "../storage/nativeWallet";
import type { VisitorSession } from "../types";
import { disconnectNativePush } from "./nativePush";
import { socialLogin, type SocialProvider } from "./socialLogin";

type Customer = { session: VisitorSession | null; ready: boolean; login: (email: string, password: string, name?: string) => Promise<"signed-in" | "verify-email">; loginSocial: (provider: SocialProvider) => Promise<void>; signOut: () => Promise<void>; token: () => Promise<string> };
const Context = createContext<Customer | null>(null);
export function CustomerProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<VisitorSession | null>(null);
  const [ready, setReady] = useState(false);
  const sessionRef = useRef<VisitorSession | null>(null);
  const pending = useRef<Promise<VisitorSession> | null>(null);
  const generation = useRef(0);
  useEffect(() => { let active = true; void loadCustomer().then((value) => { if (active) { sessionRef.current = value; setSession(value); } }).catch(() => undefined).finally(() => { if (active) setReady(true); }); return () => { active = false; }; }, []);
  const signOut = useCallback(async () => {
    await disconnectNativePush("account");
    generation.current += 1;
    const previous = sessionRef.current;
    sessionRef.current = null;
    setSession(null);
    await clearCustomer();
    if (previous) await clearWallet(previous.userId);
    // The staff scanner belongs to the account that opened it.
    await clearScannerSession().catch(() => undefined);
  }, []);
  const token = useCallback(async () => {
    const current = sessionRef.current;
    if (!current) throw new NativeApiError("Please sign in to continue.", 401);
    if (!current.expiresAt || current.expiresAt * 1000 > Date.now() + 60000) return current.token;
    if (!current.refreshToken) { await signOut(); throw new NativeApiError("Please sign in again.", 401); }
    if (!pending.current) {
      const stamp = generation.current;
      pending.current = refreshCustomer(current.refreshToken).then(async (next) => {
        if (stamp !== generation.current) throw new Error("Session changed.");
        await storeCustomer(next);
        if (stamp !== generation.current) { await clearCustomer(); throw new Error("Session changed."); }
        sessionRef.current = next;
        setSession(next);
        return next;
      }).catch(async (error) => { if (error instanceof NativeApiError && [400, 401, 403].includes(error.status) && stamp === generation.current) await signOut(); throw error; }).finally(() => { pending.current = null; });
    }
    return (await pending.current).token;
  }, [signOut]);
  async function login(email: string, password: string, name?: string) {
    const next = name ? await customerRegister(name, email, password) : await customerLogin(email, password);
    if ("requiresEmailVerification" in next) return "verify-email" as const;
    generation.current += 1;
    await storeCustomer(next);
    sessionRef.current = next;
    setSession(next);
    return "signed-in" as const;
  }
  async function loginSocial(provider: SocialProvider) {
    const stamp = generation.current;
    const next = await socialLogin(provider);
    if (stamp !== generation.current) throw new Error("Session changed.");
    generation.current += 1;
    await storeCustomer(next);
    sessionRef.current = next;
    setSession(next);
  }
  return <Context.Provider value={{ session, ready, login, loginSocial, signOut, token }}>{children}</Context.Provider>;
}
export function useCustomer() { const value = useContext(Context); if (!value) throw new Error("Customer provider missing"); return value; }
