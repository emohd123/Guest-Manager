"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Accessibility,
  Ban,
  Copy,
  Grid3x3,
  ImagePlus,
  Layers,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  MousePointer2,
  Plus,
  Redo2,
  RotateCcw,
  RotateCw,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { ChairTop, TableGlyph } from "@/components/seating/TableGlyph";
import { MapLabel } from "@/components/seating/CustomerHallMap";
import {
  blockSeatCount,
  blockSeatPosition,
  itemSize,
  LABEL_STYLES,
  newItemId,
  nextTableNumber,
  rowIndex,
  rowLabel,
  itemScale,
  MIN_ITEM_SIZE,
  MAX_ITEM_SIZE,
  tableSeats,
  tableSize,
  ZONE_COLORS,
  SEAT_STYLES,
  type SeatStyle,
  type CustomBuilderInput,
  type LabelKind,
  type LayoutBlock,
  type LayoutGroup,
  type LayoutItem,
  type LayoutLabel,
  type LayoutTable,
  type TableShape,
} from "@/lib/seating-builder";

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
// Grid of 2 x 2 board units (the board is 160 x 90 units, shown 16:9).
const GRID_X = 1.25;
const GRID_Y = (2 / 90) * 100;

const fieldClass =
  "h-9 w-full rounded-lg border border-slate-300 bg-white px-2.5 text-sm font-semibold text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-200 dark:border-white/15 dark:bg-slate-900 dark:text-white";
const smallLabel = "mb-1 block text-[11px] font-black uppercase tracking-wide text-slate-500 dark:text-white/50";

const SHAPES: Array<{ shape: TableShape; label: string; seats: number }> = [
  { shape: "round", label: "Round", seats: 8 },
  { shape: "square", label: "Square", seats: 4 },
  { shape: "long", label: "Long", seats: 10 },
  { shape: "tall", label: "Long (upright)", seats: 10 },
  { shape: "booth", label: "Booth / sofa", seats: 6 },
];

function HighTableIcon({ long = false }: { long?: boolean }) {
  // A tall table on one leg with a bar stool beside it.
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
      <path d={long ? "M3 6h12M9 6v14M6 20h6" : "M5 6h10M10 6v14M7 20h6"} />
      <path d="M17 11h4M19 11v9M17.5 20h3M17.5 15.5h3" />
    </svg>
  );
}

const LABEL_KINDS: LabelKind[] = ["stage", "bar", "dj", "entrance", "wall", "area", "text"];

function ShapeIcon({ shape }: { shape: TableShape }) {
  const common = "fill-current";
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden>
      {shape === "round" ? <circle cx="12" cy="12" r="6" className={common} /> : null}
      {shape === "square" ? <rect x="6" y="6" width="12" height="12" rx="2" className={common} /> : null}
      {shape === "long" ? <rect x="2" y="8" width="20" height="8" rx="2" className={common} /> : null}
      {shape === "tall" ? <rect x="8" y="2" width="8" height="20" rx="2" className={common} /> : null}
      {shape === "booth" ? (
        <>
          <path d="M3 7v13h18V7h-3v10H6V7z" className={common} opacity=".45" />
          <rect x="8" y="4" width="8" height="9" rx="1.5" className={common} />
        </>
      ) : null}
      {[0, 1, 2, 3].map((i) => (shape === "round" ? <circle key={i} cx={12 + 9 * Math.cos((i * Math.PI) / 2)} cy={12 + 9 * Math.sin((i * Math.PI) / 2)} r="1.8" className={common} /> : null))}
    </svg>
  );
}

/** Side view of each seat style, for the picker. */
function SeatStyleIcon({ style }: { style: SeatStyle }) {
  const c = "fill-current";
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7" aria-hidden>
      {style === "theatre" ? (
        <>
          <rect x="17" y="3" width="7" height="19" rx="3" className={c} />
          <rect x="7" y="15" width="15" height="6" rx="2.5" className={c} />
          <rect x="5" y="12" width="4" height="17" rx="1" className={c} opacity=".55" />
          <rect x="4" y="12" width="14" height="2.5" rx="1" className={c} opacity=".55" />
        </>
      ) : style === "vip" ? (
        <>
          <rect x="18" y="4" width="9" height="20" rx="4" className={c} />
          <rect x="4" y="15" width="21" height="9" rx="3.5" className={c} />
          <rect x="3" y="11" width="7" height="12" rx="3" className={c} opacity=".7" />
          <rect x="5" y="24" width="2.5" height="5" className={c} opacity=".55" />
          <rect x="22" y="24" width="2.5" height="5" className={c} opacity=".55" />
        </>
      ) : style === "chair" ? (
        <>
          <rect x="20" y="3" width="4.5" height="17" rx="1.5" className={c} />
          <rect x="7" y="16" width="17" height="4" rx="1.5" className={c} />
          <rect x="8" y="20" width="2" height="9" className={c} opacity=".6" />
          <rect x="21" y="20" width="2" height="9" className={c} opacity=".6" />
        </>
      ) : (
        <>
          <path d="M21 4 q4 0 3 5 l-2 10 H8 q-1-3 2-3 h10 z" className={c} />
          <rect x="9" y="19" width="1.5" height="10" className={c} opacity=".6" />
          <rect x="20" y="19" width="1.5" height="10" className={c} opacity=".6" />
        </>
      )}
    </svg>
  );
}

