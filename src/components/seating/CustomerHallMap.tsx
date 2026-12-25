"use client";
import { createPortal } from "react-dom";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useSearchParams } from "next/navigation";
import {
  Box,
  ArrowLeft,
  Calendar,
  MapPin,
  Maximize2,
  Minimize2,
  ShoppingCart,
  Ticket,
  X,
} from "lucide-react";
import { getSeatDensity } from "@/components/seating/layout-density";
import { fitMapLayout } from "@/components/seating/fit-map-layout";
import { seatCountText, seatingName, seatingText } from "@/lib/seating-copy";
import { ChairTop, TableGlyph, type GlyphShape } from "@/components/seating/TableGlyph";

function Loading3D() {
  const locale = useSearchParams().get("locale") === "ar" ? "ar" : "en";
  return (
    <div className="grid h-full place-items-center bg-[#0a0f1c] text-xs font-black uppercase tracking-widest text-cyan-200">
      {seatingText("Building the room in 3D…", locale)}
    </div>
  );
}

// three.js is only loaded when someone opens the 3D view.
/** Phones need to zoom in further to tap single seats in big halls. */
const MAX_ZOOM = 4;

const HallView3D = dynamic(() => import("@/components/seating/HallView3D"), {
  ssr: false,
  loading: () => <Loading3D />,
});

type CustomerHallMapProps = {
  plan: any;
  selectedSeatIds: string[];
  onChange: (ids: string[]) => void;
  currency: string;
  locale: string;
  eventContext: { title: string; date: string; time: string; location: string };
  startFullScreen?: boolean;
  /** Gets each chosen seat's checkout line (section, row, seat) and price. */
  onContinue?: (seats: Array<{ name: string; price: number; table?: string }>) => void;
  continueDisabled?: boolean;
  /**
   * Event page: show only a "Select your seats" card; the map opens full
   * screen when the buyer taps it.
   */
  launcher?: boolean;
  /** Buyers: the full map opens straight in 3D with no flat-map switch. */
  only3d?: boolean;
  /** Organizer dashboard: the picked seats are the blocked ones (no prices or checkout). */
  blockMode?: boolean;
};

type TableInfo = {
  number: number;
  shape: GlyphShape;
  whole: boolean;
  aspect: number;
  zone: string;
  high?: boolean;
};

function seatPrice(seat: any, row: any, section: any) {
  return seat.price ?? row.price ?? section.price ?? 0;
}

/** Seats another buyer is paying for are "Held" for a few minutes, not "Sold". */
function takenState(seats: Array<{ unavailable?: boolean; sold_ticket_id?: string | null; inventory_status?: string | null }>) {
  const taken = seats.filter((seat) => seat.unavailable);
  if (taken.some((seat) => seat.sold_ticket_id)) return "Sold";
  return taken.some((seat) => seat.inventory_status === "blocked") ? "Unavailable" : "Held";
}

