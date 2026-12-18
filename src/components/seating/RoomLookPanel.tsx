"use client";

import { Armchair, Lamp, Paintbrush, RotateCcw } from "lucide-react";
import { DEFAULT_LOOK, lookOf, type RoomLook } from "@/lib/seating-builder";

/**
 * Lets the organizer choose how the room looks in 3D: chairs, floor, walls,
 * table cloths, stage curtains and lights. Saved with the map and with
 * saved venues, and shown to buyers in the 3D view.
 */

const CHAIRS: Array<{ id: RoomLook["chair"]; title: string; detail: string }> = [
  { id: "theatre", title: "Theatre seat", detail: "Padded, with armrests" },
  { id: "banquet", title: "Banquet chair", detail: "Tall back, slim legs" },
  { id: "modern", title: "Modern chair", detail: "Simple shell on legs" },
];

const FLOORS: Array<{ id: RoomLook["floor"]; title: string; color: string }> = [
  { id: "carpet", title: "Carpet", color: "#5a2430" },
  { id: "wood", title: "Wood", color: "#8a5a34" },
  { id: "marble", title: "Marble", color: "#e7e2da" },
  { id: "concrete", title: "Concrete", color: "#6b6f76" },
];

const LIGHTS: Array<{ id: RoomLook["lights"]; title: string }> = [
  { id: "warm", title: "Warm" },
  { id: "cool", title: "Cool daylight" },
  { id: "restaurant", title: "Restaurant" },
  { id: "bar", title: "Bar / lounge" },
  { id: "show", title: "Show / concert" },
  { id: "club", title: "DJ / club" },
  { id: "party", title: "Party colours" },
];

function ColorField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold dark:border-white/10">
      {label}
      <input
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-8 w-12 cursor-pointer rounded border-0 bg-transparent p-0"
        aria-label={label}
      />
    </label>
  );
}

function Choice({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-xl border px-3 py-2 text-left text-sm transition ${
        active
          ? "border-cyan-500 bg-cyan-50 font-black text-cyan-900 dark:bg-cyan-950/40 dark:text-cyan-100"
          : "border-slate-200 font-bold hover:border-slate-300 dark:border-white/10"
      }`}
    >
      {children}
    </button>
  );
}

export function RoomLookPanel({ value, onChange }: { value?: RoomLook; onChange: (look: RoomLook) => void }) {
  const look = lookOf(value);
  const set = (patch: Partial<RoomLook>) => onChange({ ...look, ...patch });
  const priceColours = look.chairColor === "price";

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm font-black">
            <Paintbrush className="mr-1 inline h-4 w-4" /> 3D look of the room
          </p>
          <p className="mt-1 text-sm text-slate-600 dark:text-white/60">
            Choose the chairs, floor, walls and lights buyers see in 3D. Changes show in the preview above.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onChange({ ...DEFAULT_LOOK })}
          className="inline-flex items-center gap-1 rounded-full border border-slate-200 px-3 py-1.5 text-xs font-bold dark:border-white/10"
        >
          <RotateCcw className="h-3.5 w-3.5" /> Back to default
        </button>
      </div>

      <div className="mt-4 grid gap-5 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">
            <Armchair className="mr-1 inline h-3.5 w-3.5" /> Chairs
          </p>
          <div className="grid gap-2 sm:grid-cols-3">
            {CHAIRS.map((chair) => (
              <Choice key={chair.id} active={look.chair === chair.id} onClick={() => set({ chair: chair.id })}>
                {chair.title}
                <span className="block text-xs font-medium text-slate-500">{chair.detail}</span>
              </Choice>
            ))}
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            <Choice active={priceColours} onClick={() => set({ chairColor: "price" })}>
              Price colours
              <span className="block text-xs font-medium text-slate-500">Each seat in its price colour</span>
            </Choice>
            <Choice active={!priceColours} onClick={() => !priceColours || set({ chairColor: "#7f1d1d" })}>
              One colour for all
              <span className="block text-xs font-medium text-slate-500">Like real fabric</span>
            </Choice>
          </div>
          {!priceColours ? (
            <div className="mt-2">
              <ColorField label="Chair fabric" value={look.chairColor} onChange={(chairColor) => set({ chairColor })} />
            </div>
          ) : null}
        </div>

        <div>
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">Floor</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {FLOORS.map((floor) => (
              <Choice
                key={floor.id}
                active={look.floor === floor.id}
                onClick={() => set({ floor: floor.id, floorColor: floor.color })}
              >
                <span className="mb-1 block h-4 w-full rounded" style={{ background: floor.color }} />
                {floor.title}
              </Choice>
            ))}
          </div>
          <div className="mt-2">
            <ColorField label="Floor colour" value={look.floorColor} onChange={(floorColor) => set({ floorColor })} />
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-3 lg:col-span-2">
          <ColorField label="Walls" value={look.wallColor} onChange={(wallColor) => set({ wallColor })} />
          <ColorField label="Table cloths" value={look.clothColor} onChange={(clothColor) => set({ clothColor })} />
          <ColorField label="Stage curtains" value={look.curtainColor} onChange={(curtainColor) => set({ curtainColor })} />
        </div>

        <div className="lg:col-span-2">
          <p className="mb-2 text-xs font-black uppercase tracking-wide text-slate-500">
            <Lamp className="mr-1 inline h-3.5 w-3.5" /> Lights
          </p>
          <div className="flex flex-wrap gap-2">
            {LIGHTS.map((option) => (
              <Choice key={option.id} active={look.lights === option.id} onClick={() => set({ lights: option.id })}>
                {option.title}
              </Choice>
            ))}
            <label className="flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold dark:border-white/10">
              <input type="checkbox" checked={look.ceiling} onChange={(e) => set({ ceiling: e.target.checked })} />
              Ceiling with lights (seen from the seats)
            </label>
          </div>
        </div>
      </div>
    </section>
  );
}