function SeatStylePicker({ value, onChange, label }: { value: SeatStyle; onChange: (v: SeatStyle) => void; label: string }) {
  return (
    <div>
      <span className={smallLabel}>{label}</span>
      <div className="grid grid-cols-2 gap-1.5">
        {SEAT_STYLES.map((option) => (
          <button
            key={option.value}
            type="button"
            title={option.hint}
            onClick={() => onChange(option.value)}
            className={`flex items-center gap-2 rounded-lg border px-2 py-1.5 text-left text-xs font-black transition ${value === option.value ? "border-cyan-500 bg-cyan-50 text-cyan-800 ring-2 ring-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-200 dark:ring-cyan-500/30" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-white/10 dark:text-white/80 dark:hover:bg-white/5"}`}
          >
            <SeatStyleIcon style={option.value} />
            <span className="leading-tight">{option.name}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function Stepper({ value, onChange, min, max }: { value: number; onChange: (v: number) => void; min: number; max: number }) {
  return (
    <div className="flex h-9 items-center rounded-lg border border-slate-300 bg-white dark:border-white/15 dark:bg-slate-900">
      <button type="button" className="grid h-full w-9 place-items-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-white/70" disabled={value <= min} onClick={() => onChange(clamp(value - 1, min, max))} aria-label="Less">
        <Minus className="h-4 w-4" />
      </button>
      <input
        className="h-full w-full min-w-0 bg-transparent text-center text-sm font-black outline-none"
        type="number"
        value={value}
        min={min}
        max={max}
        onChange={(e) => onChange(clamp(Math.round(Number(e.target.value) || min), min, max))}
      />
      <button type="button" className="grid h-full w-9 place-items-center text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-white/70" disabled={value >= max} onClick={() => onChange(clamp(value + 1, min, max))} aria-label="More">
        <Plus className="h-4 w-4" />
      </button>
    </div>
  );
}

function ToolButton({
  onClick,
  title,
  active,
  disabled,
  children,
}: {
  onClick: () => void;
  title: string;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-black transition disabled:cursor-not-allowed disabled:opacity-35 ${active ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "text-slate-700 hover:bg-slate-100 dark:text-white/80 dark:hover:bg-white/10"}`}
    >
      {children}
    </button>
  );
}

type DragState =
  | { kind: "move"; startX: number; startY: number; origin: Map<string, { x: number; y: number }>; moved: boolean }
  | { kind: "resize"; id: string; startX: number; startY: number; w: number; h: number; rotation: number }
  | { kind: "rotate"; id: string; cx: number; cy: number }
  | { kind: "scale"; id: string; cx: number; cy: number; startDist: number; size: number }
  | { kind: "marquee"; startX: number; startY: number; x: number; y: number; additive: boolean };

export function LayoutEditor({
  value,
  onChange,
  currency,
  onUploadBackground,
}: {
  value: CustomBuilderInput;
  onChange: (next: CustomBuilderInput) => void;
  currency: string;
  onUploadBackground?: (file: File) => Promise<string>;
}) {
  const [selected, setSelected] = useState<string[]>([]);
  const [floorId, setFloorId] = useState(value.floors[0]?.id ?? "main");
  const [snap, setSnap] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setExpanded(false); };
    window.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = overflow; };
  }, [expanded]);
  const [seatMode, setSeatMode] = useState<null | "blocked" | "wheelchair">(null);
  const [photoOpacity, setPhotoOpacity] = useState(0.55);
  const [uploading, setUploading] = useState(false);
  const [marquee, setMarquee] = useState<null | { x: number; y: number; w: number; h: number }>(null);
  const past = useRef<CustomBuilderInput[]>([]);
  const future = useRef<CustomBuilderInput[]>([]);
  const clipboard = useRef<LayoutItem[]>([]);
  const boardRef = useRef<HTMLDivElement>(null);
  const drag = useRef<DragState | null>(null);
  const valueRef = useRef(value);
  valueRef.current = value;
  const [, forceHistory] = useState(0);

  const floor = value.floors.find((f) => f.id === floorId) ?? value.floors[0];
  useEffect(() => {
    if (!value.floors.some((f) => f.id === floorId) && value.floors[0]) setFloorId(value.floors[0].id);
  }, [value.floors, floorId]);

  /** Apply a change and remember the previous version for undo. */
  const commit = useCallback(
    (update: (draft: CustomBuilderInput) => void, base?: CustomBuilderInput) => {
      const before = base ?? valueRef.current;
      const next = clone(valueRef.current);
      update(next);
      past.current.push(clone(before));
      if (past.current.length > 80) past.current.shift();
      future.current = [];
      forceHistory((n) => n + 1);
      onChange(next);
    },
    [onChange],
  );
  /** Live change while dragging (undo snapshot is taken when the drag starts). */
  const live = useCallback(
    (update: (draft: CustomBuilderInput) => void) => {
      const next = clone(valueRef.current);
      update(next);
      onChange(next);
    },
    [onChange],
  );
  const undo = useCallback(() => {
    const previous = past.current.pop();
    if (!previous) return;
    future.current.push(clone(valueRef.current));
    forceHistory((n) => n + 1);
    onChange(previous);
  }, [onChange]);
  const redo = useCallback(() => {
    const next = future.current.pop();
    if (!next) return;
    past.current.push(clone(valueRef.current));
    forceHistory((n) => n + 1);
    onChange(next);
  }, [onChange]);

  const items = value.items.filter((item) => item.floor === floor?.id || (!value.floors.some((f) => f.id === item.floor) && floor?.id === value.floors[0]?.id));
  const selectedItems = value.items.filter((item) => selected.includes(item.id));
  const single = selectedItems.length === 1 ? selectedItems[0] : null;
  const groupOf = (id: string) => value.groups.find((g) => g.id === id) ?? value.groups[0];

  const sizeOf = (item: LayoutItem) =>
    item.type === "label" ? { w: item.w, h: item.h } : itemSize(item, value.scale || 1);

  const snapX = (x: number) => (snap ? Math.round(x / GRID_X) * GRID_X : x);
  const snapY = (y: number) => (snap ? Math.round(y / GRID_Y) * GRID_Y : y);

  const boardPoint = (clientX: number, clientY: number) => {
    const rect = boardRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0, y: 0 };
    return { x: ((clientX - rect.left) / rect.width) * 100, y: ((clientY - rect.top) / rect.height) * 100 };
  };

  // Place new things in the middle of the visible board, a little apart.
  const spawnPoint = () => {
    const n = items.length % 6;
    return { x: snapX(50 + (n - 2.5) * 3), y: snapY(50 + (n - 2.5) * 2) };
  };

  const addTable = (shape: TableShape, seats: number, high = false) => {
    const id = newItemId();
    const last = [...value.items].reverse().find((i): i is LayoutTable => i.type === "table");
    commit((draft) => {
      draft.items.push({
        id,
        type: "table",
        floor: floor?.id ?? "main",
        number: nextTableNumber(draft),
        shape,
        seats: last && last.shape === shape && Boolean(last.high) === high ? last.seats : seats,
        ...(high ? { high: true } : {}),
        ...spawnPoint(),
        group: last?.group ?? draft.groups[0]?.id ?? "g1",
        rotation: 0,
      });
    });
    setSelected([id]);
  };
  const addBlock = () => {
    const id = newItemId();
    const blocks = value.items.filter((i) => i.type === "block").length;
    commit((draft) => {
      draft.items.push({
        id,
        type: "block",
        floor: floor?.id ?? "main",
        name: `Block ${String.fromCharCode(65 + (blocks % 26))}`,
        firstRow: "A",
        rows: 6,
        seatsPerRow: 12,
        ...spawnPoint(),
        group: draft.groups[draft.groups.length - 1]?.id ?? "g1",
        rotation: 0,
        curve: 0,
      });
    });
    setSelected([id]);
  };
  const addLabel = (kind: LabelKind) => {
    const id = newItemId();
    const style = LABEL_STYLES[kind];
    commit((draft) => {
      draft.items.push({ id, type: "label", floor: floor?.id ?? "main", kind, text: style.text, ...spawnPoint(), w: style.w, h: style.h, rotation: 0 });
    });
    setSelected([id]);
  };

  const updateItems = (ids: string[], patch: (item: LayoutItem) => void) =>
    commit((draft) => {
      draft.items.forEach((item) => {
        if (ids.includes(item.id)) patch(item);
      });
    });

  const removeSelected = useCallback(() => {
    if (!selected.length) return;
    commit((draft) => {
      draft.items = draft.items.filter((item) => !selected.includes(item.id));
    });
    setSelected([]);
    setSeatMode(null);
  }, [commit, selected]);

  const pasteItems = useCallback(
    (source: LayoutItem[], offset = true) => {
      if (!source.length) return;
      const ids: string[] = [];
      commit((draft) => {
        let number = nextTableNumber(draft);
        for (const original of source) {
          const copy = clone(original);
          copy.id = newItemId();
          copy.floor = floor?.id ?? copy.floor;
          if (offset) {
            copy.x = clamp(copy.x + 4 * GRID_X, 0, 100);
            copy.y = clamp(copy.y + 3 * GRID_Y, 0, 100);
          }
          if (copy.type === "table") copy.number = number++;
          if (copy.type === "block") copy.name = `${copy.name} copy`;
          draft.items.push(copy);
          ids.push(copy.id);
        }
      });
      setSelected(ids);
    },
    [commit, floor?.id],
  );
  const duplicateSelected = useCallback(() => pasteItems(selectedItems), [pasteItems, selectedItems]);

  const rotateSelected = useCallback(
    (delta: number) => {
      if (!selected.length) return;
      updateItems(selected, (item) => {
        item.rotation = ((((item.rotation ?? 0) + delta) % 360) + 360) % 360;
        if (item.rotation > 180) item.rotation -= 360;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, commit],
  );

  const nudge = useCallback(
    (dx: number, dy: number) => {
      if (!selected.length) return;
      updateItems(selected, (item) => {
        item.x = clamp(item.x + dx, 0, 100);
        item.y = clamp(item.y + dy, 0, 100);
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selected, commit],
  );

  // Keyboard shortcuts, like a design tool.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (!boardRef.current?.closest("[data-layout-editor]")?.matches(":hover") && !selected.length) return;
      const mod = event.ctrlKey || event.metaKey;
      if (mod && event.key.toLowerCase() === "z") {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
      } else if (mod && event.key.toLowerCase() === "y") {
        event.preventDefault();
        redo();
      } else if (mod && event.key.toLowerCase() === "c" && selected.length) {
        clipboard.current = clone(selectedItems);
      } else if (mod && event.key.toLowerCase() === "v" && clipboard.current.length) {
        event.preventDefault();
        pasteItems(clipboard.current);
      } else if (mod && event.key.toLowerCase() === "d" && selected.length) {
        event.preventDefault();
        duplicateSelected();
      } else if (mod && event.key.toLowerCase() === "a") {
        event.preventDefault();
        setSelected(items.map((item) => item.id));
      } else if ((event.key === "Delete" || event.key === "Backspace") && selected.length) {
        event.preventDefault();
        removeSelected();
      } else if (event.key === "Escape") {
        setSelected([]);
        setSeatMode(null);
      } else if (event.key.toLowerCase() === "r" && !mod && selected.length) {
        rotateSelected(event.shiftKey ? -15 : 15);
      } else if (event.key.startsWith("Arrow") && selected.length) {
        event.preventDefault();
        const step = event.shiftKey ? 5 : 0.5;
        nudge(
          event.key === "ArrowLeft" ? -step : event.key === "ArrowRight" ? step : 0,
          event.key === "ArrowUp" ? -step * 1.78 : event.key === "ArrowDown" ? step * 1.78 : 0,
        );
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [duplicateSelected, items, nudge, pasteItems, redo, removeSelected, rotateSelected, selected, selectedItems, undo]);

  // ---- Pointer handling: move, resize, rotate, box-select ----
  const startMove = (event: ReactPointerEvent, item: LayoutItem) => {
    event.stopPropagation();
    if (seatMode) return;
    let ids = selected;
    if (event.shiftKey || event.ctrlKey || event.metaKey) {
      ids = selected.includes(item.id) ? selected.filter((id) => id !== item.id) : [...selected, item.id];
      setSelected(ids);
      return;
    }
    if (!selected.includes(item.id)) {
      ids = [item.id];
      setSelected(ids);
    }
    const point = boardPoint(event.clientX, event.clientY);
    const origin = new Map<string, { x: number; y: number }>();
    value.items.forEach((i) => {
      if (ids.includes(i.id)) origin.set(i.id, { x: i.x, y: i.y });
    });
    drag.current = { kind: "move", startX: point.x, startY: point.y, origin, moved: false };
    past.current.push(clone(valueRef.current));
    future.current = [];
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  const startResize = (event: ReactPointerEvent, item: LayoutLabel) => {
    event.stopPropagation();
    const point = boardPoint(event.clientX, event.clientY);
    drag.current = { kind: "resize", id: item.id, startX: point.x, startY: point.y, w: item.w, h: item.h, rotation: item.rotation ?? 0 };
    past.current.push(clone(valueRef.current));
    future.current = [];
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  /** Tables and seat blocks: drag the corner to make them bigger or smaller. */
  const startScale = (event: ReactPointerEvent, item: LayoutTable | LayoutBlock) => {
    event.stopPropagation();
    const point = boardPoint(event.clientX, event.clientY);
    const startDist = Math.max(0.5, Math.hypot((point.x - item.x) * 16, (point.y - item.y) * 9));
    drag.current = { kind: "scale", id: item.id, cx: item.x, cy: item.y, startDist, size: itemScale(item) };
    past.current.push(clone(valueRef.current));
    future.current = [];
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  /** Make every selected thing bigger or smaller by a factor. */
  const resizeSelected = (factor: number) =>
    updateItems(selected, (item) => {
      if (item.type === "label") {
        item.w = clamp(item.w * factor, 1, 100);
        item.h = clamp(item.h * factor, 1, 100);
      } else {
        item.size = Number(clamp(itemScale(item) * factor, MIN_ITEM_SIZE, MAX_ITEM_SIZE).toFixed(2));
      }
    });

  const startRotate = (event: ReactPointerEvent, item: LayoutItem) => {
    event.stopPropagation();
    drag.current = { kind: "rotate", id: item.id, cx: item.x, cy: item.y };
    past.current.push(clone(valueRef.current));
    future.current = [];
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  const onBoardPointerDown = (event: ReactPointerEvent) => {
    if (event.button !== 0) return;
    const point = boardPoint(event.clientX, event.clientY);
    const additive = event.shiftKey || event.ctrlKey || event.metaKey;
    if (!additive) setSelected([]);
    setSeatMode(null);
    drag.current = { kind: "marquee", startX: point.x, startY: point.y, x: point.x, y: point.y, additive };
    (event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent) => {
    const state = drag.current;
    if (!state) return;
    const point = boardPoint(event.clientX, event.clientY);
    if (state.kind === "move") {
      const dx = point.x - state.startX;
      const dy = point.y - state.startY;
      if (!state.moved && Math.hypot(dx, dy) < 0.3) return;
      state.moved = true;
      live((draft) => {
        draft.items.forEach((item) => {
          const o = state.origin.get(item.id);
          if (!o) return;
          item.x = clamp(snapX(o.x + dx), 0, 100);
          item.y = clamp(snapY(o.y + dy), 0, 100);
        });
      });
    } else if (state.kind === "resize") {
      // Resize in the label's own (rotated) direction.
      const rad = (-state.rotation * Math.PI) / 180;
      const dxPx = (point.x - state.startX) * 16;
      const dyPx = (point.y - state.startY) * 9;
      const lx = (dxPx * Math.cos(rad) - dyPx * Math.sin(rad)) / 16;
      const ly = (dxPx * Math.sin(rad) + dyPx * Math.cos(rad)) / 9;
      live((draft) => {
        const item = draft.items.find((i) => i.id === state.id);
        if (!item || item.type !== "label") return;
        item.w = clamp(state.w + lx * 2, 1, 100);
        item.h = clamp(state.h + ly * 2, 1, 100);
      });
    } else if (state.kind === "scale") {
      const dist = Math.hypot((point.x - state.cx) * 16, (point.y - state.cy) * 9);
      const next = Number(clamp(state.size * (dist / state.startDist), MIN_ITEM_SIZE, MAX_ITEM_SIZE).toFixed(2));
      live((draft) => {
        const item = draft.items.find((i) => i.id === state.id);
        if (item && item.type !== "label") item.size = next;
      });
    } else if (state.kind === "rotate") {
      const angle = (Math.atan2((point.y - state.cy) * 9, (point.x - state.cx) * 16) * 180) / Math.PI + 90;
      const snapped = event.shiftKey ? angle : Math.round(angle / 15) * 15;
      live((draft) => {
        const item = draft.items.find((i) => i.id === state.id);
        if (!item) return;
        let a = ((Math.round(snapped) % 360) + 360) % 360;
        if (a > 180) a -= 360;
        item.rotation = a;
      });
    } else if (state.kind === "marquee") {
      state.x = point.x;
      state.y = point.y;
      setMarquee({
        x: Math.min(state.startX, point.x),
        y: Math.min(state.startY, point.y),
        w: Math.abs(point.x - state.startX),
        h: Math.abs(point.y - state.startY),
      });
    }
  };

  const onPointerUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    if (state.kind === "move" && !state.moved) {
      past.current.pop();
    }
    if (state.kind === "marquee") {
      const box = {
        left: Math.min(state.startX, state.x),
        right: Math.max(state.startX, state.x),
        top: Math.min(state.startY, state.y),
        bottom: Math.max(state.startY, state.y),
      };
      setMarquee(null);
      if (box.right - box.left > 0.5 || box.bottom - box.top > 0.5) {
        const inside = items
          .filter((item) => item.x >= box.left && item.x <= box.right && item.y >= box.top && item.y <= box.bottom)
          .map((item) => item.id);
        setSelected((current) => (state.additive ? Array.from(new Set([...current, ...inside])) : inside));
      }
    }
    forceHistory((n) => n + 1);
  };

  // ---- Alignment for several selected items ----
  const align = (mode: "left" | "center" | "right" | "top" | "middle" | "bottom") => {
    if (selectedItems.length < 2) return;
    const bounds = selectedItems.map((item) => {
      const s = sizeOf(item);
      return { id: item.id, left: item.x - s.w / 2, right: item.x + s.w / 2, top: item.y - s.h / 2, bottom: item.y + s.h / 2, w: s.w, h: s.h };
    });
    const minL = Math.min(...bounds.map((b) => b.left));
    const maxR = Math.max(...bounds.map((b) => b.right));
    const minT = Math.min(...bounds.map((b) => b.top));
    const maxB = Math.max(...bounds.map((b) => b.bottom));
    updateItems(selected, (item) => {
      const b = bounds.find((x) => x.id === item.id)!;
      if (mode === "left") item.x = minL + b.w / 2;
      if (mode === "right") item.x = maxR - b.w / 2;
      if (mode === "center") item.x = (minL + maxR) / 2;
      if (mode === "top") item.y = minT + b.h / 2;
      if (mode === "bottom") item.y = maxB - b.h / 2;
      if (mode === "middle") item.y = (minT + maxB) / 2;
    });
  };
  const distribute = (axis: "x" | "y") => {
    if (selectedItems.length < 3) return;
    const sorted = [...selectedItems].sort((a, b) => a[axis] - b[axis]);
    const first = sorted[0][axis];
    const last = sorted[sorted.length - 1][axis];
    const step = (last - first) / (sorted.length - 1);
    const position = new Map(sorted.map((item, i) => [item.id, first + step * i]));
    updateItems(selected, (item) => {
      item[axis] = position.get(item.id) ?? item[axis];
    });
  };
  /** Number tables 1, 2, 3… left to right, row by row (on every floor). */
  const renumber = () =>
    commit((draft) => {
      let n = 1;
      for (const f of draft.floors) {
        const tables = draft.items
          .filter((i): i is LayoutTable => i.type === "table" && (i.floor === f.id || (!draft.floors.some((x) => x.id === i.floor) && f.id === draft.floors[0].id)))
          .sort((a, b) => (Math.abs(a.y - b.y) < 4 ? a.x - b.x : a.y - b.y));
        tables.forEach((t) => {
          t.number = n++;
        });
      }
    });

  // ---- Floors ----
  const addFloor = () => {
    const id = newItemId();
    commit((draft) => {
      draft.floors.push({ id, name: `Floor ${draft.floors.length + 1}`, background: null });
    });
    setFloorId(id);
    setSelected([]);
  };
  const removeFloor = (id: string) => {
    if (value.floors.length < 2) return;
    const count = value.items.filter((i) => i.floor === id).length;
    if (count && !window.confirm(`Delete this floor and the ${count} things on it?`)) return;
    commit((draft) => {
      draft.floors = draft.floors.filter((f) => f.id !== id);
      draft.items = draft.items.filter((i) => i.floor !== id);
    });
    setFloorId(value.floors.find((f) => f.id !== id)?.id ?? "main");
  };
  const uploadPhoto = async (file: File) => {
    if (!onUploadBackground || !floor) return;
    setUploading(true);
    try {
      const url = await onUploadBackground(file);
      commit((draft) => {
        const f = draft.floors.find((x) => x.id === floor.id);
        if (f) f.background = url;
      });
    } finally {
      setUploading(false);
    }
  };

  // ---- Groups ----
  const updateGroup = (id: string, patch: Partial<LayoutGroup>) =>
    commit((draft) => {
      draft.groups = draft.groups.map((g) => (g.id === id ? { ...g, ...patch } : g));
    });
  const usage = (groupId: string) => value.items.filter((i) => i.type !== "label" && i.group === groupId).length;

  const money = (major: number) =>
    new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: 3 }).format(major || 0);

  const seatsOnFloor = useMemo(
    () =>
      items.reduce(
        (sum, item) => sum + (item.type === "table" ? item.seats : item.type === "block" ? blockSeatCount(item) : 0),
        0,
      ),
    [items],
  );

  const toggleSeatFlag = (item: LayoutTable | LayoutBlock, key: string) => {
    if (!seatMode) return;
    updateItems([item.id], (draft) => {
      if (draft.type === "label") return;
      const list = new Set(draft[seatMode] ?? []);
      if (list.has(key)) list.delete(key);
      else list.add(key);
      draft[seatMode] = Array.from(list);
    });
  };

  // ---- Rendering ----
  const renderItem = (item: LayoutItem) => {
    const size = sizeOf(item);
    const isSelected = selected.includes(item.id);
    const editingSeats = Boolean(seatMode && isSelected && single?.id === item.id);
    const rotation = item.rotation ?? 0;
    const wrapperStyle: React.CSSProperties = {
      left: `${item.x}%`,
      top: `${item.y}%`,
      width: `${size.w}%`,
      height: `${size.h}%`,
      containerType: "size",
      transform: `translate(-50%, -50%)${item.type === "table" ? "" : ` rotate(${rotation}deg)`}`,
      zIndex: item.type === "label" && item.kind === "area" ? 1 : isSelected ? 30 : item.type === "label" ? 20 : 10,
    };
    let content: React.ReactNode = null;
    if (item.type === "table") {
      const group = groupOf(item.group);
      const units = tableSize(item.shape, item.seats);
      content = (
        <TableGlyph
          shape={item.shape}
          aspect={units.w / units.h}
          rotation={rotation}
          number={item.number}
          high={Boolean(item.high)}
          color={group?.color ?? "#0ea5e9"}
          interactive={editingSeats}
          onSeat={editingSeats ? (key) => toggleSeatFlag(item, key) : undefined}
          seats={tableSeats(item.shape, item.seats).map((pos, i) => ({
            key: String(i + 1),
            label: String(i + 1),
            x: pos.x,
            y: pos.y,
            wheelchair: item.wheelchair?.includes(String(i + 1)),
            state: item.blocked?.includes(String(i + 1)) ? "off" : "free",
          }))}
        />
      );
    } else if (item.type === "block") {
      const group = groupOf(item.group);
      const first = Math.max(0, rowIndex(item.firstRow));
      const dot = `min(${(78 / item.seatsPerRow).toFixed(2)}cqw, ${(70 / item.rows).toFixed(2)}cqh)`;
      content = (
        <>
          <div className="pointer-events-none absolute right-full top-1/2 mr-0.5 -translate-y-1/2 whitespace-nowrap rounded bg-white/90 px-0.5 py-1 text-[8px] font-black uppercase leading-none text-slate-700 shadow-sm ring-1 ring-slate-300 [writing-mode:vertical-rl] rotate-180 dark:bg-slate-800/90 dark:text-white/80 dark:ring-white/15">
            {item.name}
          </div>
          {Array.from({ length: item.rows }, (_, r) =>
            Array.from({ length: item.seatsPerRow }, (_, s) => {
              const pos = blockSeatPosition(item, r, s);
              const key = `${rowLabel(first + r)}-${s + 1}`;
              const blocked = item.blocked?.includes(key);
              const wheelchair = item.wheelchair?.includes(key);
              return (
                <button
                  type="button"
                  key={key}
                  title={`Row ${rowLabel(first + r)}, seat ${s + 1}`}
                  disabled={!editingSeats}
                  onClick={editingSeats ? () => toggleSeatFlag(item, key) : undefined}
                  className={`absolute grid -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full ${editingSeats ? "pointer-events-auto cursor-pointer hover:ring-2 hover:ring-cyan-400" : "pointer-events-none"}`}
                  style={{
                    left: `${pos.x}%`,
                    top: `${pos.y}%`,
                    width: dot,
                    height: dot,
                    color: "#fff",
                    fontSize: `calc(${dot} * 0.6)`,
                  }}
                >
                  <ChairTop color={group?.color ?? "#0ea5e9"} state={blocked ? "off" : "free"} />
                  {wheelchair ? <span className="relative">♿</span> : blocked ? <span className="relative text-slate-600">×</span> : null}
                </button>
              );
            }),
          )}
        </>
      );
    } else {
      content = (
        <MapLabel
          label={{
            ...item,
            x: 50,
            y: 50,
            width: 100,
            height: 100,
            rotation: 0,
            color: LABEL_STYLES[item.kind].color,
            text: item.text || (item.kind === "wall" ? "" : LABEL_STYLES[item.kind].name),
          }}
        />
      );
    }
    return (
      <div
        key={item.id}
        data-item={item.id}
        onPointerDown={(event) => startMove(event, item)}
        className={`absolute ${seatMode && !editingSeats ? "opacity-40" : ""} ${editingSeats ? "" : "cursor-move"}`}
        style={wrapperStyle}
      >
        {content}
        {isSelected ? (
          <div
            className="pointer-events-none absolute -inset-1 rounded-md border-2 border-cyan-500 shadow-[0_0_0_3px_rgba(34,211,238,.25)]"
            style={item.type === "table" ? { transform: `rotate(${rotation}deg)` } : undefined}
          />
        ) : null}
        {isSelected && single?.id === item.id && !seatMode ? (
          <>
            <div
              onPointerDown={(event) => startRotate(event, item)}
              title="Drag to rotate (hold Shift for free angle)"
              className="absolute left-1/2 top-0 z-40 grid h-5 w-5 -translate-x-1/2 -translate-y-[170%] cursor-grab place-items-center rounded-full border-2 border-cyan-500 bg-white text-cyan-600 shadow"
            >
              <RotateCw className="h-3 w-3" />
            </div>
            <div
              onPointerDown={(event) => (item.type === "label" ? startResize(event, item) : startScale(event, item))}
              title="Drag to make it bigger or smaller"
              className="absolute bottom-0 right-0 z-40 h-4 w-4 translate-x-1/2 translate-y-1/2 cursor-nwse-resize rounded-sm border-2 border-cyan-500 bg-white shadow"
            />
          </>
        ) : null}
      </div>
    );
  };

  return (
    <div
      data-layout-editor
      className={expanded ? "fixed inset-0 z-[300] space-y-3 overflow-auto bg-slate-50 p-3 dark:bg-slate-950" : "space-y-3"}
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-black text-white hover:bg-slate-700 dark:bg-white dark:text-slate-900"
          title={expanded ? "Back to the normal page" : "Use the whole screen to design"}
        >
          {expanded ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          {expanded ? "Exit full screen" : "Full screen"}
        </button>
        <ToolButton onClick={undo} title="Undo (Ctrl+Z)" disabled={!past.current.length}>
          <Undo2 className="h-4 w-4" />
        </ToolButton>
        <ToolButton onClick={redo} title="Redo (Ctrl+Shift+Z)" disabled={!future.current.length}>
          <Redo2 className="h-4 w-4" />
        </ToolButton>
        <span className="mx-1 h-6 w-px bg-slate-200 dark:bg-white/10" />
        <span className="px-1 text-[11px] font-black uppercase tracking-wide text-slate-400">Tables</span>
        {SHAPES.map((s) => (
          <ToolButton key={s.shape} onClick={() => addTable(s.shape, s.seats)} title={`Add ${s.label.toLowerCase()} table`}>
            <ShapeIcon shape={s.shape} />
            <span className="hidden xl:inline">{s.label}</span>
          </ToolButton>
        ))}
        <ToolButton onClick={() => addTable("round", 4, true)} title="Add a high cocktail table with bar stools">
          <HighTableIcon /> <span className="hidden xl:inline">High table</span>
        </ToolButton>
        <ToolButton onClick={() => addTable("long", 6, true)} title="Add a high bar table with bar stools">
          <HighTableIcon long /> <span className="hidden xl:inline">High bar table</span>
        </ToolButton>
        <ToolButton onClick={addBlock} title="Add a block of seat rows">
          <Grid3x3 className="h-4 w-4" /> <span className="hidden xl:inline">Seat rows</span>
        </ToolButton>
        <span className="mx-1 h-6 w-px bg-slate-200 dark:bg-white/10" />
        <span className="px-1 text-[11px] font-black uppercase tracking-wide text-slate-400">Add</span>
        {LABEL_KINDS.map((kind) => (
          <ToolButton key={kind} onClick={() => addLabel(kind)} title={`Add ${LABEL_STYLES[kind].name.toLowerCase()}`}>
            <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: LABEL_STYLES[kind].color, height: kind === "wall" ? 4 : 12 }} />
            {LABEL_STYLES[kind].name}
          </ToolButton>
        ))}
        <span className="ml-auto" />
        <ToolButton onClick={() => setSnap((v) => !v)} title="Snap to grid" active={snap}>
          <Grid3x3 className="h-4 w-4" /> Snap
        </ToolButton>
        <ToolButton onClick={() => setZoom((z) => clamp(Number((z - 0.25).toFixed(2)), 0.5, 3))} title="Zoom out">
          <Minus className="h-4 w-4" />
        </ToolButton>
        <span className="w-10 text-center text-xs font-black tabular-nums">{Math.round(zoom * 100)}%</span>
        <ToolButton onClick={() => setZoom((z) => clamp(Number((z + 0.25).toFixed(2)), 0.5, 3))} title="Zoom in">
          <Plus className="h-4 w-4" />
        </ToolButton>
      </div>

      {/* Floors */}
      <div className="flex flex-wrap items-center gap-2">
        <Layers className="h-4 w-4 text-slate-400" />
        {value.floors.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => {
              setFloorId(f.id);
              setSelected([]);
              setSeatMode(null);
            }}
            className={`rounded-full px-3.5 py-1.5 text-xs font-black ${f.id === floor?.id ? "bg-slate-900 text-white dark:bg-white dark:text-slate-900" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-white/70 dark:ring-white/10"}`}
          >
            {f.name}
          </button>
        ))}
        <button type="button" onClick={addFloor} className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-xs font-black text-cyan-700 ring-1 ring-dashed ring-cyan-300 hover:bg-cyan-50 dark:text-cyan-300">
          <Plus className="h-3.5 w-3.5" /> Add floor
        </button>
        <span className="ml-auto flex items-center gap-2">
          {onUploadBackground ? (
            <label className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-black text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 dark:bg-slate-900 dark:text-white/80 dark:ring-white/10 ${uploading ? "opacity-50" : ""}`}>
              <ImagePlus className="h-3.5 w-3.5" />
              {uploading ? "Uploading…" : floor?.background ? "Change floor-plan photo" : "Add floor-plan photo"}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                disabled={uploading}
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = "";
                  if (file) void uploadPhoto(file);
                }}
              />
            </label>
          ) : null}
          {floor?.background ? (
            <>
              <input
                type="range"
                min={0.15}
                max={1}
                step={0.05}
                value={photoOpacity}
                onChange={(e) => setPhotoOpacity(Number(e.target.value))}
                title="Photo strength (only while editing)"
                className="w-20 accent-cyan-600"
              />
              <button
                type="button"
                onClick={() =>
                  commit((draft) => {
                    const f = draft.floors.find((x) => x.id === floor.id);
                    if (f) f.background = null;
                  })
                }
                className="rounded-full p-1.5 text-rose-600 hover:bg-rose-50"
                title="Remove photo"
              >
                <X className="h-4 w-4" />
              </button>
            </>
          ) : null}
        </span>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_290px]">
        {/* Board */}
        <div
          className="overflow-auto rounded-2xl border border-slate-200 bg-slate-100 p-3 dark:border-white/10 dark:bg-slate-950"
          style={{ maxHeight: expanded ? "calc(100vh - 140px)" : "72vh" }}
        >
          <div
            ref={boardRef}
            onPointerDown={onBoardPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            className="relative mx-auto touch-none select-none overflow-hidden rounded-xl bg-white shadow-sm"
            style={{
              // Full screen: the board fills the height of the screen too.
              width: expanded ? `calc(min(100%, (100vh - 190px) * 16 / 9) * ${zoom})` : `${zoom * 100}%`,
              aspectRatio: "16 / 9",
            }}
          >
            {floor?.background ? (
              <div
                className="pointer-events-none absolute inset-0 bg-center bg-no-repeat"
                style={{ backgroundImage: `url(${floor.background})`, backgroundSize: "contain", opacity: photoOpacity }}
              />
            ) : null}
            {snap ? (
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  backgroundImage:
                    "linear-gradient(to right, rgba(148,163,184,.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,.18) 1px, transparent 1px)",
                  backgroundSize: `${GRID_X * 4}% ${GRID_Y * 4}%`,
                }}
              />
            ) : null}
            {[...items].sort((a, b) => (a.type === "label" && a.kind === "area" ? -1 : 0) - (b.type === "label" && b.kind === "area" ? -1 : 0)).map(renderItem)}
            {marquee ? (
              <div
                className="pointer-events-none absolute z-50 border border-cyan-500 bg-cyan-400/15"
                style={{ left: `${marquee.x}%`, top: `${marquee.y}%`, width: `${marquee.w}%`, height: `${marquee.h}%` }}
              />
            ) : null}
            {!items.length ? (
              <div className="pointer-events-none absolute inset-0 grid place-items-center text-center text-sm font-bold text-slate-400">
                <div>
                  <MousePointer2 className="mx-auto mb-2 h-6 w-6" />
                  Add tables, seat rows, a stage or walls from the toolbar.
                  <br />
                  Tip: add a photo of your floor plan and place tables on top of it.
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Inspector */}
        <aside className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm shadow-sm dark:border-white/10 dark:bg-slate-900">
          {!selectedItems.length ? (
            <div className="space-y-3">
              <p className="font-black">{floor?.name}</p>
              <label className="block">
                <span className={smallLabel}>Floor name</span>
                <input
                  className={fieldClass}
                  value={floor?.name ?? ""}
                  maxLength={40}
                  onChange={(e) =>
                    commit((draft) => {
                      const f = draft.floors.find((x) => x.id === floor?.id);
                      if (f) f.name = e.target.value || "Floor";
                    })
                  }
                />
              </label>
              <p className="text-xs text-slate-500">
                {items.filter((i) => i.type === "table").length} tables · {seatsOnFloor} seats on this floor
              </p>
              <label className="block">
                <span className={smallLabel}>Size of tables & seats</span>
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  value={value.scale}
                  onChange={(e) => live((draft) => { draft.scale = Number(e.target.value); })}
                  onPointerDown={() => { past.current.push(clone(valueRef.current)); future.current = []; }}
                  className="w-full accent-cyan-600"
                />
              </label>
              <button type="button" onClick={renumber} className="inline-flex w-full items-center justify-center gap-2 rounded-lg border border-slate-200 py-2 text-xs font-black hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5">
                <ListOrdered className="h-4 w-4" /> Number tables in order
              </button>
              {value.floors.length > 1 ? (
                <button type="button" onClick={() => floor && removeFloor(floor.id)} className="inline-flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-black text-rose-600 hover:bg-rose-50">
                  <Trash2 className="h-4 w-4" /> Delete this floor
                </button>
              ) : null}
              <div className="rounded-xl bg-slate-50 p-3 text-xs leading-5 text-slate-600 dark:bg-white/5 dark:text-white/60">
                <p className="font-black text-slate-800 dark:text-white">Shortcuts</p>
                Drag to move · Shift+click or drag a box to pick many · R rotate · Ctrl+D copy · Delete remove · Ctrl+Z undo · arrows nudge
              </div>
            </div>
          ) : single ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-black">
                  {single.type === "table" ? `Table ${single.number}` : single.type === "block" ? single.name : LABEL_STYLES[single.kind].name}
                </p>
                <button type="button" onClick={() => { setSelected([]); setSeatMode(null); }} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Close">
                  <X className="h-4 w-4" />
                </button>
              </div>

              {single.type === "table" ? (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className={smallLabel}>Number</span>
                      <input
                        className={fieldClass}
                        type="number"
                        min={1}
                        max={999}
                        value={single.number}
                        onChange={(e) => updateItems([single.id], (i) => { if (i.type === "table") i.number = clamp(Math.round(Number(e.target.value) || 1), 1, 999); })}
                      />
                    </label>
                    <div>
                      <span className={smallLabel}>Seats</span>
                      <Stepper value={single.seats} min={1} max={20} onChange={(v) => updateItems([single.id], (i) => { if (i.type === "table") { i.seats = v; i.blocked = i.blocked?.filter((k) => Number(k) <= v); i.wheelchair = i.wheelchair?.filter((k) => Number(k) <= v); } })} />
                    </div>
                  </div>
                  <div>
                    <span className={smallLabel}>Shape</span>
                    <div className="grid grid-cols-5 gap-1">
                      {SHAPES.map((s) => (
                        <button
                          key={s.shape}
                          type="button"
                          title={s.label}
                          onClick={() => updateItems([single.id], (i) => { if (i.type === "table") i.shape = s.shape; })}
                          className={`grid h-9 place-items-center rounded-lg ${single.shape === s.shape ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-white/10 dark:text-white/70"}`}
                        >
                          <ShapeIcon shape={s.shape} />
                        </button>
                      ))}
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 rounded-lg bg-slate-100 px-2.5 py-2 text-sm font-bold text-slate-700 dark:bg-white/10 dark:text-white/80">
                    <input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={Boolean(single.high)} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "table") { if (e.target.checked) i.high = true; else delete i.high; } })} />
                    High table with bar stools
                  </label>
                  {single.high ? null : (
                    <SeatStylePicker
                      label="Chairs (3D)"
                      value={single.chairStyle ?? "chair"}
                      onChange={(v) => updateItems([single.id], (i) => { if (i.type === "table") i.chairStyle = v; })}
                    />
                  )}
                </>
              ) : null}

              {single.type === "block" ? (
                <>
                  <label className="block">
                    <span className={smallLabel}>Block name</span>
                    <input className={fieldClass} value={single.name} maxLength={60} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "block") i.name = e.target.value; })} />
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    <label className="block">
                      <span className={smallLabel}>First row</span>
                      <input className={fieldClass} value={single.firstRow} maxLength={2} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "block") i.firstRow = e.target.value.toUpperCase(); })} />
                    </label>
                    <div className="col-span-2">
                      <span className={smallLabel}>Rows</span>
                      <Stepper value={single.rows} min={1} max={40} onChange={(v) => updateItems([single.id], (i) => { if (i.type === "block") i.rows = v; })} />
                    </div>
                  </div>
                  <div>
                    <span className={smallLabel}>Seats in each row</span>
                    <Stepper value={single.seatsPerRow} min={1} max={80} onChange={(v) => updateItems([single.id], (i) => { if (i.type === "block") i.seatsPerRow = v; })} />
                  </div>
                  <SeatStylePicker
                    label="Seats (3D)"
                    value={single.seatStyle ?? (value.look?.chair === "banquet" ? "chair" : value.look?.chair === "modern" ? "simple" : "theatre")}
                    onChange={(v) => updateItems([single.id], (i) => { if (i.type === "block") i.seatStyle = v; })}
                  />
                  <label className="block">
                    <span className={smallLabel}>Curve rows towards the stage</span>
                    <input
                      type="range"
                      min={0}
                      max={40}
                      step={1}
                      value={single.curve ?? 0}
                      onPointerDown={() => { past.current.push(clone(valueRef.current)); future.current = []; }}
                      onChange={(e) => live((draft) => { const i = draft.items.find((x) => x.id === single.id); if (i?.type === "block") i.curve = Number(e.target.value); })}
                      className="w-full accent-cyan-600"
                    />
                  </label>
                  <label className="block">
                    <span className={smallLabel}>Rows go up like stairs: {single.rise ? `${single.rise} cm each row` : "flat floor"}</span>
                    <input
                      type="range"
                      min={0}
                      max={80}
                      step={5}
                      value={single.rise ?? 0}
                      onPointerDown={() => { past.current.push(clone(valueRef.current)); future.current = []; }}
                      onChange={(e) => live((draft) => { const i = draft.items.find((x) => x.id === single.id); if (i?.type === "block") i.rise = Number(e.target.value); })}
                      className="w-full accent-cyan-600"
                      aria-label="How much higher each row is"
                    />
                  </label>
                  <label className="block">
                    <span className={smallLabel}>First row starts at: {single.base ? `${(single.base / 100).toFixed(1)} m high (balcony)` : "floor level"}</span>
                    <input
                      type="range"
                      min={0}
                      max={2000}
                      step={50}
                      value={single.base ?? 0}
                      onPointerDown={() => { past.current.push(clone(valueRef.current)); future.current = []; }}
                      onChange={(e) => live((draft) => { const i = draft.items.find((x) => x.id === single.id); if (i?.type === "block") i.base = Number(e.target.value); })}
                      className="w-full accent-cyan-600"
                      aria-label="Height of the first row"
                    />
                  </label>
                  <details className="rounded-xl border border-slate-200 p-2 dark:border-white/10">
                    <summary className="cursor-pointer text-xs font-bold text-slate-600 dark:text-slate-300">Set each row's step on its own</summary>
                    <p className="mt-2 text-[11px] text-slate-500">How many cm each row is higher than the row in front. Leave empty to use {single.rise ?? 0} cm.</p>
                    <div className="mt-2 grid max-h-56 grid-cols-2 gap-1.5 overflow-y-auto pr-1">
                      {Array.from({ length: single.rows }, (_, r) => {
                        const label = rowLabel(Math.max(0, rowIndex(single.firstRow)) + r);
                        return (
                          <label key={r} className="flex items-center gap-1.5 text-[11px] font-bold">
                            <span className="w-6 text-right">{label}</span>
                            {r === 0 ? (
                              <span className="text-slate-400">front row</span>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                max={160}
                                placeholder={String(single.rise ?? 0)}
                                value={single.rowSteps?.[r] ?? ""}
                                onChange={(e) => updateItems([single.id], (i) => {
                                  if (i.type !== "block") return;
                                  const steps = [...(i.rowSteps ?? [])];
                                  while (steps.length <= r) steps.push(null);
                                  steps[r] = e.target.value === "" ? null : Math.max(0, Math.min(160, Number(e.target.value) || 0));
                                  i.rowSteps = steps;
                                })}
                                className="w-full rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs dark:border-white/10 dark:bg-slate-900"
                                aria-label={`Row ${label} step in cm`}
                              />
                            )}
                            {r > 0 ? <span className="text-slate-400">cm</span> : null}
                          </label>
                        );
                      })}
                    </div>
                  </details>
                </>
              ) : null}

              {single.type === "label" ? (
                <>
                  <div>
                    <span className={smallLabel}>Type</span>
                    <select
                      className={fieldClass}
                      value={single.kind}
                      onChange={(e) => updateItems([single.id], (i) => { if (i.type === "label") i.kind = e.target.value as LabelKind; })}
                    >
                      {LABEL_KINDS.map((k) => (
                        <option key={k} value={k}>{LABEL_STYLES[k].name}</option>
                      ))}
                    </select>
                  </div>
                  {single.kind !== "wall" ? (
                    <label className="block">
                      <span className={smallLabel}>Text</span>
                      <input className={fieldClass} value={single.text} maxLength={60} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "label") i.text = e.target.value; })} />
                    </label>
                  ) : null}
                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className={smallLabel}>Width %</span>
                      <input className={fieldClass} type="number" min={1} max={100} step={0.5} value={Number(single.w.toFixed(1))} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "label") i.w = clamp(Number(e.target.value) || 1, 1, 100); })} />
                    </label>
                    <label className="block">
                      <span className={smallLabel}>Height %</span>
                      <input className={fieldClass} type="number" min={1} max={100} step={0.5} value={Number(single.h.toFixed(1))} onChange={(e) => updateItems([single.id], (i) => { if (i.type === "label") i.h = clamp(Number(e.target.value) || 1, 1, 100); })} />
                    </label>
                  </div>
                </>
              ) : null}

              {single.type !== "label" ? (
                <>
                  <div>
                    <span className={smallLabel}>Price group</span>
                    <select className={fieldClass} value={single.group} onChange={(e) => updateItems([single.id], (i) => { if (i.type !== "label") i.group = e.target.value; })}>
                      {value.groups.map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name} · {g.bookWhole && single.type === "table" ? (g.priceMode === "table" ? `${money(g.price)} per table` : `${money(g.price)} per seat, whole table`) : `${money(g.price)} per seat`}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className={smallLabel}>Seats that need a mark</span>
                    <div className="grid grid-cols-2 gap-1.5">
                      <button type="button" onClick={() => setSeatMode((m) => (m === "blocked" ? null : "blocked"))} className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-black ${seatMode === "blocked" ? "bg-rose-600 text-white" : "bg-slate-100 hover:bg-slate-200 dark:bg-white/10"}`}>
                        <Ban className="h-3.5 w-3.5" /> Not for sale
                      </button>
                      <button type="button" onClick={() => setSeatMode((m) => (m === "wheelchair" ? null : "wheelchair"))} className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-black ${seatMode === "wheelchair" ? "bg-blue-600 text-white" : "bg-slate-100 hover:bg-slate-200 dark:bg-white/10"}`}>
                        <Accessibility className="h-3.5 w-3.5" /> Wheelchair
                      </button>
                    </div>
                    {seatMode ? <p className="mt-1.5 text-xs font-bold text-cyan-700">Now tap seats on the map. Tap again to undo. Esc when done.</p> : null}
                  </div>
                </>
              ) : null}

              <div>
                <span className={smallLabel}>Size (or drag the corner square)</span>
                <div className="flex items-center gap-1.5">
                  <ToolButton onClick={() => resizeSelected(1 / 1.15)} title="Smaller"><Minus className="h-4 w-4" /></ToolButton>
                  <span className="flex-1 text-center text-xs font-black">{single.type === "label" ? `${single.w.toFixed(0)} × ${single.h.toFixed(0)}` : `${Math.round(itemScale(single) * 100)}%`}</span>
                  <ToolButton onClick={() => resizeSelected(1.15)} title="Bigger"><Plus className="h-4 w-4" /></ToolButton>
                </div>
              </div>
              <div>
                <span className={smallLabel}>Rotate</span>
                <div className="flex items-center gap-1.5">
                  <ToolButton onClick={() => rotateSelected(-15)} title="Rotate left 15°"><RotateCcw className="h-4 w-4" /></ToolButton>
                  <input
                    className={fieldClass}
                    type="number"
                    min={-180}
                    max={180}
                    value={single.rotation ?? 0}
                    onChange={(e) => updateItems([single.id], (i) => { i.rotation = clamp(Math.round(Number(e.target.value) || 0), -180, 180); })}
                  />
                  <ToolButton onClick={() => rotateSelected(15)} title="Rotate right 15°"><RotateCw className="h-4 w-4" /></ToolButton>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5 pt-1">
                <button type="button" onClick={duplicateSelected} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 py-2 text-xs font-black hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5">
                  <Copy className="h-3.5 w-3.5" /> Copy
                </button>
                <button type="button" onClick={removeSelected} className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-200 py-2 text-xs font-black text-rose-600 hover:bg-rose-50">
                  <Trash2 className="h-3.5 w-3.5" /> Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="font-black">{selectedItems.length} selected</p>
                <button type="button" onClick={() => setSelected([])} className="rounded p-1 text-slate-400 hover:bg-slate-100" aria-label="Clear selection">
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div>
                <span className={smallLabel}>Size of all selected</span>
                <div className="flex items-center gap-1.5">
                  <ToolButton onClick={() => resizeSelected(1 / 1.15)} title="Smaller"><Minus className="h-4 w-4" /></ToolButton>
                  <span className="flex-1 text-center text-xs font-black">{selectedItems.length} items</span>
                  <ToolButton onClick={() => resizeSelected(1.15)} title="Bigger"><Plus className="h-4 w-4" /></ToolButton>
                </div>
              </div>
              {selectedItems.some((i) => i.type !== "label") ? (
                <div>
                  <span className={smallLabel}>Price group for all</span>
                  <select
                    className={fieldClass}
                    value=""
                    onChange={(e) => e.target.value && updateItems(selected, (i) => { if (i.type !== "label") i.group = e.target.value; })}
                  >
                    <option value="">Choose…</option>
                    {value.groups.map((g) => (
                      <option key={g.id} value={g.id}>{g.name}</option>
                    ))}
                  </select>
                </div>
              ) : null}
              {selectedItems.some((i) => i.type === "table") ? (
                <div>
                  <span className={smallLabel}>Seats at every table</span>
                  <Stepper
                    value={(selectedItems.find((i) => i.type === "table") as LayoutTable).seats}
                    min={1}
                    max={20}
                    onChange={(v) => updateItems(selected, (i) => { if (i.type === "table") i.seats = v; })}
                  />
                </div>
              ) : null}
              <div>
                <span className={smallLabel}>Line up</span>
                <div className="grid grid-cols-6 gap-1">
                  <ToolButton onClick={() => align("left")} title="Line up left edges"><AlignStartVertical className="h-4 w-4" /></ToolButton>
                  <ToolButton onClick={() => align("center")} title="Line up centres (across)"><AlignCenterVertical className="h-4 w-4" /></ToolButton>
                  <ToolButton onClick={() => align("right")} title="Line up right edges"><AlignEndVertical className="h-4 w-4" /></ToolButton>
                  <ToolButton onClick={() => align("top")} title="Line up top edges"><AlignStartHorizontal className="h-4 w-4" /></ToolButton>
                  <ToolButton onClick={() => align("middle")} title="Line up middles (down)"><AlignCenterHorizontal className="h-4 w-4" /></ToolButton>
                  <ToolButton onClick={() => align("bottom")} title="Line up bottom edges"><AlignEndHorizontal className="h-4 w-4" /></ToolButton>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  <button type="button" disabled={selectedItems.length < 3} onClick={() => distribute("x")} className="rounded-lg bg-slate-100 py-2 text-xs font-black hover:bg-slate-200 disabled:opacity-40 dark:bg-white/10">Space evenly ↔</button>
                  <button type="button" disabled={selectedItems.length < 3} onClick={() => distribute("y")} className="rounded-lg bg-slate-100 py-2 text-xs font-black hover:bg-slate-200 disabled:opacity-40 dark:bg-white/10">Space evenly ↕</button>
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <ToolButton onClick={() => rotateSelected(-15)} title="Rotate all left 15°"><RotateCcw className="h-4 w-4" /></ToolButton>
                <ToolButton onClick={() => rotateSelected(15)} title="Rotate all right 15°"><RotateCw className="h-4 w-4" /></ToolButton>
                <span className="ml-auto" />
                <ToolButton onClick={duplicateSelected} title="Copy all (Ctrl+D)"><Copy className="h-4 w-4" /></ToolButton>
                <ToolButton onClick={removeSelected} title="Delete all"><Trash2 className="h-4 w-4 text-rose-600" /></ToolButton>
              </div>
            </div>
          )}
        </aside>
      </div>

      {/* Price groups */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-white/10 dark:bg-slate-900">
        <p className="mb-3 text-sm font-black">Price groups</p>
        <div className="space-y-2">
          {value.groups.map((g) => (
            <div key={g.id} className="grid items-end gap-2 rounded-xl border border-slate-200 p-3 sm:grid-cols-[auto_1fr_120px_1fr_1fr_auto] dark:border-white/10" style={{ borderLeft: `6px solid ${g.color}` }}>
              <div>
                <span className={smallLabel}>Colour</span>
                <div className="flex h-9 items-center gap-1">
                  {ZONE_COLORS.map((c) => (
                    <button key={c} type="button" aria-label={`Colour ${c}`} onClick={() => updateGroup(g.id, { color: c })} className={`h-5 w-5 rounded-full ${g.color === c ? "ring-2 ring-slate-900 ring-offset-1 dark:ring-white" : ""}`} style={{ backgroundColor: c }} />
                  ))}
                </div>
              </div>
              <label className="block">
                <span className={smallLabel}>Name</span>
                <input className={fieldClass} value={g.name} maxLength={50} onChange={(e) => updateGroup(g.id, { name: e.target.value })} />
              </label>
              <label className="block">
                <span className={smallLabel}>Price ({currency})</span>
                <input className={fieldClass} type="number" min={0} step={0.5} value={g.price} onChange={(e) => updateGroup(g.id, { price: Math.max(0, Number(e.target.value) || 0) })} />
              </label>
              <div>
                <span className={smallLabel}>Tables are booked</span>
                <div className="flex h-9 rounded-lg bg-slate-100 p-0.5 dark:bg-white/10">
                  {[{ v: true, l: "Whole table" }, { v: false, l: "Single seats" }].map((o) => (
                    <button key={o.l} type="button" onClick={() => updateGroup(g.id, { bookWhole: o.v, priceMode: o.v ? g.priceMode : "seat" })} className={`flex-1 rounded-md text-xs font-black ${g.bookWhole === o.v ? "bg-white shadow dark:bg-slate-900" : "text-slate-500"}`}>
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className={smallLabel}>Price is for</span>
                <div className="flex h-9 rounded-lg bg-slate-100 p-0.5 dark:bg-white/10">
                  {[{ v: "table" as const, l: "The table" }, { v: "seat" as const, l: "Each seat" }].map((o) => (
                    <button key={o.v} type="button" disabled={!g.bookWhole && o.v === "table"} onClick={() => updateGroup(g.id, { priceMode: o.v })} className={`flex-1 rounded-md text-xs font-black disabled:opacity-30 ${g.priceMode === o.v ? "bg-white shadow dark:bg-slate-900" : "text-slate-500"}`}>
                      {o.l}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex h-9 items-center gap-2">
                <span className="whitespace-nowrap text-xs text-slate-500">{usage(g.id)} used</span>
                <button
                  type="button"
                  disabled={value.groups.length < 2}
                  onClick={() =>
                    commit((draft) => {
                      const fallback = draft.groups.find((x) => x.id !== g.id)!;
                      draft.items.forEach((i) => {
                        if (i.type !== "label" && i.group === g.id) i.group = fallback.id;
                      });
                      draft.groups = draft.groups.filter((x) => x.id !== g.id);
                    })
                  }
                  className="rounded p-1.5 text-rose-600 hover:bg-rose-50 disabled:opacity-30"
                  title="Delete group (its tables move to another group)"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          type="button"
          onClick={() =>
            commit((draft) => {
              draft.groups.push({
                id: newItemId(),
                name: `Group ${draft.groups.length + 1}`,
                color: ZONE_COLORS[draft.groups.length % ZONE_COLORS.length],
                price: 100,
                priceMode: "table",
                bookWhole: true,
              });
            })
          }
          className="mt-3 inline-flex items-center gap-2 rounded-xl border border-dashed border-slate-300 px-4 py-2 text-sm font-black text-slate-700 hover:border-cyan-400 hover:text-cyan-700 dark:border-white/20 dark:text-white/80"
        >
          <Plus className="h-4 w-4" /> Add price group
        </button>
      </div>
    </div>
  );
}
