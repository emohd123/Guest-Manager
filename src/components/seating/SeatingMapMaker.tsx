"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Armchair,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  PenTool,
  Plus,
  Theater,
  Trash2,
  UtensilsCrossed,
} from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc/client";
import { CustomerHallMap } from "@/components/seating/CustomerHallMap";
import { SeatsIoDashboard } from "@/components/seating/SeatsIoDashboard";
import { LayoutEditor } from "@/components/seating/LayoutEditor";
import { AiLayoutPanel } from "@/components/seating/AiLayoutPanel";
import { SavedVenueList, SaveVenueButton } from "@/components/seating/SavedVenues";
import { RoomLookPanel } from "@/components/seating/RoomLookPanel";
import { createClient } from "@/lib/supabase/client";
import {
  blankCustom,
  buildPlan,
  customFromForm,
  customFromTheatre,
  TABLE_STARTERS,
  THEATRE_STARTERS,
  toPreviewPlan,
  validateBuilder,
  ZONE_COLORS,
  LIMITS,
  MAX_THEATRE_SECTIONS,
  splitSeats,
  theatreSectionSeats,
  type BuilderInput,
  type CustomBuilderInput,
  type TableZone,
  type TablesBuilderInput,
  type TheatreBuilderInput,
  type TheatreZone,
} from "@/lib/seating-builder";

const inputClass =
  "h-11 w-full rounded-xl border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 dark:border-white/15 dark:bg-slate-900 dark:text-white";
const labelClass = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500 dark:text-white/50";

const newId = () => Math.random().toString(36).slice(2, 9);
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

function NumberField({
  label,
  value,
  onChange,
  min = 0,
  max,
  step = 1,
  suffix,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
}) {
  return (
    <label className="block">
      <span className={labelClass}>{label}</span>
      <div className="relative">
        <input
          type="number"
          inputMode="decimal"
          className={inputClass}
          value={Number.isFinite(value) ? value : ""}
          min={min}
          max={max}
          step={step}
          onChange={(event) => onChange(event.target.value === "" ? 0 : Number(event.target.value))}
        />
        {suffix ? (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-400">
            {suffix}
          </span>
        ) : null}
      </div>
    </label>
  );
}

