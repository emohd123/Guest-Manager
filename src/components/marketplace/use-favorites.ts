"use client";

import { useCallback, useEffect, useState } from "react";

const KEY = "events-hub-favorites";

function read(): string[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((id): id is string => typeof id === "string") : [];
  } catch {
    return [];
  }
}

/** The events saved in this browser, shared with the Favourite page. */
export function useFavorites() {
  const [saved, setSaved] = useState<string[]>([]);
  useEffect(() => { setSaved(read()); }, []);
  const toggle = useCallback((id: string) => {
    const current = read();
    const next = current.includes(id) ? current.filter((item) => item !== id) : [...current, id];
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* Private browsing: kept for this visit only. */ }
    setSaved(next);
  }, []);
  return { saved, toggle };
}
