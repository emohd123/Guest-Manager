"use client";

import { useState } from "react";
import { Building2, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import type { BuilderInput } from "@/lib/seating-builder";

const isBuilder = (value: unknown): value is BuilderInput =>
  Boolean(value && typeof value === "object" && ["tables", "theatre", "custom"].includes((value as { kind?: string }).kind ?? ""));

/** Designs saved under a venue name, ready to reuse for this event. */
export function SavedVenueList({ eventId, onUse }: { eventId: string; onUse: (builder: BuilderInput, name: string) => void }) {
  const utils = trpc.useUtils();
  const venues = trpc.seating.venues.useQuery({ eventId });
  const remove = trpc.seating.deleteVenue.useMutation({
    onSuccess: () => utils.seating.venues.invalidate({ eventId }),
    onError: (error) => toast.error(error.message),
  });
  const list = venues.data ?? [];
  if (!list.length) return null;
  return (
    <div className="mt-5">
      <p className="text-sm font-black">Or use one of your saved venues</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {list.map((venue) => (
          <div
            key={venue.id}
            className="flex items-stretch overflow-hidden rounded-xl border border-violet-200 bg-violet-50 dark:border-violet-400/30 dark:bg-violet-500/10"
          >
            <button
              type="button"
              onClick={() => (isBuilder(venue.builder) ? onUse(venue.builder, venue.name) : toast.error("This saved venue can't be opened."))}
              className="px-3 py-2 text-left hover:bg-violet-100 dark:hover:bg-violet-500/20"
            >
              <span className="flex items-center gap-1.5 text-sm font-black">
                <Building2 className="h-4 w-4 text-violet-600" /> {venue.name}
              </span>
              <span className="block text-xs text-slate-500 dark:text-white/60">
                {venue.seats} seats · saved {new Date(venue.savedAt).toLocaleDateString()}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Delete the saved venue "${venue.name}"? Events that already use it keep their map.`))
                  remove.mutate({ eventId, venueId: venue.id });
              }}
              className="border-l border-violet-200 px-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:border-violet-400/30"
              aria-label={`Delete ${venue.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Save the current design under a venue name, to use again for other events. */
export function SaveVenueButton({
  eventId,
  form,
  seats,
  defaultName,
  disabled,
}: {
  eventId: string;
  form: BuilderInput;
  seats: number;
  defaultName: string;
  disabled?: boolean;
}) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(defaultName);
  const save = trpc.seating.saveVenue.useMutation({
    onSuccess: (result) => {
      toast.success(result.replaced ? `Updated the saved venue "${name.trim()}".` : `Saved as venue "${name.trim()}". You can pick it for any event.`);
      setOpen(false);
      void utils.seating.venues.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });
  if (!open)
    return (
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-violet-300 bg-white px-4 py-3 text-sm font-black text-violet-700 hover:bg-violet-50 disabled:opacity-50 dark:bg-transparent"
      >
        <Building2 className="h-4 w-4" /> Save as a venue
      </button>
    );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!name.trim()) return;
        save.mutate({ eventId, name: name.trim(), builder: form as unknown as Record<string, unknown>, seats });
      }}
      className="flex flex-wrap items-center gap-2"
    >
      <input
        autoFocus
        value={name}
        maxLength={80}
        onChange={(e) => setName(e.target.value)}
        placeholder="Venue name, e.g. Dana Theatre"
        className="h-11 w-60 rounded-xl border border-slate-300 bg-white px-3 text-sm font-bold dark:border-white/15 dark:bg-slate-900"
      />
      <button
        type="submit"
        disabled={save.isPending || !name.trim()}
        className="inline-flex h-11 items-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-black text-white hover:bg-violet-700 disabled:opacity-50"
      >
        <Save className="h-4 w-4" /> {save.isPending ? "Saving…" : "Save venue"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className="text-xs font-bold text-slate-500 hover:underline">
        Cancel
      </button>
    </form>
  );
}