function ColorPicker({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  return (
    <div>
      <span className={labelClass}>Colour</span>
      <div className="flex h-11 items-center gap-1.5">
        {ZONE_COLORS.map((color) => (
          <button
            key={color}
            type="button"
            aria-label={`Colour ${color}`}
            onClick={() => onChange(color)}
            className={`h-7 w-7 rounded-full border-2 ${value === color ? "border-slate-900 ring-2 ring-cyan-300 dark:border-white" : "border-white shadow"}`}
            style={{ backgroundColor: color }}
          />
        ))}
      </div>
    </div>
  );
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div>
      <span className={labelClass}>{label}</span>
      <div className="flex h-11 rounded-xl border border-slate-300 bg-slate-100 p-1 dark:border-white/15 dark:bg-slate-800">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            onClick={() => onChange(option.value)}
            className={`flex-1 rounded-lg px-2 text-xs font-black transition ${value === option.value ? "bg-white text-slate-900 shadow dark:bg-slate-950 dark:text-white" : "text-slate-500 hover:text-slate-800 dark:text-white/60"}`}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function SeatingMapMaker({ eventId }: { eventId: string }) {
  const utils = trpc.useUtils();
  const { data: event, isLoading } = trpc.events.get.useQuery({ id: eventId });
  const { data: plan, isLoading: planLoading } = trpc.seating.get.useQuery({ eventId });
  const { data: ticketTypes } = trpc.ticketTypes.list.useQuery({ eventId });
  const saveMutation = trpc.seating.save.useMutation();
  const enableMutation = trpc.seating.setEnabled.useMutation();
  const createTicketType = trpc.ticketTypes.create.useMutation();

  const [form, setForm] = useState<BuilderInput>(() => clone(TABLE_STARTERS[1].input));
  const [showOnPage, setShowOnPage] = useState(true);
  const [loadedFromPlan, setLoadedFromPlan] = useState(false);
  const [previewSeats, setPreviewSeats] = useState<string[]>([]);
  const [showSeatsIo, setShowSeatsIo] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (loadedFromPlan || planLoading) return;
    const saved = (plan?.metadata as { builder?: BuilderInput } | null)?.builder;
    if (saved && (saved.kind === "tables" || saved.kind === "theatre" || saved.kind === "custom")) setForm(clone(saved));
    if (plan) setShowOnPage(Boolean(plan.enabled));
    setLoadedFromPlan(true);
  }, [plan, planLoading, loadedFromPlan]);

  const error = validateBuilder(form);
  const built = useMemo(() => (error ? null : buildPlan(form)), [form, error]);
  const previewPlan = useMemo(() => (built ? toPreviewPlan(built, form) : null), [built, form]);
  useEffect(() => setPreviewSeats([]), [previewPlan]);

  const currency = ticketTypes?.[0]?.currency ?? "BHD";
  const money = (hundredths: number) =>
    new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 3 }).format(hundredths / 100);

  if (isLoading || planLoading)
    return <main className="min-h-[70vh] p-8 text-sm font-semibold text-slate-500">Loading seating…</main>;
  if (!event)
    return <main className="min-h-[70vh] p-8 text-sm font-semibold text-rose-600">This event could not be found.</main>;

  const savedSeatCount = (plan?.sections ?? []).reduce(
    (sum: number, section: any) =>
      sum + (section.rows ?? []).reduce((s: number, row: any) => s + (row.seats?.length ?? 0), 0),
    0,
  );
  const soldSeats = (plan?.sections ?? []).reduce(
    (sum: number, section: any) =>
      sum +
      (section.rows ?? []).reduce(
        (s: number, row: any) => s + (row.seats ?? []).filter((seat: any) => seat.sold_ticket_id).length,
        0,
      ),
    0,
  );
  const hasSavedMap = Boolean(plan && savedSeatCount > 0);
  const legacyMap = hasSavedMap && !(plan?.metadata as { builder?: unknown } | null)?.builder;
  const publicHref = event.companySlug ? `/e/${event.companySlug}/${event.slug}?openSeats=1#tickets` : null;

  const setTables = (update: (input: TablesBuilderInput) => void) =>
    setForm((current) => {
      if (current.kind !== "tables") return current;
      const next = clone(current);
      update(next);
      return next;
    });
  const setTheatre = (update: (input: TheatreBuilderInput) => void) =>
    setForm((current) => {
      if (current.kind !== "theatre") return current;
      const next = clone(current);
      update(next);
      return next;
    });
  const updateTableZone = (id: string, patch: Partial<TableZone>) =>
    setTables((input) => {
      input.zones = input.zones.map((zone) => (zone.id === id ? { ...zone, ...patch } : zone));
    });
  const updateTheatreZone = (id: string, patch: Partial<TheatreZone>) =>
    setTheatre((input) => {
      input.zones = input.zones.map((zone) => (zone.id === id ? { ...zone, ...patch } : zone));
    });

  const save = async () => {
    if (!built || error) {
      toast.error(error ?? "Check the form first.");
      return;
    }
    if (soldSeats > 0) {
      toast.error("Seats on this map are already sold, so it can't be rebuilt. You can still hide or show it.");
      return;
    }
    if (hasSavedMap && !window.confirm("Replace the current seating map for this event with this one?")) return;
    setSaving(true);
    try {
      if (!ticketTypes?.length) {
        await createTicketType.mutateAsync({
          eventId,
          name: form.kind === "tables" ? "Table booking" : "Reserved seat",
          price: 0,
          currency,
          minPerOrder: 1,
          maxPerOrder: 60,
        });
        await utils.ticketTypes.list.invalidate({ eventId });
      }
      await saveMutation.mutateAsync({
        eventId,
        floorPlanUrl: built.layout?.floors[0]?.background ?? null,
        enabled: showOnPage,
        labels: built.labels,
        sections: built.sections,
        tables: built.tables,
        layout: built.layout,
        rises: built.rises,
        seatStyles: built.seatStyles,
        builder: form as unknown as Record<string, unknown>,
      });
      await utils.seating.get.invalidate({ eventId });
      toast.success(showOnPage ? "Map saved. Buyers can now pick on the event page." : "Map saved (hidden from buyers).");
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not save the map.");
    } finally {
      setSaving(false);
    }
  };

  const toggleLive = async () => {
    try {
      await enableMutation.mutateAsync({ eventId, enabled: !plan?.enabled });
      await utils.seating.get.invalidate({ eventId });
      setShowOnPage(!plan?.enabled);
      toast.success(!plan?.enabled ? "Map is now showing to buyers." : "Map hidden from buyers.");
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "Could not update the map.");
    }
  };

  const starters: Array<{ id: string; title: string; detail: string; make: () => BuilderInput }> =
    form.kind === "custom"
      ? [
          { id: "blank", title: "Empty room", detail: "Start with just a stage", make: blankCustom },
          { id: "gala", title: "Gala night", detail: "20 round tables, VIP at the front", make: () => customFromForm(TABLE_STARTERS[1].input) },
          { id: "restaurant", title: "Restaurant", detail: "Tables for 2 and 4, long tables", make: () => customFromForm(TABLE_STARTERS[2].input) },
          { id: "theatre", title: "Theatre", detail: "Seat rows in blocks, VIP front rows", make: () => customFromTheatre(THEATRE_STARTERS[1].input) },
        ]
      : (form.kind === "tables" ? TABLE_STARTERS : THEATRE_STARTERS).map((starter) => ({
          id: starter.id,
          title: starter.title,
          detail: starter.detail,
          make: () => clone(starter.input) as BuilderInput,
        }));
  const openDesigner = () => {
    if (form.kind === "tables") setForm({ ...customFromForm(form), ...(form.look ? { look: form.look } : {}) });
    else if (form.kind === "theatre") setForm({ ...customFromTheatre(form), ...(form.look ? { look: form.look } : {}) });
  };
  const uploadBackground = async (file: File) => {
    if (file.size > 8 * 1024 * 1024) {
      toast.error("Please use a photo under 8 MB.");
      throw new Error("too big");
    }
    const supabase = createClient();
    const path = `seating-plans/${eventId}/${crypto.randomUUID()}-${file.name.replace(/[^a-zA-Z0-9._-]/g, "-")}`;
    const { error: uploadError } = await supabase.storage.from("events").upload(path, file, { contentType: file.type, cacheControl: "3600" });
    if (uploadError) {
      toast.error(uploadError.message || "Could not upload the photo.");
      throw uploadError;
    }
    return supabase.storage.from("events").getPublicUrl(path).data.publicUrl;
  };

  // The AI draft replaces the design, with the plan photo kept underneath so
  // the organizer can compare and drag things into place.
  const applyAiLayout = async (layout: CustomBuilderInput, photo: File | null) => {
    if (form.kind === "custom" && form.items.some((item) => item.type !== "label") &&
      !window.confirm("Replace your current design with the AI layout?")) return false;
    let next = layout;
    if (photo) {
      try {
        const background = await uploadBackground(photo);
        next = { ...layout, floors: layout.floors.map((floor, i) => (i === 0 ? { ...floor, background } : floor)) };
      } catch {
        // The layout still works without the photo underneath.
      }
    }
    setForm(next);
    window.setTimeout(() => document.getElementById("seating-designer")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return true;
  };

  return (
    <main className="min-h-[70vh] bg-slate-50 p-4 text-slate-950 dark:bg-slate-950 dark:text-white md:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-xs font-black uppercase tracking-[.2em] text-cyan-600">Seating map maker</p>
            <h1 className="text-3xl font-black">{event.title}</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600 dark:text-white/60">
              Fill in the form and the map is made for you. No drawing needed.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Link
              href={`/dashboard/events/${eventId}`}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm font-black text-slate-800 hover:bg-slate-50 dark:border-white/20 dark:bg-slate-900 dark:text-white"
            >
              Back to event
            </Link>
            {publicHref && event.status === "published" && hasSavedMap && plan?.enabled ? (
              <Link
                href={publicHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border border-cyan-300 bg-cyan-50 px-4 py-3 text-sm font-black text-cyan-900 hover:bg-cyan-100"
              >
                See it as a buyer <ExternalLink className="h-4 w-4" />
              </Link>
            ) : null}
          </div>
        </div>

        {hasSavedMap ? (
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-200 bg-cyan-50 p-5 dark:border-cyan-500/30 dark:bg-cyan-950/30">
            <div className="flex items-center gap-3">
              {plan?.enabled ? (
                <CheckCircle2 className="h-6 w-6 text-emerald-600" />
              ) : (
                <EyeOff className="h-6 w-6 text-slate-500" />
              )}
              <div>
                <p className="font-black">
                  {plan?.enabled ? "Your map is showing on the event page" : "Your map is saved but hidden from buyers"}
                </p>
                <p className="text-sm text-slate-600 dark:text-white/60">
                  {savedSeatCount} seats{soldSeats ? ` · ${soldSeats} sold` : ""}
                  {legacyMap ? " · made with the old editor" : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void toggleLive()}
              disabled={enableMutation.isPending}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black ${plan?.enabled ? "border border-rose-300 bg-white text-rose-700 hover:bg-rose-50" : "bg-emerald-600 text-white hover:bg-emerald-700"}`}
            >
              {plan?.enabled ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              {plan?.enabled ? "Hide from buyers" : "Show to buyers"}
            </button>
          </section>
        ) : null}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <p className="text-sm font-black">1. What kind of place is it?</p>
          <div className="mt-3 grid gap-3 md:grid-cols-3">
            {([
              { kind: "tables", title: "Quick tables", text: "Type the numbers, the map is made for you", icon: UtensilsCrossed },
              { kind: "theatre", title: "Quick theatre", text: "Rows, sections and price groups", icon: Theater },
              { kind: "custom", title: "Design your own", text: "Drag tables anywhere, floors, floor-plan photo", icon: PenTool },
            ] as const).map((option) => (
              <button
                key={option.kind}
                type="button"
                onClick={() => {
                  if (option.kind === form.kind) return;
                  if (option.kind === "custom") return openDesigner();
                  setForm(clone(option.kind === "tables" ? TABLE_STARTERS[1].input : THEATRE_STARTERS[0].input));
                }}
                className={`flex items-center gap-4 rounded-2xl border-2 p-4 text-left transition ${form.kind === option.kind ? "border-cyan-500 bg-cyan-50 dark:bg-cyan-950/40" : "border-slate-200 hover:border-slate-300 dark:border-white/10"}`}
              >
                <span className={`grid h-12 w-12 place-items-center rounded-xl ${form.kind === option.kind ? "bg-cyan-600 text-white" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-white/70"}`}>
                  <option.icon className="h-6 w-6" />
                </span>
                <span>
                  <span className="block font-black">{option.title}</span>
                  <span className="block text-sm text-slate-500 dark:text-white/60">{option.text}</span>
                </span>
              </button>
            ))}
          </div>
          <div className="mt-5">
            <AiLayoutPanel eventId={eventId} onLayout={applyAiLayout} />
          </div>
          <p className="mt-5 text-sm font-black">Or start from a ready layout (you can change everything)</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {starters.map((starter) => (
              <button
                key={starter.id}
                type="button"
                onClick={() => {
                  if (form.kind === "custom" && !window.confirm("Replace your current design with this starting layout?")) return;
                  setForm(starter.make());
                }}
                className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-left hover:border-cyan-400 hover:bg-cyan-50 dark:border-white/10 dark:bg-slate-800"
              >
                <span className="block text-sm font-black">{starter.title}</span>
                <span className="block text-xs text-slate-500 dark:text-white/60">{starter.detail}</span>
              </button>
            ))}
          </div>
          <SavedVenueList
            eventId={eventId}
            onUse={(builder, name) => {
              if (form.kind === "custom" && !window.confirm(`Replace your current design with the saved venue "${name}"?`)) return;
              setForm(clone(builder));
              toast.success(`Loaded "${name}". Check it, then press Save map.`);
              window.setTimeout(() => document.getElementById("seating-designer")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
            }}
          />
        </section>

        <section id="seating-designer" className="scroll-mt-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm font-black">2. {form.kind === "custom" ? "Design your floor plan" : form.kind === "tables" ? "Your tables" : "Your rows and seats"}</p>
            {form.kind !== "custom" ? (
              <button type="button" onClick={openDesigner} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-black text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900">
                <PenTool className="h-4 w-4" /> Move things around in the designer
              </button>
            ) : null}
          </div>

          {form.kind === "custom" ? (
            <div className="mt-3">
              <LayoutEditor
                value={form}
                onChange={(next: CustomBuilderInput) => setForm(next)}
                currency={currency}
                onUploadBackground={uploadBackground}
              />
            </div>
          ) : form.kind === "tables" ? (
            <div className="mt-3 space-y-3">
              {form.zones.map((zone) => (
                <div key={zone.id} className="rounded-2xl border border-slate-200 p-4 dark:border-white/10" style={{ borderLeft: `6px solid ${zone.color}` }}>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <label className="block">
                      <span className={labelClass}>Group name</span>
                      <input className={inputClass} value={zone.name} maxLength={60} onChange={(e) => updateTableZone(zone.id, { name: e.target.value })} />
                    </label>
                    <NumberField label="How many tables" value={zone.tables} min={1} max={120} onChange={(v) => updateTableZone(zone.id, { tables: Math.round(v) })} />
                    <NumberField label="Seats per table" value={zone.seatsPerTable} min={1} max={20} onChange={(v) => updateTableZone(zone.id, { seatsPerTable: Math.round(v) })} />
                    <Choice
                      label="Table shape"
                      value={zone.shape}
                      options={[{ value: "round", label: "Round" }, { value: "long", label: "Long" }]}
                      onChange={(shape) => updateTableZone(zone.id, { shape })}
                    />
                    <Choice
                      label="Buyers book"
                      value={zone.bookWhole ? "whole" : "seat"}
                      options={[{ value: "whole", label: "Whole table" }, { value: "seat", label: "Single seats" }]}
                      onChange={(mode) =>
                        updateTableZone(zone.id, {
                          bookWhole: mode === "whole",
                          priceMode: mode === "seat" ? "seat" : zone.priceMode,
                        })
                      }
                    />
                    <NumberField
                      label={zone.priceMode === "table" ? "Price per table" : "Price per seat"}
                      value={zone.price}
                      min={0}
                      step={0.5}
                      suffix={currency}
                      onChange={(v) => updateTableZone(zone.id, { price: v })}
                    />
                    {zone.bookWhole ? (
                      <Choice
                        label="Price is for"
                        value={zone.priceMode}
                        options={[{ value: "table", label: "The table" }, { value: "seat", label: "Each seat" }]}
                        onChange={(priceMode) => updateTableZone(zone.id, { priceMode })}
                      />
                    ) : (
                      <div />
                    )}
                    <ColorPicker value={zone.color} onChange={(color) => updateTableZone(zone.id, { color })} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-slate-500 dark:text-white/60">
                    <span>
                      {zone.tables} × {zone.seatsPerTable} seats
                      {zone.bookWhole
                        ? ` · each table ${money(Math.round(zone.price * 100) * (zone.priceMode === "table" ? 1 : zone.seatsPerTable))}`
                        : ` · each seat ${money(Math.round(zone.price * 100))}`}
                    </span>
                    {form.zones.length > 1 ? (
                      <button
                        type="button"
                        onClick={() => setTables((input) => { input.zones = input.zones.filter((z) => z.id !== zone.id); })}
                        className="inline-flex items-center gap-1 font-bold text-rose-600 hover:text-rose-700"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Remove group
                      </button>
                    ) : null}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setTables((input) => {
                    input.zones.push({
                      id: newId(),
                      name: `Group ${input.zones.length + 1}`,
                      tables: 5,
                      seatsPerTable: 6,
                      shape: "round",
                      price: 100,
                      priceMode: "table",
                      bookWhole: true,
                      color: ZONE_COLORS[input.zones.length % ZONE_COLORS.length],
                    });
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-sm font-black text-slate-700 hover:border-cyan-400 hover:text-cyan-700 dark:border-white/20 dark:text-white/80"
              >
                <Plus className="h-4 w-4" /> Add another group of tables (e.g. VIP)
              </button>
            </div>
          ) : (
            <div className="mt-3 space-y-4">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                <label className="block">
                  <span className={labelClass}>First row</span>
                  <input className={inputClass} value={form.firstRow} maxLength={2} onChange={(e) => setTheatre((input) => { input.firstRow = e.target.value.toUpperCase(); })} />
                </label>
                <NumberField label="Number of rows" value={form.rows} min={1} max={40} onChange={(v) => setTheatre((input) => { input.rows = Math.round(v); })} />
                <NumberField
                  label={form.sections > 1 ? "Seats in each row (all sections)" : "Seats in each row"}
                  value={theatreSectionSeats(form).reduce((sum, n) => sum + n, 0)}
                  min={1}
                  max={LIMITS.maxSeatsPerRow * MAX_THEATRE_SECTIONS}
                  onChange={(v) => setTheatre((input) => {
                    // Changing the total spreads it evenly again.
                    input.seatsPerRow = Math.max(1, Math.round(v));
                    input.sectionSeats = splitSeats(input.seatsPerRow, input.sections);
                  })}
                />
                <label className="block">
                  <span className={labelClass}>Sections (aisles between)</span>
                  <select
                    className={inputClass}
                    value={form.sections}
                    onChange={(e) => setTheatre((input) => {
                      const total = theatreSectionSeats(input).reduce((sum, n) => sum + n, 0);
                      input.sections = Number(e.target.value);
                      input.sectionSeats = splitSeats(Math.max(total, input.sections), input.sections);
                      input.seatsPerRow = input.sectionSeats.reduce((sum, n) => sum + n, 0);
                    })}
                  >
                    {Array.from({ length: MAX_THEATRE_SECTIONS }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>{n === 1 ? "1 (no aisle)" : `${n} sections`}</option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block">
                <span className={labelClass}>Rows go up like stairs</span>
                <select
                  className={inputClass}
                  value={form.rise ?? 0}
                  onChange={(e) => setTheatre((input) => { input.rise = Number(e.target.value); })}
                >
                  <option value={0}>No, flat floor</option>
                  {[10, 15, 20, 30, 40, 50].map((cm) => (
                    <option key={cm} value={cm}>Yes, each row {cm} cm higher</option>
                  ))}
                </select>
              </label>
              {form.sections > 1 ? (
                <div className="rounded-2xl border border-slate-200 p-4 dark:border-white/10">
                  <p className="mb-3 text-xs font-black uppercase tracking-wide text-slate-500">Seats in a row in each section (left to right, as seen from the stage side)</p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {theatreSectionSeats(form).map((count, index) => (
                      <NumberField
                        key={index}
                        label={`Section ${index + 1}`}
                        value={count}
                        min={1}
                        max={LIMITS.maxSeatsPerRow}
                        onChange={(v) => setTheatre((input) => {
                          const seats = theatreSectionSeats(input);
                          seats[index] = Math.max(1, Math.min(LIMITS.maxSeatsPerRow, Math.round(v)));
                          input.sectionSeats = seats;
                          input.seatsPerRow = seats.reduce((sum, n) => sum + n, 0);
                        })}
                      />
                    ))}
                  </div>
                </div>
              ) : null}
              <div className="rounded-2xl border border-slate-200 p-4 dark:border-white/10" style={{ borderLeft: `6px solid ${form.defaultColor}` }}>
                <p className="mb-3 text-xs font-black uppercase tracking-wide text-slate-500">All other rows</p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <label className="block">
                    <span className={labelClass}>Name</span>
                    <input className={inputClass} value={form.defaultZoneName} maxLength={60} onChange={(e) => setTheatre((input) => { input.defaultZoneName = e.target.value; })} />
                  </label>
                  <NumberField label="Price per seat" value={form.defaultPrice} min={0} step={0.5} suffix={currency} onChange={(v) => setTheatre((input) => { input.defaultPrice = v; })} />
                  <ColorPicker value={form.defaultColor} onChange={(color) => setTheatre((input) => { input.defaultColor = color; })} />
                </div>
              </div>
              {form.zones.map((zone) => (
                <div key={zone.id} className="rounded-2xl border border-slate-200 p-4 dark:border-white/10" style={{ borderLeft: `6px solid ${zone.color}` }}>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                    <label className="block">
                      <span className={labelClass}>Name</span>
                      <input className={inputClass} value={zone.name} maxLength={60} onChange={(e) => updateTheatreZone(zone.id, { name: e.target.value })} />
                    </label>
                    <label className="block">
                      <span className={labelClass}>From row</span>
                      <input className={inputClass} value={zone.fromRow} maxLength={2} onChange={(e) => updateTheatreZone(zone.id, { fromRow: e.target.value.toUpperCase() })} />
                    </label>
                    <label className="block">
                      <span className={labelClass}>To row</span>
                      <input className={inputClass} value={zone.toRow} maxLength={2} onChange={(e) => updateTheatreZone(zone.id, { toRow: e.target.value.toUpperCase() })} />
                    </label>
                    <NumberField label="Price per seat" value={zone.price} min={0} step={0.5} suffix={currency} onChange={(v) => updateTheatreZone(zone.id, { price: v })} />
                    <ColorPicker value={zone.color} onChange={(color) => updateTheatreZone(zone.id, { color })} />
                  </div>
                  <button
                    type="button"
                    onClick={() => setTheatre((input) => { input.zones = input.zones.filter((z) => z.id !== zone.id); })}
                    className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-rose-600 hover:text-rose-700"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Remove price group
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setTheatre((input) => {
                    input.zones.push({
                      id: newId(),
                      name: input.zones.length ? `Group ${input.zones.length + 1}` : "VIP",
                      fromRow: input.firstRow || "A",
                      toRow: input.firstRow || "A",
                      price: input.defaultPrice * 2,
                      color: ZONE_COLORS[(input.zones.length + 2) % ZONE_COLORS.length],
                    });
                  })
                }
                className="inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-2.5 text-sm font-black text-slate-700 hover:border-cyan-400 hover:text-cyan-700 dark:border-white/20 dark:text-white/80"
              >
                <Plus className="h-4 w-4" /> Add a price group (e.g. VIP rows A to C)
              </button>
            </div>
          )}

          {form.kind !== "custom" ? (
          <div className="mt-5 flex flex-wrap items-end gap-3 border-t border-slate-200 pt-4 dark:border-white/10">
            <label className="flex h-11 items-center gap-2 text-sm font-bold">
              <input
                type="checkbox"
                className="h-5 w-5 accent-cyan-600"
                checked={form.stage}
                onChange={(e) => setForm((current) => ({ ...clone(current), stage: e.target.checked }))}
              />
              Show a stage at the top
            </label>
            {form.stage ? (
              <label className="block w-56">
                <span className={labelClass}>Stage name</span>
                <input
                  className={inputClass}
                  value={form.stageText}
                  maxLength={40}
                  onChange={(e) => setForm((current) => ({ ...clone(current), stageText: e.target.value }))}
                />
              </label>
            ) : null}
          </div>
          ) : null}
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-sm font-black">3. Preview, exactly as buyers will see it</p>
              <p className="mt-1 text-xs text-slate-500">Press 3D on the map to see the room look below.</p>
              {built ? (
                <p className="mt-1 text-sm text-slate-600 dark:text-white/60">
                  <Armchair className="mr-1 inline h-4 w-4" />
                  {built.totals.tables ? `${built.totals.tables} tables · ` : ""}
                  {built.totals.seats} seats · {money(built.totals.maxRevenue)} if everything sells
                </p>
              ) : (
                <p className="mt-1 text-sm font-bold text-rose-600">{error}</p>
              )}
            </div>
            <p className="text-xs text-slate-500">Tap tables or seats to try it.</p>
          </div>
          {previewPlan ? (
            <div className="mt-4">
              <CustomerHallMap
                plan={previewPlan}
                selectedSeatIds={previewSeats}
                onChange={setPreviewSeats}
                currency={currency}
                locale="en"
                eventContext={{ title: event.title, date: "Preview", time: "", location: "" }}
              />
            </div>
          ) : null}
        </section>

        <RoomLookPanel value={form.look} onChange={(look) => setForm((current) => ({ ...clone(current), look }))} />

        <section className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-slate-900">
          <label className="flex items-center gap-2 text-sm font-bold">
            <input type="checkbox" className="h-5 w-5 accent-cyan-600" checked={showOnPage} onChange={(e) => setShowOnPage(e.target.checked)} />
            Show this map to buyers on the event page
          </label>
          <div className="flex flex-wrap items-center gap-3">
          <SaveVenueButton
            eventId={eventId}
            form={form}
            seats={built?.totals.seats ?? 0}
            defaultName={event.title ?? ""}
            disabled={Boolean(error)}
          />
          <button
            type="button"
            onClick={() => void save()}
            disabled={saving || Boolean(error)}
            className="inline-flex items-center gap-2 rounded-xl bg-cyan-600 px-6 py-3 text-sm font-black text-white shadow hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? "Saving…" : hasSavedMap ? "Save and replace map" : "Save map"}
          </button>
          </div>
        </section>

        <div className="text-center">
          <button
            type="button"
            onClick={() => setShowSeatsIo((value) => !value)}
            className="text-xs font-bold text-slate-500 underline-offset-2 hover:underline"
          >
            {showSeatsIo ? "Hide Seats.io options" : "Advanced: use a Seats.io chart instead"}
          </button>
        </div>
      </div>
      {showSeatsIo ? <SeatsIoDashboard eventId={eventId} /> : null}
    </main>
  );
}
