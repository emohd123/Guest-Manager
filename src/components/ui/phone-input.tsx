"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { COUNTRIES, flagOf, joinPhone, splitPhone } from "@/lib/countries";
import { cn } from "@/lib/utils";

/**
 * Mobile number with a country code picker (all countries, Bahrain first).
 * value / onChange use the saved form "+973 33334444" ("" when empty);
 * onCountry reports the picked country (useful for codes shared by several
 * countries, like +1).
 */
export function PhoneInput({
  id,
  value,
  country,
  onChange,
  onCountry,
  locale = "en",
  required,
  className,
  inputClassName,
}: {
  id?: string;
  value: string;
  country?: string | null;
  onChange: (value: string) => void;
  onCountry?: (iso: string) => void;
  locale?: string;
  required?: boolean;
  className?: string;
  inputClassName?: string;
}) {
  const ar = locale === "ar";
  const initial = useMemo(() => splitPhone(value, country), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [iso, setIso] = useState(initial.iso);
  const [number, setNumber] = useState(initial.number);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const selected = COUNTRIES.find((c) => c.iso === iso) ?? COUNTRIES[0];

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => { if (box.current && !box.current.contains(event.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/^\+/, "");
    if (!q) return COUNTRIES;
    return COUNTRIES.filter((c) => c.en.toLowerCase().includes(q) || c.ar.includes(q) || c.dial.startsWith(q) || c.iso.toLowerCase() === q);
  }, [query]);

  const pick = (next: string) => {
    setIso(next); setOpen(false); setQuery("");
    onCountry?.(next);
    onChange(joinPhone(next, number));
  };

  return (
    <div ref={box} dir="ltr" className={cn("relative flex gap-2", className)}>
      <button
        type="button"
        aria-label={ar ? "رمز الدولة" : "Country code"}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className={cn("flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-bold text-slate-900", inputClassName)}
      >
        <span className="text-lg leading-none">{flagOf(selected.iso)}</span>
        <span>+{selected.dial}</span>
        <ChevronDown className="h-4 w-4 text-slate-500" />
      </button>
      <input
        id={id}
        type="tel"
        inputMode="tel"
        autoComplete="tel-national"
        required={required}
        value={number}
        placeholder={selected.iso === "BH" ? "3333 4444" : ar ? "رقم الهاتف" : "Mobile number"}
        onChange={(event) => { const next = event.target.value.replace(/[^\d\s-]/g, ""); setNumber(next); onChange(joinPhone(iso, next)); }}
        className={cn("min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 outline-none focus:border-cyan-500", inputClassName)}
      />
      {open ? (
        <div className="absolute left-0 top-full z-50 mt-2 w-full max-w-sm overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl" dir={ar ? "rtl" : "ltr"}>
          <div className="flex items-center gap-2 border-b border-slate-100 px-3">
            <Search className="h-4 w-4 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={ar ? "ابحث عن دولة أو رمز" : "Search country or code"}
              className="h-11 flex-1 bg-transparent text-sm outline-none"
            />
          </div>
          <ul role="listbox" className="max-h-72 overflow-y-auto py-1">
            {list.map((c) => (
              <li key={c.iso}>
                <button
                  type="button"
                  role="option"
                  aria-selected={c.iso === iso}
                  onClick={() => pick(c.iso)}
                  className={cn("flex w-full items-center gap-3 px-3 py-2 text-start text-sm hover:bg-slate-50", c.iso === iso && "bg-cyan-50")}
                >
                  <span className="text-lg leading-none">{flagOf(c.iso)}</span>
                  <span className="flex-1 truncate text-slate-900">{ar ? c.ar : c.en}</span>
                  <span dir="ltr" className="font-semibold text-slate-500">+{c.dial}</span>
                </button>
              </li>
            ))}
            {list.length === 0 ? <li className="px-3 py-3 text-sm text-slate-500">{ar ? "لا توجد نتائج" : "No matches"}</li> : null}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
