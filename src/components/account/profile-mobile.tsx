"use client";

import { useState } from "react";
import { Phone } from "lucide-react";
import { PhoneInput } from "@/components/ui/phone-input";
import { isPlausiblePhone, splitPhone } from "@/lib/countries";
import { createClient } from "@/lib/supabase/client";
import { usePublicCopy } from "@/lib/use-public-copy";

/** Mobile number on the account page: shows it, and lets the person add or change it. */
export function ProfileMobile({ mobile, mobileCountry, onChanged }: { mobile: string; mobileCountry?: string | null; onChanged: () => void }) {
  const tr = usePublicCopy();
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(mobile);
  const [country, setCountry] = useState(mobileCountry || splitPhone(mobile).iso);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!isPlausiblePhone(splitPhone(value, country).number)) { setError(tr("Enter a valid mobile number.")); return; }
    setBusy(true); setError("");
    const { error: saveError } = await createClient().auth.updateUser({ data: { mobile: value, phone: value, mobileCountry: country } });
    setBusy(false);
    if (saveError) { setError(tr("Could not save. Please try again.")); return; }
    setEditing(false);
    onChanged();
  }

  if (!editing) {
    return (
      <div className="mt-3 flex items-center justify-between gap-3 border-t border-slate-200 pt-3">
        <span className="flex items-center gap-2">
          <Phone className="h-4 w-4 text-slate-400" />
          {mobile ? <span dir="ltr" className="font-semibold text-slate-900">{mobile}</span> : <span>{tr("No mobile number yet")}</span>}
        </span>
        <button type="button" onClick={() => { setValue(mobile); setEditing(true); }} className="font-black text-cyan-700 hover:underline">
          {mobile ? tr("Change") : tr("Add mobile number")}
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3">
      <label htmlFor="profile-mobile" className="block font-bold text-slate-900">{tr("Mobile number")}</label>
      <PhoneInput id="profile-mobile" value={value} country={country} onChange={setValue} onCountry={setCountry} locale={tr.locale} inputClassName="h-11" />
      {error ? <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 font-semibold text-red-700">{error}</p> : null}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={() => void save()} className="rounded-full bg-slate-950 px-5 py-2 font-black text-white disabled:opacity-50">
          {busy ? tr("Saving...") : tr("Save")}
        </button>
        <button type="button" disabled={busy} onClick={() => { setEditing(false); setError(""); }} className="rounded-full px-4 py-2 font-bold text-slate-600">
          {tr("Cancel")}
        </button>
      </div>
    </div>
  );
}