export function CustomerHallMap({
  plan,
  selectedSeatIds,
  onChange,
  currency,
  locale,
  eventContext,
  startFullScreen = false,
  onContinue,
  continueDisabled = false,
  launcher = false,
  only3d = false,
  blockMode = false,
}: CustomerHallMapProps) {
  const t = (text: string) => seatingText(text, locale);
  const nameOf = (name: string) => seatingName(name, locale);
  const comma = locale === "ar" ? "،" : ",";
  const mapAreaRef = useRef<HTMLDivElement>(null);
  const [portalReady, setPortalReady] = useState(false);
  useEffect(() => setPortalReady(true), []);
  /** Where to show the seat tooltip: just above the seat, inside the map area. */
  const tipAt = (el: Element) => {
    const area = mapAreaRef.current?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return area ? { x: box.left + box.width / 2 - area.left, y: box.top - area.top } : undefined;
  };
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const aspect = 16 / 9;
  const [hoveredSeat, setHoveredSeat] = useState<any>(null);
  // In 3D the info card sits next to the pointer (or the tapped table), kept inside the map.
  const cardRef = useRef<HTMLDivElement>(null);
  const [fullScreen, setFullScreen] = useState(startFullScreen);
  const [compactViewport, setCompactViewport] = useState(false);
  const [view3d, setView3d] = useState(only3d);
  useLayoutEffect(() => {
    const card = cardRef.current;
    const at = hoveredSeat?.at3d;
    const box = card?.offsetParent?.getBoundingClientRect();
    if (!card) return;
    if (!at || !box || !view3d) {
      card.style.left = "";
      card.style.top = "";
      return;
    }
    const gap = 16;
    const w = card.offsetWidth;
    const h = card.offsetHeight;
    let left = at.x - box.left + gap;
    if (left + w > box.width - 8) left = at.x - box.left - gap - w;
    let top = at.y - box.top - h - gap;
    if (top < 8) top = at.y - box.top + gap;
    card.style.left = `${Math.max(8, Math.min(box.width - w - 8, left))}px`;
    card.style.top = `${Math.max(8, Math.min(box.height - h - 8, top))}px`;
  }, [hoveredSeat, view3d]);
  // 3D only, unless this device cannot draw it.
  const [no3d, setNo3d] = useState(false);
  const lock3d = only3d && !no3d;
  // Free layouts (seating map maker) keep exact positions and can have floors.
  const floors: Array<{ id: string; name: string; background: string | null }> =
    Array.isArray(plan.metadata?.floors) ? plan.metadata.floors : [];
  const fixedLayout = Boolean(plan.metadata?.fixed);
  const [floorId, setFloorId] = useState<string | null>(floors[0]?.id ?? null);
  const activeFloor = floors.find((floor) => floor.id === floorId) ?? floors[0];
  const backgroundUrl: string | null = activeFloor?.background ?? plan.floor_plan_url ?? null;
  const hasImageFloorPlan = Boolean(
    backgroundUrl && !/\.pdf(?:$|[?#])/i.test(backgroundUrl),
  );
  const drag = useRef<{
    x: number;
    y: number;
    panX: number;
    panY: number;
    moved?: boolean;
  } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);
  // Set after a drag or pinch, so lifting the finger does not also pick a seat.
  const suppressClick = useRef(false);
  const allSeats = useMemo(
    () =>
      plan.sections.flatMap((section: any) =>
        section.rows.flatMap((row: any) =>
          row.seats.map((seat: any) => ({
            seat,
            row,
            section,
            price: seatPrice(seat, row, section),
            color: seat.color ?? row.color ?? section.color ?? "#22d3ee",
          })),
        ),
      ),
    [plan],
  );
  const selected = allSeats.filter((item: any) =>
    selectedSeatIds.includes(item.seat.id),
  );
  const activeFloorId = activeFloor?.id ?? null;
  const fittedLayout = useMemo(() => {
    const sectionFloor: Record<string, string> = plan.metadata?.sectionFloor ?? {};
    const firstFloor = floors[0]?.id;
    const onFloor = (floor?: string) =>
      floors.length < 2 || (floor ?? firstFloor) === activeFloorId;
    const sections = plan.sections.filter((section: any) => onFloor(sectionFloor[section.name]));
    const labels = (plan.metadata?.labels ?? []).filter((label: any) => onFloor(label.floor))
      .map((label: any) => ({ ...label, text: seatingName(label.text, locale) }));
    if (fixedLayout) return { sections, labels };
    return fitMapLayout({ ...plan, sections, metadata: { ...(plan.metadata ?? {}), labels } }, 10);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, activeFloorId, fixedLayout, locale]);
  // Tables made by the seating map maker: section name -> table details.
  const tables: Record<string, TableInfo> = plan.metadata?.tables ?? {};
  const hasTables = Object.keys(tables).length > 0;
  // Theatre rows only, tables only, or both.
  const tableSectionCount = plan.sections.filter((section: any) => tables[section.name]).length;
  const seatWord = !tableSectionCount ? "seats" : tableSectionCount === plan.sections.length ? "table" : "table or seats";
  const seatWordAr = !tableSectionCount ? "مقاعدك" : tableSectionCount === plan.sections.length ? "طاولتك" : "طاولتك أو مقاعدك";
  const tableSeatIds = (section: any): string[] =>
    section.rows.flatMap((row: any) => row.seats.map((seat: any) => seat.id));
  const tableTotal = (section: any) =>
    section.rows.reduce(
      (sum: number, row: any) =>
        sum + row.seats.reduce((s: number, seat: any) => s + seatPrice(seat, row, section), 0),
      0,
    );
  const legend = (
    hasTables
      ? Array.from(
          new Map(
            plan.sections
              .filter((section: any) => tables[section.name])
              .map((section: any) => {
                const info = tables[section.name];
                const firstSeat = section.rows[0]?.seats[0];
                const price = info.whole
                  ? tableTotal(section)
                  : firstSeat
                    ? seatPrice(firstSeat, section.rows[0], section)
                    : 0;
                const color = firstSeat?.color ?? section.color ?? "#22d3ee";
                return [
                  `${color}-${price}-${info.whole}`,
                  { color, price, label: `${nameOf(info.zone)} · ${t(info.whole ? "table" : "seat")}` },
                ];
              }),
          ).values(),
        )
      : Array.from(
          new Map(
            allSeats.map((item: any) => [`${item.color}-${item.price}`, item]),
          ).values(),
        )
  ).slice(0, 10) as any[];
  // Seat prices are stored in hundredths, like ticket prices.
  const money = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      maximumFractionDigits: 3,
    }).format((value ?? 0) / 100);
  const toggle = (id: string) =>
    onChange(
      selectedSeatIds.includes(id)
        ? selectedSeatIds.filter((seatId) => seatId !== id)
        : [...selectedSeatIds, id],
    );
  const toggleTable = (section: any) => {
    const ids = tableSeatIds(section);
    const allSelected = ids.every((id) => selectedSeatIds.includes(id));
    onChange(
      allSelected
        ? selectedSeatIds.filter((id) => !ids.includes(id))
        : Array.from(new Set([...selectedSeatIds, ...ids])),
    );
  };
  // Taps and hovers coming from the 3D view.
  const pickFrom3d = (sectionId: string, seatId: string | null, at?: { x: number; y: number }) => {
    const section = plan.sections.find((item: any) => item.id === sectionId);
    if (!section) return;
    const info = tables[section.name];
    if (info?.whole) toggleTable(section);
    else if (seatId) toggle(seatId);
    // Phones have no hover: show what was just picked.
    hoverFrom3d(sectionId, seatId, at);
  };
  const hoverFrom3d = (sectionId: string | null, seatId: string | null, at?: { x: number; y: number }) => {
    const section = sectionId ? plan.sections.find((item: any) => item.id === sectionId) : null;
    if (!section) return setHoveredSeat(null);
    const info = tables[section.name];
    const items = allSeats.filter((item: any) => item.section.id === section.id);
    const item: any = seatId ? items.find((entry: any) => entry.seat.id === seatId) : null;
    const anyOff = items.some((entry: any) => entry.seat.unavailable);
    if (info) {
      setHoveredSeat({
        table: true,
        tier: info.zone,
        section: section.name,
        whole: info.whole || !item,
        seats: items.length,
        seat: item?.seat.label,
        wheelchair: Boolean(item?.seat.accessible),
        price: info.whole ? tableTotal(section) : item?.price ?? items[0]?.price ?? 0,
        state: info.whole ? (anyOff ? takenState(items.map((entry: any) => entry.seat)) : "Available") : item?.seat.unavailable ? takenState([item.seat]) : "Available",
        at3d: at ?? null,
      });
      return;
    }
    if (!item) return setHoveredSeat(null);
    setHoveredSeat({
      tier: item.seat.category ?? item.row.label,
      section: section.name,
      row: item.row.label,
      seat: item.seat.label,
      price: item.price,
      state: item.seat.unavailable ? takenState([item.seat]) : "Available",
      at3d: at ?? null,
    });
  };
  const selectedGroups = (() => {
    const groups: Array<{ key: string; title: string; price: number; ids: string[] }> = [];
    for (const item of selected as any[]) {
      const info = tables[item.section.name];
      if (info?.whole) {
        const existing = groups.find((group) => group.key === item.section.id);
        if (existing) {
          existing.price += item.price;
          existing.ids.push(item.seat.id);
        } else {
          groups.push({ key: item.section.id, title: item.section.name, price: item.price, ids: [item.seat.id] });
        }
      } else {
        groups.push({
          key: item.seat.id,
          title: info
            ? `${nameOf(item.section.name)} · ${t("Seat")} ${item.seat.label}`
            : `${nameOf(item.section.name)} · ${item.row.label}-${item.seat.label}`,
          price: item.price,
          ids: [item.seat.id],
        });
      }
    }
    return groups.map((group) =>
      tables[group.title] ? { ...group, title: `${nameOf(group.title)} · ${seatCountText(group.ids.length, locale)}` } : group,
    );
  })();

  useEffect(() => {
    if (!fullScreen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [fullScreen]);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 640px)");
    const update = () => setCompactViewport(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  const seatTotal = selected.reduce((sum: number, item: any) => sum + item.price, 0);
  const continueWithSeats = () =>
    onContinue?.(
      selected.map((item: any) => {
        const table = tables[item.section.name];
        return {
          name: table
            ? `Table ${table.number}, Seat ${item.seat.label}`
            : `${item.section.name}, Row ${item.row.label}, Seat ${item.seat.label}`,
          price: item.price,
          // A table sold whole shows as one line at checkout.
          ...(table?.whole ? { table: `Table ${table.number}` } : {}),
        };
      }),
    );
  if (launcher && !fullScreen) {
    const ar = locale === "ar";
    return (
      <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-4 text-slate-900 dark:text-white shadow-sm">
        <div className="flex flex-wrap gap-1.5">
          {legend.map((item: any) => (
            <span key={`${item.color}-${item.price}-${item.label ?? ""}`} className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-slate-50 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: item.color }} />
              {item.label ? `${item.label} · ` : ""}{money(item.price)}
            </span>
          ))}
        </div>
        {selected.length ? (
          <div className="mt-4 space-y-2">
            {selectedGroups.map((item) => (
              <div key={item.key} className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 px-3 py-2">
                <div>
                  <p className="text-xs font-bold">{item.title}</p>
                  <p className="text-[11px] font-bold text-violet-700">{money(item.price)}</p>
                </div>
                <button type="button" onClick={() => onChange(selectedSeatIds.filter((id) => !item.ids.includes(id)))} className="text-slate-400 hover:text-slate-900" aria-label={`${t("Remove")} ${item.title}`}>
                  <X className="h-4 w-4" />
                </button>
              </div>
            ))}
            <div className="flex items-center justify-between px-1 pt-1 text-sm">
              <span className="text-slate-500">{ar ? "المجموع" : "Total"}</span>
              <strong>{money(seatTotal)}</strong>
            </div>
          </div>
        ) : null}
        <button
          type="button"
          onClick={() => setFullScreen(true)}
          className="mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-violet-600 px-5 py-3.5 text-sm font-black text-white shadow-lg shadow-violet-600/20 transition hover:bg-violet-700"
        >
          <Ticket className="h-4 w-4" />
          {selected.length
            ? (ar ? `تغيير ${seatWordAr}` : `Change your ${seatWord}`)
            : (ar ? `اختر ${seatWordAr}` : `Select your ${seatWord}`)}
        </button>
        {selected.length && onContinue ? (
          <button
            type="button"
            disabled={continueDisabled}
            onClick={continueWithSeats}
            className="mt-2 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-5 py-3 text-sm font-black text-slate-900 dark:text-white hover:bg-slate-50 dark:hover:bg-white/10 disabled:opacity-60"
          >
            {ar ? "متابعة" : "Continue"}
          </button>
        ) : null}
      </div>
    );
  }

  const mapView = (
    <div className={fullScreen ? "fixed inset-0 z-[1000] overflow-hidden bg-[#eef1f6] dark:bg-[#0b1220] text-slate-900 dark:text-white" : "@container overflow-hidden rounded-3xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xl"}>
      <div className={fullScreen && blockMode ? "hidden" : fullScreen ? "fixed left-1/2 top-3 z-[70] flex w-[min(1100px,calc(100%-1.5rem))] -translate-x-1/2 flex-nowrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 px-3 py-2.5 shadow-xl backdrop-blur sm:top-5 sm:px-6" : "flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 px-5 py-4"}>
        <div className="flex min-w-0 items-start gap-3">
          <button type="button" onClick={() => fullScreen && setFullScreen(false)} aria-label={t(fullScreen ? "Close full seat map" : "Event details")} className="grid h-9 w-9 place-items-center rounded-full bg-slate-100 hover:bg-slate-200">
            <ArrowLeft className="h-4 w-4 rtl:rotate-180" />
          </button>
          <div className="min-w-0">
            <p className="truncate font-black">{eventContext.title}</p>
            <div className={`mt-1 flex gap-3 text-[11px] text-slate-500 ${blockMode ? "hidden" : ""} ${fullScreen ? "flex-nowrap overflow-hidden" : "flex-wrap"}`}>
              <span className="flex min-w-0 items-center gap-1 whitespace-nowrap">
                <Calendar className="h-3 w-3" />
                {eventContext.date} · {eventContext.time}
              </span>
              <span className={`items-center gap-1 ${fullScreen ? "hidden sm:flex" : "flex"}`}>
                <MapPin className="h-3 w-3" />
                {eventContext.location}
              </span>
            </div>
          </div>
        </div>
        <div className="relative z-50 flex shrink-0 items-center gap-2">
          <span className={`${fullScreen ? "hidden sm:inline-block" : ""} whitespace-nowrap rounded-full bg-cyan-50 px-3 py-2 text-xs font-black text-cyan-800`}>{selectedSeatIds.length} {blockMode ? "blocked" : t("selected")}</span>
          <button
            type="button"
            onClick={() => setFullScreen((value) => !value)}
            className="inline-flex h-10 items-center gap-2 rounded-full border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 text-xs font-black shadow hover:bg-slate-50 dark:hover:bg-white/10"
            aria-label={t(fullScreen ? "Exit full seat map" : "Open full seat map")}
            title={t(fullScreen ? "Exit full screen" : "Open full map")}
          >
            {fullScreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
            <span className={fullScreen ? "hidden sm:inline" : ""}>{t(fullScreen ? "Exit full map" : "Open full map")}</span>
          </button>
        </div>
      </div>
      <div className={fullScreen ? "fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] top-0 overflow-hidden sm:bottom-[calc(5rem+env(safe-area-inset-bottom))]" : "grid @3xl:grid-cols-[minmax(0,1fr)_280px]"}>
        {/* Full map: this wrapper must fill the screen or the map gets no height. */}
        <div className={fullScreen ? "h-full min-w-0" : "min-w-0"}>
          <div
            ref={mapAreaRef}
            className={fullScreen ? `relative h-full cursor-grab touch-none overflow-hidden ${view3d ? "bg-[#0a0f1c]" : "bg-[#eef1f6] dark:bg-[#0b1220]"} active:cursor-grabbing` : "relative min-h-[420px] cursor-grab touch-none overflow-hidden bg-slate-50 active:cursor-grabbing sm:min-h-[520px] lg:min-h-[640px]"}
            onPointerDown={(event) => {
              if (view3d) return;
              const target = event.target as HTMLElement;
              // Zoom buttons, floor tabs and other controls keep working normally.
              suppressClick.current = false;
              if (target.closest("button") && !target.closest("[data-seat-id],[data-table]")) return;
              pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
              if (pointers.current.size === 2) {
                const [a, b] = Array.from(pointers.current.values());
                pinch.current = {
                  distance: Math.hypot(a.x - b.x, a.y - b.y),
                  zoom,
                };
                drag.current = null;
                suppressClick.current = true;
                return;
              }
              // Drags may start on a seat too: a seat is only picked if the finger did not move.
              drag.current = {
                x: event.clientX,
                y: event.clientY,
                panX: pan.x,
                panY: pan.y,
                moved: false,
              };
              if (!target.closest("button")) event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onClickCapture={(event) => {
              if (!suppressClick.current) return;
              // Only swallow the tap that ends a drag on a seat; controls always work.
              if (!(event.target as HTMLElement).closest("[data-seat-id],[data-table]")) return;
              suppressClick.current = false;
              event.preventDefault();
              event.stopPropagation();
            }}
            onPointerMove={(event) => {
              if (pointers.current.has(event.pointerId)) {
                pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
              }
              if (pinch.current && pointers.current.size >= 2) {
                const [a, b] = Array.from(pointers.current.values());
                const distance = Math.hypot(a.x - b.x, a.y - b.y);
                setZoom(Math.max(1, Math.min(MAX_ZOOM, pinch.current.zoom * (distance / Math.max(1, pinch.current.distance)))));
                return;
              }
              if (!drag.current) return;
              if (!drag.current.moved) {
                if (Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) < 8) return;
                drag.current.moved = true;
                suppressClick.current = true;
              }
              setPan({
                x: drag.current.panX + event.clientX - drag.current.x,
                y: drag.current.panY + event.clientY - drag.current.y,
              });
            }}
            onPointerUp={(event) => {
              pointers.current.delete(event.pointerId);
              if (pointers.current.size < 2) pinch.current = null;
              drag.current = null;
            }}
            onPointerCancel={(event) => {
              pointers.current.delete(event.pointerId);
              pinch.current = null;
              drag.current = null;
            }}
          >
            {floors.length > 1 ? (
              <div className={`absolute left-3 z-[60] flex max-w-[80%] flex-wrap gap-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 p-1 shadow-lg ${fullScreen ? "top-[5.5rem] sm:top-28" : "top-3"}`}>
                {floors.map((floor) => (
                  <button
                    key={floor.id}
                    type="button"
                    onClick={() => { setFloorId(floor.id); setZoom(1); setPan({ x: 0, y: 0 }); }}
                    className={`rounded-full px-3 py-1.5 text-xs font-black ${floor.id === activeFloor?.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"}`}
                  >
                    {nameOf(floor.name)}
                  </button>
                ))}
              </div>
            ) : null}
            <div className={`${lock3d ? "hidden" : "flex"} absolute right-3 z-[60] rounded-full border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 p-1 shadow-lg ${fullScreen ? "top-[5.5rem] sm:top-28" : "top-3"}`}>
              <button
                type="button"
                onClick={() => { setView3d(false); setHoveredSeat(null); }}
                className={`rounded-full px-3 py-1.5 text-xs font-black ${!view3d ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"}`}
              >
                {t("Map")}
              </button>
              <button
                type="button"
                onClick={() => { setView3d(true); setHoveredSeat(null); }}
                className={`inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black ${view3d ? "bg-cyan-500 text-slate-950" : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/10"}`}
                aria-label={t("Show the room in 3D")}
              >
                <Box className="h-3.5 w-3.5" /> {t("3D")}
              </button>
            </div>
            {view3d ? (
              // Full map: the 3D room starts below the event card and Map/3D switch.
              <div className={fullScreen ? `absolute inset-x-0 bottom-0 ${lock3d && floors.length <= 1 ? "top-[5.25rem] sm:top-[6.5rem]" : "top-[8.25rem] sm:top-[9.5rem]"}` : "absolute inset-0"}>
                <HallView3D
                  sections={fittedLayout.sections}
                  labels={fittedLayout.labels}
                  tables={tables}
                  rises={plan.metadata?.sectionRise ?? null}
                  seatStyles={plan.metadata?.seatStyle ?? null}
                  look={plan.metadata?.builder?.look ?? null}
                  backgroundUrl={hasImageFloorPlan ? backgroundUrl : null}
                  selectedSeatIds={selectedSeatIds}
                  onPick={pickFrom3d}
                  onHover={hoverFrom3d}
                  onUnsupported={() => { setNo3d(true); setView3d(false); }}
                  blockMode={blockMode}
                  compact={compactViewport}
                  locale={locale}
                />
              </div>
            ) : null}
            <div className={view3d ? "hidden" : "absolute right-4 top-1/2 z-[60] flex -translate-y-1/2 flex-col gap-3"}>
              <button type="button" onClick={() => setZoom((value) => Math.min(MAX_ZOOM, value + 0.4))} className="grid h-12 w-12 place-items-center rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-2xl font-light text-slate-950 dark:text-white shadow-lg hover:bg-slate-50 dark:hover:bg-white/10" aria-label={t("Zoom in")} title={t("Zoom in")}>+</button>
              <button type="button" onClick={() => setZoom((value) => Math.max(1, value - 0.4))} className="grid h-12 w-12 place-items-center rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 text-2xl font-light text-slate-950 dark:text-white shadow-lg hover:bg-slate-50 dark:hover:bg-white/10" aria-label={t("Zoom out")} title={t("Zoom out")}>−</button>
              <button type="button" onClick={() => { setZoom(1); setPan({ x: 0, y: 0 }); }} className="h-9 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 text-[10px] font-black text-slate-950 dark:text-white shadow-lg hover:bg-slate-50 dark:hover:bg-white/10" aria-label={t("Fit map to view")} title={t("Fit map to view")}>{t("Fit")}</button>
            </div>
            <div className={view3d ? "hidden" : fullScreen ? "absolute inset-0 grid place-items-center px-3 pb-20 pt-36 sm:px-16 sm:pb-24 sm:pt-40" : "absolute inset-0 grid place-items-center p-3 sm:p-5"}
              style={fullScreen ? { containerType: "size" } : undefined}
            >
              <div
                className={`relative max-h-full max-w-full origin-center transition-transform duration-100 ${fullScreen && !hasImageFloorPlan ? "" : "overflow-hidden rounded-2xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 shadow-sm"}`}
                style={{
                  aspectRatio: compactViewport && !fixedLayout ? 0.78 : aspect,
                  // Full map: as big as fits the screen, keeping the room's shape.
                  width: compactViewport && !fixedLayout ? "auto" : fullScreen ? `min(100cqw, ${(aspect * 100).toFixed(2)}cqh)` : "100%",
                  height: compactViewport && !fixedLayout ? "100%" : "auto",
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                }}
              >
                <div
                  className={`pointer-events-none absolute inset-0 bg-center bg-no-repeat ${hasImageFloorPlan ? (fullScreen ? "" : "bg-white dark:bg-slate-900") : "seatmap-floor"}`}
                  style={
                    hasImageFloorPlan
                      ? {
                          backgroundImage: `url(${backgroundUrl})`,
                          backgroundSize: "contain",
                        }
                      : undefined
                  }
                />
                {fittedLayout.labels.map((label: any) => (
                  <MapLabel key={label.id} label={label} />
                ))}
                {fittedLayout.sections.map((section: any) => {
                  const tableInfo = tables[section.name];
                  if (tableInfo) {
                    const seatsAtTable = section.rows.flatMap((row: any) =>
                      row.seats.map((seat: any) => ({ seat, row })),
                    );
                    const count = seatsAtTable.length;
                    const anyUnavailable = seatsAtTable.some((item: any) => item.seat.unavailable);
                    const allSold = count > 0 && seatsAtTable.every((item: any) => item.seat.unavailable);
                    const pickedCount = seatsAtTable.filter((item: any) => selectedSeatIds.includes(item.seat.id)).length;
                    const tableSelected = count > 0 && pickedCount === count;
                    const wholeBlocked = tableInfo.whole && anyUnavailable;
                    const color = seatsAtTable[0]?.seat.color ?? section.color ?? "#22d3ee";
                    const total = tableTotal(section);
                    const tableState = allSold || wholeBlocked ? takenState(seatsAtTable.map((item: any) => item.seat)) : "Available";
                    const showTable = () =>
                      setHoveredSeat({
                        table: true,
                        tier: tableInfo.zone,
                        section: section.name,
                        whole: tableInfo.whole,
                        seats: count,
                        price: tableInfo.whole ? total : seatPrice(seatsAtTable[0]?.seat ?? {}, seatsAtTable[0]?.row ?? {}, section),
                        state: tableState,
                      });
                    const seatById = new Map(seatsAtTable.map((item: any) => [item.seat.id, item]));
                    return (
                      <div
                        key={section.id}
                        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
                        style={{
                          left: `${section.x}%`,
                          top: `${section.y}%`,
                          width: `${section.width ?? 10}%`,
                          height: `${section.height ?? 10}%`,
                          containerType: "size",
                        }}
                      >
                        <TableGlyph
                          shape={tableInfo.shape}
                          aspect={tableInfo.aspect || 1}
                          rotation={section.rotation ?? 0}
                          number={tableInfo.number}
                          high={Boolean(tableInfo.high)}
                          color={color}
                          selected={tableSelected}
                          soldOut={allSold || wholeBlocked}
                          // Customers see a table they can't buy in red; organizers see the tables they closed in red.
                          closed={blockMode ? tableSelected : allSold || wholeBlocked}
                          tableLabel={nameOf(section.name)}
                          locale={locale}
                          onTable={tableInfo.whole && !wholeBlocked ? () => { showTable(); toggleTable(section); } : undefined}
                          onHoverTable={showTable}
                          onLeave={() => setHoveredSeat(null)}
                          onHoverSeat={(id) => {
                            const item: any = seatById.get(id);
                            if (!item) return;
                            if (tableInfo.whole) return showTable();
                            setHoveredSeat({
                              table: true,
                              tier: tableInfo.zone,
                              section: section.name,
                              seat: item.seat.label,
                              wheelchair: Boolean(item.seat.accessible),
                              price: seatPrice(item.seat, item.row, section),
                              state: item.seat.unavailable ? takenState([item.seat]) : "Available",
                            });
                          }}
                          onSeat={(id) => {
                            if (tableInfo.whole) {
                              showTable();
                              toggleTable(section);
                            } else {
                              toggle(id);
                            }
                          }}
                          seats={seatsAtTable.map(({ seat }: any) => ({
                            key: seat.id,
                            label: seat.label,
                            x: seat.x ?? 50,
                            y: seat.y ?? 50,
                            wheelchair: Boolean(seat.accessible),
                            state: seat.unavailable || wholeBlocked
                              ? blockMode ? "off" : "closed"
                              : selectedSeatIds.includes(seat.id) ? (blockMode ? "closed" : "active") : "free",
                          }))}
                        />
                      </div>
                    );
                  }
                  const density = getSeatDensity(section.rows ?? []);
                  return (
                    <div
                      key={section.id}
                      className="pointer-events-none absolute"
                      style={{
                        left: `${section.x}%`,
                        top: `${section.y}%`,
                        width: `${section.width ?? 30}%`,
                        height: `${section.height ?? 20}%`,
                        containerType: "size",
                        transform: `translate(-50%,-50%) rotate(${section.rotation ?? 0}deg)`,
                      }}
                    >
                    {fullScreen ? (
                      // Outlined section shape, a little larger than its seats.
                      <div
                        className={`absolute -inset-x-[3%] -inset-y-[5%] rounded-xl border-[1.5px] shadow-sm ${hasImageFloorPlan ? "bg-white/10" : "bg-white/75 dark:bg-white/5"}`}
                        style={{ borderColor: `${section.color ?? "#7c3aed"}99` }}
                      />
                    ) : null}
                    <div
                      className={fullScreen ? "absolute left-1/2 top-0 whitespace-nowrap rounded-full bg-white dark:bg-slate-900 px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wide shadow-sm" : "absolute left-1/2 top-0 whitespace-nowrap rounded bg-black/75 px-2 py-0.5 text-[8px] font-black uppercase"}
                      // Keep the name the same size when zoomed in, so it never covers the seats.
                      style={{
                        color: section.color,
                        transform: `translate(-50%, ${fullScreen ? "-130%" : "-100%"}) scale(${1 / zoom})`,
                        transformOrigin: "50% 100%",
                      }}
                    >
                      {nameOf(section.name)}
                      {fullScreen && plan.metadata?.sectionRise?.[section.name]?.rise ? (
                        <span className="ms-1 text-slate-400" title={t("Rows go up like stairs")}>· {t("raised rows")}</span>
                      ) : null}
                    </div>
                    {section.rows.flatMap((row: any, rowIndex: number) =>
                      row.seats.map((seat: any, seatIndex: number) => {
                        const active = selectedSeatIds.includes(seat.id);
                        const color =
                          seat.color ?? row.color ?? section.color ?? "#22d3ee";
                        const sold = Boolean(seat.sold_ticket_id);
                        const blocked = seat.inventory_status === "blocked";
                        const held =
                          !sold &&
                          (Array.isArray(seat.seat_holds) ? seat.seat_holds : seat.seat_holds ? [seat.seat_holds] : []).some(
                            (hold: any) =>
                              hold.status === "pending" &&
                              new Date(hold.expires_at).getTime() > Date.now(),
                          );
                        return (
                          <button
                            type="button"
                            key={seat.id}
                            data-seat-id={seat.id}
                            disabled={seat.unavailable}
                            onMouseEnter={(event) =>
                              setHoveredSeat({
                                pos: tipAt(event.currentTarget),
                                tier: seat.category ?? row.label,
                                section: section.name,
                                row: row.label,
                                seat: seat.label,
                                price: seatPrice(seat, row, section),
                                state: sold
                                  ? "Sold"
                                  : held
                                    ? "Held"
                                    : blocked
                                      ? "Unavailable"
                                      : "Available",
                              })
                            }
                            onMouseLeave={() => setHoveredSeat(null)}
                            onClick={(event) => {
                              setHoveredSeat({
                                pos: tipAt(event.currentTarget),
                                tier: seat.category ?? row.label,
                                section: section.name,
                                row: row.label,
                                seat: seat.label,
                                price: seatPrice(seat, row, section),
                                state: sold ? "Sold" : held ? "Held" : blocked ? "Unavailable" : "Available",
                              });
                              toggle(seat.id);
                            }}
                            className={`pointer-events-auto absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-[28%] transition hover:z-20 hover:scale-[1.6] ${seat.unavailable ? "cursor-not-allowed" : active && !blockMode ? "z-10 ring-2 ring-cyan-400" : ""}`}
                            style={{
                              width: density.dotSize,
                              height: density.dotSize,
                              left: `${seat.x ?? ((seatIndex + 1) / (row.seats.length + 1)) * 100}%`,
                              top: `${seat.y ?? ((rowIndex + 1) / (section.rows.length + 1)) * 100}%`,
                            }}
                          >
                            <ChairTop
                              color={color}
                              state={
                                blockMode
                                  ? seat.unavailable ? "off" : active ? "closed" : "free"
                                  : seat.unavailable ? "closed" : active ? "active" : "free"
                              }
                            />
                            <span className="sr-only">{t("Seat")} {seat.label}</span>
                          </button>
                        );
                      }),
                    )}
                    </div>
                  );
                })}
              </div>
            </div>
            {hoveredSeat ? (
              <div
                ref={cardRef}
                className={`pointer-events-none absolute z-40 rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-4 py-3 text-xs shadow-xl ${(hoveredSeat.pos && !view3d) || (view3d && hoveredSeat.at3d) ? "" : `${view3d ? (fullScreen ? (lock3d && floors.length <= 1 ? "top-[6.25rem] sm:top-[7.5rem]" : "top-[9.25rem] sm:top-[10.5rem]") : "top-14") : "bottom-4"} left-1/2 -translate-x-1/2`}`}
                style={hoveredSeat.pos && !view3d ? { left: hoveredSeat.pos.x, top: hoveredSeat.pos.y, transform: "translate(-50%, calc(-100% - 10px))" } : undefined}
              >
                <p className="font-black">
                  {nameOf(hoveredSeat.tier)} · {nameOf(hoveredSeat.section)}
                </p>
                <p className="mt-1 text-slate-500">
                  {hoveredSeat.wheelchair ? `♿ ${t("Wheelchair space")} · ` : ""}
                  {hoveredSeat.table
                    ? hoveredSeat.whole
                      ? `${t("Whole table")} · ${seatCountText(hoveredSeat.seats, locale)}`
                      : `${t("Seat")} ${hoveredSeat.seat}`
                    : `${t("Row")} ${hoveredSeat.row}${comma} ${t("Seat")} ${hoveredSeat.seat} · ${t("All ages unless organizer states otherwise")}`}
                </p>
                <p className="mt-1 font-black text-cyan-700">
                  {hoveredSeat.state === "Available"
                    ? money(hoveredSeat.price)
                    : t(hoveredSeat.state)}
                </p>
              </div>
            ) : null}
          </div>
          <div className={fullScreen ? `pointer-events-none absolute inset-x-0 bottom-3 z-[60] flex flex-wrap justify-center gap-2 px-3 sm:bottom-5 ${view3d ? "hidden" : ""}` : "flex flex-wrap justify-center gap-2 border-t border-slate-200 dark:border-white/10 p-3"}>
            {legend.map((item: any) => (
              <div
                key={`${item.color}-${item.price}-${item.label ?? ""}`}
                className={fullScreen ? "pointer-events-auto flex items-center gap-2 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 shadow-md" : "flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-3 py-1.5 text-[10px] font-bold text-slate-600 dark:text-slate-300"}
              >
                <span
                  className="h-3 w-3 rounded-full"
                  style={{ backgroundColor: item.color }}
                />
                {item.label ? `${item.label} ` : ""}
                {money(item.price)}
              </div>
            ))}
            <div className={fullScreen ? "pointer-events-auto flex items-center gap-2 rounded-full border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-500 shadow-md" : "flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/10 px-3 py-1.5 text-[10px] text-slate-600 dark:text-slate-300"}>
              <span className={`h-3 w-3 rounded-full ${blockMode ? "bg-slate-400" : "bg-red-600"}`} />
              {blockMode ? "Sold" : t("Not available")}
            </div>
            <div className={fullScreen ? "hidden" : "flex items-center gap-1.5 rounded-full border border-slate-200 dark:border-white/10 px-3 py-1.5 text-[10px] text-slate-600 dark:text-slate-300"}>
              <span className={`h-3 w-3 rounded-full ${blockMode ? "bg-red-600" : "bg-white dark:bg-slate-900 ring-2 ring-cyan-500"}`} />
              {blockMode ? "Closed" : t("Selected")}
            </div>
          </div>
        </div>
        <aside className={fullScreen ? "hidden" : "border-t border-slate-200 dark:border-white/10 bg-slate-50 p-4 @3xl:border-l @3xl:border-t-0"}>
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-cyan-300" />
            <h5 className="font-black">{blockMode ? "Blocked" : t(hasTables ? "Your table" : "Your seats")}</h5>
          </div>
          {selected.length ? (
            <div className="mt-4 space-y-2">
              {selectedGroups.map((item) => (
                <div
                  key={item.key}
                  className="flex items-center justify-between rounded-xl border border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 p-2.5"
                >
                  <div>
                    <p className="text-xs font-bold">{item.title}</p>
                    <p className="mt-1 text-[10px] text-cyan-700">
                      {money(item.price)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onChange(selectedSeatIds.filter((id) => !item.ids.includes(id)))
                    }
                    className="text-slate-400 hover:text-slate-900"
                    aria-label={`${t("Remove")} ${item.title}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="mt-5 text-xs leading-5 text-slate-500">
              {blockMode
                ? `Nothing is blocked. Tap a ${hasTables ? "table or seat" : "seat"} on the map to block it.`
                : locale === "ar"
                ? "اختر من الخريطة. نحجز اختيارك لك لمدة 5 دقائق."
                : `${hasTables ? "Tap a table on the map. " : "Select seats directly from the map. "}Your choices are held for you for 5 minutes.`}
            </p>
          )}
          <div className={blockMode ? "hidden" : "mt-5 flex items-center justify-between border-t border-slate-200 dark:border-white/10 pt-4"}>
            <span className="text-xs text-slate-500">{t("Seat total")}</span>
            <strong className="text-cyan-700">
              {money(
                selected.reduce(
                  (sum: number, item: any) => sum + item.price,
                  0,
                ),
              )}
            </strong>
          </div>
        </aside>
      </div>
      {fullScreen ? (
        <div className="fixed inset-x-0 bottom-0 z-[80] flex h-[calc(4rem+env(safe-area-inset-bottom))] items-center justify-between gap-3 border-t border-slate-200 dark:border-white/10 bg-white dark:bg-slate-900 px-4 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_rgba(15,23,42,.12)] sm:h-[calc(5rem+env(safe-area-inset-bottom))] sm:px-6">
          <div className="text-xs font-black text-slate-800 dark:text-slate-100 sm:text-sm">
            <span>{selectedSeatIds.length} {blockMode ? "blocked" : t("selected")}</span>
            <span className={blockMode ? "hidden" : "ms-3 text-slate-500"}>{money(selected.reduce((sum: number, item: any) => sum + item.price, 0))}</span>
          </div>
          <button
            type="button"
            disabled={continueDisabled || !selectedSeatIds.length || !onContinue}
            onClick={continueWithSeats}
            className={blockMode ? "hidden" : "rounded-full bg-blue-600 px-6 py-2.5 text-sm font-black text-white shadow-lg transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300 sm:px-9 sm:py-3"}
          >
            {t("Continue")}
          </button>
        </div>
      ) : null}
    </div>
  );
  // Full map goes straight on the page body so the site header and menus
  // (which sit in their own layers) can never cover it.
  return fullScreen && portalReady ? createPortal(mapView, document.body) : mapView;
}

/** Stage, bar, entrance, walls, areas and free text on the map. */
export function MapLabel({ label }: { label: any }) {
  const kind: string = label.kind ?? "stage";
  const base = {
    left: `${label.x}%`,
    top: `${label.y}%`,
    width: `${label.width}%`,
    height: `${label.height ?? 10}%`,
    transform: `translate(-50%, -50%) rotate(${label.rotation ?? 0}deg)`,
    containerType: "size" as const,
  };
  const color = label.color === "#ffffff" ? "#64748b" : label.color;
  if (kind === "wall") {
    return <div className="pointer-events-none absolute z-30 rounded-[2px]" style={{ ...base, backgroundColor: color }} />;
  }
  const textStyle = { fontSize: "clamp(7px, min(42cqh, 11cqw), 26px)", lineHeight: 1.05 };
  if (kind === "area") {
    return (
      <div
        className="pointer-events-none absolute z-0 flex items-center justify-center rounded-xl border-2 border-dashed text-center font-black uppercase tracking-wider"
        style={{ ...base, borderColor: color, backgroundColor: `${color}26`, color }}
      >
        <span style={{ fontSize: "clamp(7px, min(14cqh, 9cqw), 22px)" }}>{label.text}</span>
      </div>
    );
  }
  if (kind === "text") {
    return (
      <div className="pointer-events-none absolute z-30 flex items-center justify-center text-center font-black" style={{ ...base, color }}>
        <span style={textStyle}>{label.text}</span>
      </div>
    );
  }
  return (
    <div
      className="pointer-events-none absolute z-30 flex items-center justify-center overflow-hidden rounded-md border-2 border-white/40 px-1 text-center font-black uppercase tracking-widest shadow-sm"
      style={{ ...base, backgroundColor: color, color: "#fff" }}
    >
      <span style={textStyle}>{label.text}</span>
    </div>
  );
}
