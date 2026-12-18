/**
 * Seating map maker: turns a short form ("20 round tables of 8", "rows A to P,
 * 20 seats each, 2 sections") into the iTicket seating plan format that the
 * dashboard saves and the customer map renders. No drawing needed.
 *
 * Prices in the form are entered in major units (e.g. BHD 200) and stored in
 * hundredths, the same unit tickets and orders use.
 */

/** long = horizontal long table, tall = the same table turned upright. */
export type TableShape = "round" | "square" | "long" | "tall" | "booth";

export type TableZone = {
  id: string;
  name: string;
  tables: number;
  seatsPerTable: number;
  shape: TableShape;
  /** Major currency units. Meaning depends on priceMode. */
  price: number;
  priceMode: "table" | "seat";
  bookWhole: boolean;
  color: string;
};

export type TheatreZone = {
  id: string;
  name: string;
  fromRow: string;
  toRow: string;
  price: number;
  color: string;
};

/** Which seat stands at a table or in a block of rows (3D view). */
export type SeatStyle = "theatre" | "vip" | "chair" | "simple";
export const SEAT_STYLES: Array<{ value: SeatStyle; name: string; hint: string }> = [
  { value: "theatre", name: "Theatre seat", hint: "Padded fold-up cinema seat" },
  { value: "vip", name: "VIP armchair", hint: "Big soft armchair" },
  { value: "chair", name: "Dining chair", hint: "Leather chair with legs" },
  { value: "simple", name: "Simple seat", hint: "Light plastic seat" },
];
export const isSeatStyle = (v: unknown): v is SeatStyle => SEAT_STYLES.some((s) => s.value === v);

/** How the room looks in 3D. Chosen by the organizer, saved with the map. */
export type RoomLook = {
  chair: "theatre" | "banquet" | "modern";
  /** "price" = each seat in its price colour; otherwise one fabric colour. */
  chairColor: string;
  floor: "carpet" | "wood" | "marble" | "concrete";
  floorColor: string;
  wallColor: string;
  clothColor: string;
  curtainColor: string;
  lights: "warm" | "cool" | "party" | "restaurant" | "bar" | "show" | "club";
  ceiling: boolean;
};

export const DEFAULT_LOOK: RoomLook = {
  chair: "theatre",
  chairColor: "price",
  floor: "carpet",
  floorColor: "#5a2430",
  wallColor: "#3a2a24",
  clothColor: "#f8fafc",
  curtainColor: "#a3192e",
  lights: "warm",
  ceiling: true,
};

/** Fill in missing or bad values, so old maps keep working. */
export function lookOf(value: unknown): RoomLook {
  const raw = (value && typeof value === "object" ? value : {}) as Partial<Record<keyof RoomLook, unknown>>;
  const hex = (v: unknown, fallback: string) => (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback);
  const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T) =>
    options.includes(v as T) ? (v as T) : fallback;
  return {
    chair: pick(raw.chair, ["theatre", "banquet", "modern"] as const, DEFAULT_LOOK.chair),
    chairColor: raw.chairColor === "price" ? "price" : hex(raw.chairColor, DEFAULT_LOOK.chairColor),
    floor: pick(raw.floor, ["carpet", "wood", "marble", "concrete"] as const, DEFAULT_LOOK.floor),
    floorColor: hex(raw.floorColor, DEFAULT_LOOK.floorColor),
    wallColor: hex(raw.wallColor, DEFAULT_LOOK.wallColor),
    clothColor: hex(raw.clothColor, DEFAULT_LOOK.clothColor),
    curtainColor: hex(raw.curtainColor, DEFAULT_LOOK.curtainColor),
    lights: pick(raw.lights, ["warm", "cool", "party", "restaurant", "bar", "show", "club"] as const, DEFAULT_LOOK.lights),
    ceiling: typeof raw.ceiling === "boolean" ? raw.ceiling : DEFAULT_LOOK.ceiling,
  };
}

export type TablesBuilderInput = {
  kind: "tables";
  look?: RoomLook;
  stage: boolean;
  stageText: string;
  zones: TableZone[];
};

export type TheatreBuilderInput = {
  kind: "theatre";
  look?: RoomLook;
  stage: boolean;
  stageText: string;
  firstRow: string;
  rows: number;
  seatsPerRow: number;
  /** 1 to 8 sections side by side, split by aisles. */
  sections: number;
  /** Seats per row in each section, left to right. Missing: split evenly. */
  sectionSeats?: number[];
  /** Raked seating: how many cm each row is higher than the row in front. */
  rise?: number;
  defaultZoneName: string;
  defaultPrice: number;
  defaultColor: string;
  zones: TheatreZone[];
};

export type LabelKind = "stage" | "bar" | "dj" | "entrance" | "wall" | "area" | "text";

export type LayoutFloor = { id: string; name: string; background: string | null };

/** A price group in the free layout editor (e.g. VIP, Regular). */
export type LayoutGroup = {
  id: string;
  name: string;
  color: string;
  /** Major currency units. Seat blocks always use it per seat. */
  price: number;
  priceMode: "table" | "seat";
  bookWhole: boolean;
};

export type LayoutTable = {
  id: string;
  type: "table";
  floor: string;
  number: number;
  shape: TableShape;
  seats: number;
  x: number;
  y: number;
  group: string;
  rotation?: number;
  /** This table's own size, 1 = normal (on top of the map-wide size). */
  size?: number;
  /** Bar-height (cocktail) table with high stools instead of chairs. */
  high?: boolean;
  /** Chairs around the table in 3D (default dining chair). */
  chairStyle?: SeatStyle;
  /** Seat labels ("3") that can't be sold, and wheelchair spaces. */
  blocked?: string[];
  wheelchair?: string[];
};

export type LayoutBlock = {
  id: string;
  type: "block";
  floor: string;
  name: string;
  firstRow: string;
  rows: number;
  seatsPerRow: number;
  x: number;
  y: number;
  group: string;
  rotation?: number;
  /** 0 = straight rows, up to 40 = strongly curved towards the stage. */
  curve?: number;
  /** This block's own size, 1 = normal (on top of the map-wide size). */
  size?: number;
  /** Raked seating: cm each row is higher than the row in front (like stairs). */
  rise?: number;
  /** Height of the first row in cm, e.g. for a balcony. */
  base?: number;
  /** Per-row override: cm this row is higher than the row in front (index = row). */
  rowSteps?: Array<number | null>;
  /** Seats in this block in 3D (default theatre seat). */
  seatStyle?: SeatStyle;
  /** Seat keys like "A-3". */
  blocked?: string[];
  wheelchair?: string[];
};

export type LayoutLabel = {
  id: string;
  type: "label";
  floor: string;
  kind: LabelKind;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
};

export type LayoutItem = LayoutTable | LayoutBlock | LayoutLabel;

export type CustomBuilderInput = {
  kind: "custom";
  look?: RoomLook;
  floors: LayoutFloor[];
  groups: LayoutGroup[];
  /** Size of tables and seats on the map, 1 = normal. */
  scale: number;
  items: LayoutItem[];
};

export type BuilderInput = TablesBuilderInput | TheatreBuilderInput | CustomBuilderInput;

export type TableInfo = {
  number: number;
  shape: TableShape;
  whole: boolean;
  /** Width / height of the table drawing, so it stays round on every screen. */
  aspect: number;
  zone: string;
  /** Bar-height table with high stools. */
  high?: boolean;
};

export type SaveSeat = {
  label: string;
  x: number;
  y: number;
  price: number | null;
  color: string | null;
  category: string | null;
  status: "available" | "blocked";
  accessible?: boolean;
};

export type SaveSection = {
  name: string;
  price: number | null;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  color: string;
  seatSpacing: number;
  rowSpacing: number;
  rows: Array<{
    label: string;
    price: number | null;
    color: string | null;
    seatCount: number;
    seatDetails: SaveSeat[];
  }>;
};

export type SaveLabel = {
  id: string;
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
  color: string;
  kind?: LabelKind;
  floor?: string;
  rotation?: number;
};

export type BuiltPlan = {
  sections: SaveSection[];
  labels: SaveLabel[];
  tables: Record<string, TableInfo>;
  totals: { seats: number; tables: number; maxRevenue: number };
  /** Free layouts: positions are kept exactly (no auto-fit) and split by floor. */
  layout?: PlanLayout;
  /** Rows that go up like stairs: section name -> cm per row and start height. */
  rises?: Record<string, SectionRise>;
  /** Section name -> seat style chosen in the designer. */
  seatStyles?: Record<string, SeatStyle>;
};

export type SectionRise = { rise: number; base: number; heights?: number[] };
export const MAX_RISE = 80;
export const MAX_BASE = 2000;

function riseOf(rise?: number, base?: number, rows = 0, rowSteps?: Array<number | null>): SectionRise | null {
  const r = Math.min(MAX_RISE, Math.max(0, Math.round(Number(rise) || 0)));
  const b = Math.min(MAX_BASE, Math.max(0, Math.round(Number(base) || 0)));
  const custom = (rowSteps ?? []).slice(1, rows).some((v) => v !== null && v !== undefined);
  if (!custom) return r || b ? { rise: r, base: b } : null;
  // Row heights in cm from the front row, using a row's own step where set.
  const heights: number[] = [b];
  for (let i = 1; i < rows; i++) {
    const own = rowSteps?.[i];
    const stepCm = own === null || own === undefined ? r : Math.min(MAX_RISE * 2, Math.max(0, Math.round(Number(own) || 0)));
    heights.push(Math.min(MAX_BASE + MAX_RISE * 40, heights[i - 1] + stepCm));
  }
  return heights.some((h) => h > 0) ? { rise: r, base: b, heights } : null;
}

/** Height (cm) of a row in a raked section. */
export function rowHeightCm(step: SectionRise | null | undefined, rowIndex: number) {
  if (!step) return 0;
  return step.heights?.[rowIndex] ?? step.base + step.rise * rowIndex;
}

export type PlanLayout = {
  fixed: true;
  floors: LayoutFloor[];
  sectionFloor: Record<string, string>;
};

export const ZONE_COLORS = ["#f59e0b", "#0ea5e9", "#8b5cf6", "#10b981", "#ef4444", "#ec4899", "#64748b"];

export const LIMITS = {
  maxTables: 120,
  maxSeatsPerTable: 20,
  maxRows: 40,
  maxSeatsPerRow: 80,
  maxSeats: 3000,
};

const toHundredths = (major: number) => Math.max(0, Math.round((Number(major) || 0) * 100));
const clampInt = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Math.round(value)));

/** A, B, …, Z, AA, AB, … */
export function rowLabel(index: number): string {
  let n = index;
  let label = "";
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}

export function rowIndex(label: string): number {
  const clean = label.trim().toUpperCase();
  if (!/^[A-Z]{1,2}$/.test(clean)) return -1;
  let n = 0;
  for (const char of clean) n = n * 26 + (char.charCodeAt(0) - 64);
  return n - 1;
}

/** Splits a table price into per-seat prices (hundredths) that add up exactly. */
export function splitTablePrice(totalHundredths: number, seats: number): number[] {
  const base = Math.floor(totalHundredths / seats);
  const remainder = totalHundredths - base * seats;
  return Array.from({ length: seats }, (_, i) => base + (i === 0 ? remainder : 0));
}

// Layout happens in "square units" on a 16:9 board and is then scaled to the
// percentage coordinates the map uses (x% of width, y% of height).
export const BOARD_W = 160;
export const BOARD_H = 90;

type Box = { x: number; y: number; w: number; h: number };

function fitToBoard(boxes: Box[]) {
  const left = Math.min(...boxes.map((b) => b.x));
  const right = Math.max(...boxes.map((b) => b.x + b.w));
  const top = Math.min(...boxes.map((b) => b.y));
  const bottom = Math.max(...boxes.map((b) => b.y + b.h));
  const scale = Math.min((BOARD_W * 0.96) / (right - left), (BOARD_H * 0.96) / (bottom - top));
  const offsetX = (BOARD_W - (right - left) * scale) / 2;
  const offsetY = (BOARD_H - (bottom - top) * scale) / 2;
  return (box: Box) => {
    const cx = offsetX + (box.x - left + box.w / 2) * scale;
    const cy = offsetY + (box.y - top + box.h / 2) * scale;
    return {
      x: clampInt((cx / BOARD_W) * 100, 0, 100),
      y: clampInt((cy / BOARD_H) * 100, 0, 100),
      width: clampInt(((box.w * scale) / BOARD_W) * 100, 5, 100),
      height: clampInt(((box.h * scale) / BOARD_H) * 100, 5, 100),
    };
  };
}

export function tableSize(shape: TableShape, seats: number) {
  if (shape === "round") {
    // Fewer chairs, smaller table: 4 seats ~7.5, 8 seats ~9.5, 12 seats 11.5.
    const d = Math.min(12, Math.max(7.5, 5.5 + seats * 0.5));
    return { w: d, h: d };
  }
  if (shape === "booth") {
    const w = Math.max(11, Math.ceil(seats / 3) * 2.8 + 5);
    return { w, h: w * 0.85 };
  }
  if (shape === "square") {
    const perSide = Math.max(1, Math.ceil(seats / 4));
    const side = Math.max(9, perSide * 2.6 + 4);
    return { w: side, h: side };
  }
  const perSide = Math.max(1, Math.ceil(seats / 2));
  const length = perSide * 2.4 + 2.4;
  return shape === "tall" ? { w: 8, h: length } : { w: length, h: 8 };
}

/** Seat positions (0..100 inside the table drawing), numbered clockwise. */
export function tableSeats(shape: TableShape, seats: number) {
  if (shape === "round") {
    return Array.from({ length: seats }, (_, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / seats;
      return { x: Math.round(50 + 41 * Math.cos(angle)), y: Math.round(50 + 41 * Math.sin(angle)) };
    });
  }
  const along = (count: number, i: number, slots: number) =>
    Math.round(((i + 0.5 + (slots - count) / 2) / slots) * 100);
  if (shape === "booth") {
    // Seats sit on a U-shaped sofa: down the left, along the back, up the right.
    const legs = [58, 82, 58];
    const total = legs[0] + legs[1] + legs[2];
    return Array.from({ length: seats }, (_, i) => {
      const d = ((i + 0.5) / seats) * total;
      if (d < legs[0]) return { x: 9, y: Math.round(30 + d) };
      if (d < legs[0] + legs[1]) return { x: Math.round(9 + (d - legs[0])), y: 90 };
      return { x: 91, y: Math.round(88 - (d - legs[0] - legs[1])) };
    });
  }
  if (shape === "square") {
    const counts = [0, 0, 0, 0];
    for (let i = 0; i < seats; i++) counts[[0, 2, 1, 3][i % 4]] += 1;
    const [top, right, bottom, left] = counts;
    const slots = Math.max(1, ...counts);
    const inner = (count: number, i: number) => 18 + (along(count, i, slots) * 64) / 100;
    return [
      ...Array.from({ length: top }, (_, i) => ({ x: Math.round(inner(top, i)), y: 8 })),
      ...Array.from({ length: right }, (_, i) => ({ x: 92, y: Math.round(inner(right, i)) })),
      ...Array.from({ length: bottom }, (_, i) => ({ x: Math.round(inner(bottom, bottom - 1 - i)), y: 92 })),
      ...Array.from({ length: left }, (_, i) => ({ x: 8, y: Math.round(inner(left, left - 1 - i)) })),
    ];
  }
  const first = Math.ceil(seats / 2);
  const second = seats - first;
  if (shape === "tall") {
    return [
      ...Array.from({ length: first }, (_, i) => ({ x: 90, y: along(first, i, first) })),
      ...Array.from({ length: second }, (_, i) => ({ x: 10, y: along(second, second - 1 - i, first) })),
    ];
  }
  return [
    ...Array.from({ length: first }, (_, i) => ({ x: along(first, i, first), y: 10 })),
    // Bottom side numbered right-to-left so seat numbers go round the table.
    ...Array.from({ length: second }, (_, i) => ({ x: along(second, second - 1 - i, first), y: 90 })),
  ];
}

export function buildTables(input: TablesBuilderInput): BuiltPlan {
  const zones = input.zones.filter((zone) => zone.tables > 0 && zone.seatsPerTable > 0);
  const placed: Array<{ zone: TableZone; number: number; box: Box }> = [];
  const totalArea = zones.reduce((sum, zone) => {
    const size = tableSize(zone.shape, zone.seatsPerTable);
    return sum + zone.tables * (size.w + 3) * (size.h + 3);
  }, 0);
  const targetWidth = Math.max(30, Math.sqrt(totalArea * (BOARD_W / BOARD_H)) * 1.2);
  let cursorY = 0;
  let number = 1;
  for (const zone of zones) {
    const size = tableSize(zone.shape, zone.seatsPerTable);
    const cellW = size.w + 3;
    const cellH = size.h + 3;
    const maxPerRow = Math.max(1, Math.min(zone.tables, Math.floor(targetWidth / cellW)));
    const rowsNeeded = Math.ceil(zone.tables / maxPerRow);
    // Spread tables evenly over the rows (6 tables -> 3 + 3, not 5 + 1).
    const perRow = Math.ceil(zone.tables / rowsNeeded);
    for (let i = 0; i < zone.tables; i++) {
      const row = Math.floor(i / perRow);
      const inRow = row === rowsNeeded - 1 ? zone.tables - row * perRow : perRow;
      const col = i % perRow;
      const rowWidth = inRow * cellW;
      const startX = (targetWidth - rowWidth) / 2;
      placed.push({
        zone,
        number: number++,
        box: { x: startX + col * cellW + 1.5, y: cursorY + row * cellH + 1.5, w: size.w, h: size.h },
      });
    }
    cursorY += rowsNeeded * cellH + 2;
  }
  const stageBox: Box | null = input.stage
    ? { x: targetWidth * 0.25, y: -10, w: targetWidth * 0.5, h: 6 }
    : null;
  const fit = fitToBoard([...placed.map((p) => p.box), ...(stageBox ? [stageBox] : [])]);
  const tables: Record<string, TableInfo> = {};
  let maxRevenue = 0;
  let seatTotal = 0;
  const sections: SaveSection[] = placed.map(({ zone, number: n, box }) => {
    const name = `Table ${n}`;
    const seatCount = zone.seatsPerTable;
    const prices =
      zone.priceMode === "table"
        ? splitTablePrice(toHundredths(zone.price), seatCount)
        : Array.from({ length: seatCount }, () => toHundredths(zone.price));
    maxRevenue += prices.reduce((a, b) => a + b, 0);
    seatTotal += seatCount;
    const size = tableSize(zone.shape, seatCount);
    tables[name] = {
      number: n,
      shape: zone.shape,
      whole: zone.bookWhole,
      aspect: Number((size.w / size.h).toFixed(3)),
      zone: zone.name,
    };
    const positions = tableSeats(zone.shape, seatCount);
    return {
      name,
      price: null,
      ...fit(box),
      rotation: 0,
      color: zone.color,
      seatSpacing: 100,
      rowSpacing: 100,
      rows: [
        {
          label: String(n),
          price: null,
          color: zone.color,
          seatCount,
          seatDetails: positions.map((pos, i) => ({
            label: String(i + 1),
            x: pos.x,
            y: pos.y,
            price: prices[i],
            color: zone.color,
            category: zone.name,
            status: "available" as const,
          })),
        },
      ],
    };
  });
  const labels: SaveLabel[] = stageBox
    ? [{ id: "stage", text: input.stageText || "Stage", ...fit(stageBox), color: "#334155" }]
    : [];
  return { sections, labels, tables, totals: { seats: seatTotal, tables: placed.length, maxRevenue } };
}

export const MAX_THEATRE_SECTIONS = 8;

function sectionNames(count: number) {
  if (count === 1) return ["Hall"];
  if (count === 2) return ["Left", "Right"];
  if (count === 3) return ["Left", "Centre", "Right"];
  return Array.from({ length: count }, (_, i) => `Section ${i + 1}`);
}

export function splitSeats(total: number, parts: number) {
  if (parts === 1) return [total];
  if (parts === 2) return [Math.ceil(total / 2), Math.floor(total / 2)];
  if (parts === 3) {
    const side = Math.floor(total / 4);
    return [side, total - side * 2, side];
  }
  const base = Math.floor(total / parts);
  return Array.from({ length: parts }, (_, i) => base + (i < total - base * parts ? 1 : 0));
}

/** Seats per row in each theatre section, left to right. */
export function theatreSectionSeats(input: TheatreBuilderInput) {
  const parts = Math.min(MAX_THEATRE_SECTIONS, Math.max(1, Math.round(input.sections || 1)));
  if (input.sectionSeats && input.sectionSeats.length === parts) return input.sectionSeats.map((n) => Math.max(0, Math.round(n)));
  return splitSeats(input.seatsPerRow, parts);
}

export function buildTheatre(input: TheatreBuilderInput): BuiltPlan {
  const first = Math.max(0, rowIndex(input.firstRow || "A"));
  const rowLabels = Array.from({ length: input.rows }, (_, i) => rowLabel(first + i));
  const zoneFor = (label: string) => {
    const index = rowIndex(label);
    return input.zones.find((zone) => {
      const from = rowIndex(zone.fromRow);
      const to = rowIndex(zone.toRow);
      return from >= 0 && to >= 0 && index >= Math.min(from, to) && index <= Math.max(from, to);
    });
  };
  const counts = theatreSectionSeats(input).filter((c) => c > 0);
  const seatsPerRow = counts.reduce((sum, c) => sum + c, 0);
  const names = sectionNames(counts.length);
  const aisle = 2;
  const boxes: Box[] = [];
  let cursorX = 0;
  for (const count of counts) {
    boxes.push({ x: cursorX, y: 0, w: count, h: input.rows });
    cursorX += count + aisle;
  }
  const totalWidth = cursorX - aisle;
  const stageBox: Box | null = input.stage
    ? { x: totalWidth * 0.2, y: -Math.max(3, input.rows * 0.18) - 3, w: totalWidth * 0.6, h: Math.max(3, input.rows * 0.18) }
    : null;
  const fit = fitToBoard([...boxes, ...(stageBox ? [stageBox] : [])]);
  let seatNumberStart = 1;
  let maxRevenue = 0;
  const sections: SaveSection[] = counts.map((count, sectionIndex) => {
    const startNumber = seatNumberStart;
    seatNumberStart += count;
    return {
      name: names[sectionIndex],
      price: toHundredths(input.defaultPrice),
      ...fit(boxes[sectionIndex]),
      rotation: 0,
      color: input.defaultColor,
      seatSpacing: 100,
      rowSpacing: 100,
      rows: rowLabels.map((label, r) => {
        const zone = zoneFor(label);
        const price = toHundredths(zone ? zone.price : input.defaultPrice);
        const color = zone ? zone.color : input.defaultColor;
        maxRevenue += price * count;
        return {
          label,
          price,
          color,
          seatCount: count,
          seatDetails: Array.from({ length: count }, (_, i) => ({
            label: String(startNumber + i),
            x: Math.round(((i + 0.5) / count) * 100),
            y: Math.round(((r + 0.5) / input.rows) * 100),
            price,
            color,
            category: zone ? zone.name : input.defaultZoneName || "Standard",
            status: "available" as const,
          })),
        };
      }),
    };
  });
  const labels: SaveLabel[] = stageBox
    ? [{ id: "stage", text: input.stageText || "Stage", ...fit(stageBox), color: "#334155" }]
    : [];
  const step = riseOf(input.rise, 0);
  return {
    sections,
    labels,
    tables: {},
    totals: { seats: input.rows * seatsPerRow, tables: 0, maxRevenue },
    ...(step ? { rises: Object.fromEntries(sections.map((section) => [section.name, step])) } : {}),
  };
}

export function validateBuilder(input: BuilderInput): string | null {
  if (input.kind === "custom") return validateCustom(input);
  if (input.kind === "tables") {
    const zones = input.zones.filter((zone) => zone.tables > 0);
    if (!zones.length) return "Add at least one table.";
    const tables = zones.reduce((sum, zone) => sum + zone.tables, 0);
    if (tables > LIMITS.maxTables) return `Up to ${LIMITS.maxTables} tables per event.`;
    if (zones.some((zone) => zone.seatsPerTable < 1 || zone.seatsPerTable > LIMITS.maxSeatsPerTable))
      return `Each table can have 1 to ${LIMITS.maxSeatsPerTable} seats.`;
    if (zones.some((zone) => !zone.name.trim())) return "Give every table group a name.";
    return null;
  }
  if (input.rows < 1 || input.rows > LIMITS.maxRows) return `Choose 1 to ${LIMITS.maxRows} rows.`;
  if (input.sections < 1 || input.sections > MAX_THEATRE_SECTIONS) return `Choose 1 to ${MAX_THEATRE_SECTIONS} sections.`;
  const counts = theatreSectionSeats(input);
  if (counts.some((c) => c < 1 || c > LIMITS.maxSeatsPerRow))
    return counts.length > 1
      ? `Each section needs 1 to ${LIMITS.maxSeatsPerRow} seats in a row.`
      : `Choose 1 to ${LIMITS.maxSeatsPerRow} seats per row.`;
  if (rowIndex(input.firstRow) < 0) return "First row should be a letter, like A.";
  const perRow = counts.reduce((sum, c) => sum + c, 0);
  if (input.rows * perRow > LIMITS.maxSeats) return `Up to ${LIMITS.maxSeats} seats per event.`;
  if (input.zones.some((zone) => rowIndex(zone.fromRow) < 0 || rowIndex(zone.toRow) < 0))
    return "Price groups need row letters, like A to C.";
  return null;
}

export function buildPlan(input: BuilderInput): BuiltPlan {
  if (input.kind === "custom") return buildCustom(input);
  return input.kind === "tables" ? buildTables(input) : buildTheatre(input);
}

/** Same shape the server returns, so the preview uses the real customer map. */
export function toPreviewPlan(built: BuiltPlan, builder?: BuilderInput) {
  return {
    id: "preview",
    enabled: true,
    floor_plan_url: null,
    metadata: { labels: built.labels, tables: built.tables, builder, ...(built.layout ?? {}), ...(built.rises ? { sectionRise: built.rises } : {}), ...(built.seatStyles ? { seatStyle: built.seatStyles } : {}) },
    sections: built.sections.map((section, si) => ({
      id: `s${si}`,
      name: section.name,
      price: section.price,
      x: section.x,
      y: section.y,
      width: section.width,
      height: section.height,
      rotation: section.rotation,
      color: section.color,
      rows: section.rows.map((row, ri) => ({
        id: `s${si}r${ri}`,
        label: row.label,
        price: row.price,
        color: row.color,
        seats: row.seatDetails.map((seat, i) => ({
          id: `s${si}r${ri}s${i}`,
          label: seat.label,
          price: seat.price,
          color: seat.color,
          category: seat.category,
          inventory_status: seat.status,
          accessible: Boolean(seat.accessible),
          x: seat.x,
          y: seat.y,
          unavailable: seat.status === "blocked",
        })),
      })),
    })),
  };
}

export const TABLE_STARTERS: Array<{ id: string; title: string; detail: string; input: TablesBuilderInput }> = [
  {
    id: "dinner-small",
    title: "Small dinner",
    detail: "10 round tables of 6",
    input: {
      kind: "tables",
      stage: false,
      stageText: "Stage",
      zones: [
        { id: "z1", name: "Tables", tables: 10, seatsPerTable: 6, shape: "round", price: 120, priceMode: "table", bookWhole: true, color: ZONE_COLORS[1] },
      ],
    },
  },
  {
    id: "gala",
    title: "Gala night",
    detail: "VIP 6 + Regular 14 round tables of 8, stage",
    input: {
      kind: "tables",
      stage: true,
      stageText: "Stage",
      zones: [
        { id: "z1", name: "VIP", tables: 6, seatsPerTable: 8, shape: "round", price: 400, priceMode: "table", bookWhole: true, color: ZONE_COLORS[0] },
        { id: "z2", name: "Regular", tables: 14, seatsPerTable: 8, shape: "round", price: 200, priceMode: "table", bookWhole: true, color: ZONE_COLORS[1] },
      ],
    },
  },
  {
    id: "restaurant",
    title: "Restaurant",
    detail: "8 tables of 4, 6 tables of 2, 2 long tables of 10",
    input: {
      kind: "tables",
      stage: false,
      stageText: "Stage",
      zones: [
        { id: "z1", name: "Tables for 4", tables: 8, seatsPerTable: 4, shape: "round", price: 60, priceMode: "table", bookWhole: true, color: ZONE_COLORS[1] },
        { id: "z2", name: "Tables for 2", tables: 6, seatsPerTable: 2, shape: "round", price: 30, priceMode: "table", bookWhole: true, color: ZONE_COLORS[3] },
        { id: "z3", name: "Long tables", tables: 2, seatsPerTable: 10, shape: "long", price: 15, priceMode: "seat", bookWhole: false, color: ZONE_COLORS[2] },
      ],
    },
  },
];

export const THEATRE_STARTERS: Array<{ id: string; title: string; detail: string; input: TheatreBuilderInput }> = [
  {
    id: "theatre-small",
    title: "Small theatre",
    detail: "Rows A to J, 16 seats, 2 sections",
    input: {
      kind: "theatre", stage: true, stageText: "Stage", firstRow: "A", rows: 10, seatsPerRow: 16, sections: 2,
      defaultZoneName: "Standard", defaultPrice: 10, defaultColor: ZONE_COLORS[1],
      zones: [{ id: "z1", name: "Front", fromRow: "A", toRow: "C", price: 20, color: ZONE_COLORS[0] }],
    },
  },
  {
    id: "theatre-large",
    title: "Large theatre",
    detail: "Rows A to T, 30 seats, 3 sections",
    input: {
      kind: "theatre", stage: true, stageText: "Stage", firstRow: "A", rows: 20, seatsPerRow: 30, sections: 3,
      defaultZoneName: "Standard", defaultPrice: 15, defaultColor: ZONE_COLORS[1],
      zones: [
        { id: "z1", name: "VIP", fromRow: "A", toRow: "D", price: 40, color: ZONE_COLORS[0] },
        { id: "z2", name: "Premium", fromRow: "E", toRow: "J", price: 25, color: ZONE_COLORS[2] },
      ],
    },
  },
];

// ---------------------------------------------------------------------------
// Free layout editor (drag & drop). Item x/y are the centre of the item in
// percent of a 16:9 board; positions are kept exactly when buyers see them.
// ---------------------------------------------------------------------------

export const LABEL_STYLES: Record<LabelKind, { name: string; color: string; w: number; h: number; text: string }> = {
  stage: { name: "Stage", color: "#334155", w: 30, h: 9, text: "Stage" },
  bar: { name: "Bar", color: "#92400e", w: 18, h: 7, text: "Bar" },
  dj: { name: "DJ booth", color: "#7c3aed", w: 12, h: 7, text: "DJ" },
  entrance: { name: "Entrance", color: "#15803d", w: 12, h: 6, text: "Entrance" },
  wall: { name: "Wall", color: "#1e293b", w: 30, h: 1.5, text: "" },
  area: { name: "Area", color: "#94a3b8", w: 26, h: 22, text: "Dance floor" },
  text: { name: "Text", color: "#0f172a", w: 16, h: 5, text: "Text" },
};

export const SEAT_PITCH = 1.7;

/** Size of an item in percent of the board (width of 160 units, height of 90). */
export function itemSize(item: LayoutTable | LayoutBlock, scale: number) {
  const units =
    item.type === "table"
      ? tableSize(item.shape, item.seats)
      : {
          w: Math.max(1, item.seatsPerRow) * SEAT_PITCH,
          h: (Math.max(1, item.rows) * SEAT_PITCH) / (1 - curveShare(item) / 100),
        };
  const own = itemScale(item);
  return { w: (units.w * scale * own * 100) / BOARD_W, h: (units.h * scale * own * 100) / BOARD_H };
}

export const MIN_ITEM_SIZE = 0.3;
export const MAX_ITEM_SIZE = 4;
export function itemScale(item: { size?: number }) {
  const v = Number(item.size);
  return Number.isFinite(v) && v > 0 ? Math.min(MAX_ITEM_SIZE, Math.max(MIN_ITEM_SIZE, v)) : 1;
}

export function curveShare(block: LayoutBlock) {
  return Math.min(40, Math.max(0, block.curve ?? 0));
}

/** Seat position (0..100) inside a block; curved rows bend round the stage. */
export function blockSeatPosition(block: LayoutBlock, row: number, seat: number) {
  const c = curveShare(block);
  const t = (seat + 0.5) / Math.max(1, block.seatsPerRow);
  const bend = c * (1 - (2 * t - 1) ** 2);
  return {
    x: Math.round(t * 100),
    y: Math.round(((row + 0.5) / Math.max(1, block.rows)) * (100 - c) + bend),
  };
}

export function blockSeatCount(block: LayoutBlock) {
  return Math.max(0, block.rows) * Math.max(0, block.seatsPerRow);
}

export function nextTableNumber(input: CustomBuilderInput) {
  return (
    input.items.reduce((max, item) => (item.type === "table" ? Math.max(max, item.number) : max), 0) + 1
  );
}

export function validateCustom(input: CustomBuilderInput): string | null {
  const tables = input.items.filter((item): item is LayoutTable => item.type === "table");
  const blocks = input.items.filter((item): item is LayoutBlock => item.type === "block");
  if (!tables.length && !blocks.length) return "Add at least one table or block of seats.";
  if (tables.length + blocks.length > 150) return "Up to 150 tables and seat blocks per event.";
  if (input.items.filter((item) => item.type === "label").length > 100) return "Up to 100 labels and shapes.";
  const numbers = new Set<number>();
  for (const table of tables) {
    if (numbers.has(table.number)) return `Two tables are numbered ${table.number}. Each table needs its own number.`;
    numbers.add(table.number);
    if (table.seats < 1 || table.seats > LIMITS.maxSeatsPerTable)
      return `Table ${table.number}: tables can have 1 to ${LIMITS.maxSeatsPerTable} seats.`;
  }
  for (const block of blocks) {
    if (!block.name.trim()) return "Give every block of seats a name.";
    if (block.rows < 1 || block.rows > LIMITS.maxRows) return `${block.name}: choose 1 to ${LIMITS.maxRows} rows.`;
    if (block.seatsPerRow < 1 || block.seatsPerRow > LIMITS.maxSeatsPerRow)
      return `${block.name}: choose 1 to ${LIMITS.maxSeatsPerRow} seats per row.`;
    if (rowIndex(block.firstRow) < 0) return `${block.name}: first row should be a letter, like A.`;
  }
  const seats = tables.reduce((s, t) => s + t.seats, 0) + blocks.reduce((s, b) => s + blockSeatCount(b), 0);
  if (seats > LIMITS.maxSeats) return `Up to ${LIMITS.maxSeats} seats per event.`;
  if (!input.groups.length) return "Add at least one price group.";
  return null;
}

export function buildCustom(input: CustomBuilderInput): BuiltPlan {
  const groupOf = (id: string) => input.groups.find((group) => group.id === id) ?? input.groups[0];
  const floorIds = new Set(input.floors.map((floor) => floor.id));
  const floorOf = (id: string) => (floorIds.has(id) ? id : input.floors[0]?.id ?? "main");
  const tables: Record<string, TableInfo> = {};
  const sectionFloor: Record<string, string> = {};
  const rises: Record<string, SectionRise> = {};
  const seatStyles: Record<string, SeatStyle> = {};
  const usedNames = new Set<string>();
  const uniqueName = (name: string) => {
    let candidate = name.trim().slice(0, 100) || "Seats";
    let n = 2;
    while (usedNames.has(candidate)) candidate = `${name.trim().slice(0, 95)} ${n++}`;
    usedNames.add(candidate);
    return candidate;
  };
  const box = (item: LayoutTable | LayoutBlock) => {
    const size = itemSize(item, input.scale || 1);
    return {
      x: clampInt(item.x, 0, 100),
      y: clampInt(item.y, 0, 100),
      width: clampInt(size.w, 2, 100),
      height: clampInt(size.h, 2, 100),
    };
  };
  const angle = (value?: number) => {
    const a = Math.round(value ?? 0) % 360;
    return a > 180 ? a - 360 : a < -180 ? a + 360 : a;
  };
  let seatTotal = 0;
  let maxRevenue = 0;
  const sections: SaveSection[] = [];
  const ordered = [...input.items].sort((a, b) =>
    a.type === "table" && b.type === "table" ? a.number - b.number : 0,
  );
  for (const item of ordered) {
    if (item.type === "label") continue;
    const group = groupOf(item.group);
    if (item.type === "table") {
      const name = uniqueName(`Table ${item.number}`);
      const prices =
        group.priceMode === "table" && group.bookWhole
          ? splitTablePrice(toHundredths(group.price), item.seats)
          : Array.from({ length: item.seats }, () => toHundredths(group.price));
      seatTotal += item.seats;
      maxRevenue += prices.reduce((a, b) => a + b, 0);
      const size = tableSize(item.shape, item.seats);
      tables[name] = {
        number: item.number,
        shape: item.shape,
        whole: group.bookWhole,
        aspect: Number((size.w / size.h).toFixed(3)),
        zone: group.name,
        ...(item.high ? { high: true } : {}),
      };
      if (isSeatStyle(item.chairStyle)) seatStyles[name] = item.chairStyle;
      sectionFloor[name] = floorOf(item.floor);
      sections.push({
        name,
        price: null,
        ...box(item),
        rotation: angle(item.rotation),
        color: group.color,
        seatSpacing: 100,
        rowSpacing: 100,
        rows: [
          {
            label: String(item.number),
            price: null,
            color: group.color,
            seatCount: item.seats,
            seatDetails: tableSeats(item.shape, item.seats).map((pos, i) => ({
              label: String(i + 1),
              x: pos.x,
              y: pos.y,
              price: prices[i],
              color: group.color,
              category: group.name,
              status: item.blocked?.includes(String(i + 1)) ? ("blocked" as const) : ("available" as const),
              accessible: Boolean(item.wheelchair?.includes(String(i + 1))),
            })),
          },
        ],
      });
    } else {
      const name = uniqueName(item.name);
      const price = toHundredths(group.price);
      const first = Math.max(0, rowIndex(item.firstRow));
      const step = riseOf(item.rise, item.base, item.rows, item.rowSteps);
      if (step) rises[name] = step;
      if (isSeatStyle(item.seatStyle)) seatStyles[name] = item.seatStyle;
      seatTotal += blockSeatCount(item);
      maxRevenue += price * blockSeatCount(item);
      sectionFloor[name] = floorOf(item.floor);
      sections.push({
        name,
        price,
        ...box(item),
        rotation: angle(item.rotation),
        color: group.color,
        seatSpacing: 100,
        rowSpacing: 100,
        rows: Array.from({ length: item.rows }, (_, r) => ({
          label: rowLabel(first + r),
          price,
          color: group.color,
          seatCount: item.seatsPerRow,
          seatDetails: Array.from({ length: item.seatsPerRow }, (_, i) => {
            const key = `${rowLabel(first + r)}-${i + 1}`;
            return {
              label: String(i + 1),
              ...blockSeatPosition(item, r, i),
              price,
              color: group.color,
              category: group.name,
              status: item.blocked?.includes(key) ? ("blocked" as const) : ("available" as const),
              accessible: Boolean(item.wheelchair?.includes(key)),
            };
          }),
        })),
      });
    }
  }
  const labels: SaveLabel[] = input.items
    .filter((item): item is LayoutLabel => item.type === "label")
    .map((label) => ({
      id: label.id,
      text: label.text.trim() || LABEL_STYLES[label.kind].name,
      kind: label.kind,
      floor: floorOf(label.floor),
      x: Math.min(100, Math.max(0, label.x)),
      y: Math.min(100, Math.max(0, label.y)),
      width: Math.min(100, Math.max(1, label.w)),
      height: Math.min(100, Math.max(1, label.h)),
      rotation: Math.round(label.rotation ?? 0),
      color: LABEL_STYLES[label.kind].color,
    }));
  return {
    sections,
    labels,
    tables,
    totals: { seats: seatTotal, tables: Object.keys(tables).length, maxRevenue },
    layout: {
      fixed: true,
      floors: input.floors.length ? input.floors : [{ id: "main", name: "Main floor", background: null }],
      sectionFloor,
    },
    ...(Object.keys(rises).length ? { rises } : {}),
    ...(Object.keys(seatStyles).length ? { seatStyles } : {}),
  };
}

export function blankCustom(): CustomBuilderInput {
  return {
    kind: "custom",
    floors: [{ id: "main", name: "Main floor", background: null }],
    groups: [
      { id: "g1", name: "VIP", color: ZONE_COLORS[0], price: 300, priceMode: "table", bookWhole: true },
      { id: "g2", name: "Regular", color: ZONE_COLORS[1], price: 150, priceMode: "table", bookWhole: true },
    ],
    scale: 1,
    items: [
      { id: "stage", type: "label", floor: "main", kind: "stage", text: "Stage", x: 50, y: 10, w: 30, h: 9 },
    ],
  };
}

/** Turns a layout made with the quick form into a free layout to drag around. */
export function customFromForm(input: TablesBuilderInput): CustomBuilderInput {
  const built = buildTables(input);
  const groups: LayoutGroup[] = input.zones.map((zone) => ({
    id: zone.id,
    name: zone.name,
    color: zone.color,
    price: zone.price,
    priceMode: zone.bookWhole ? zone.priceMode : "seat",
    bookWhole: zone.bookWhole,
  }));
  const zoneByName = new Map(input.zones.map((zone) => [zone.name, zone]));
  // Match the generated size: generated tables are scaled to fill the board.
  const first = built.sections[0];
  const firstInfo = first ? built.tables[first.name] : undefined;
  const firstZone = firstInfo ? zoneByName.get(firstInfo.zone) : undefined;
  const baseWidth = firstZone
    ? (tableSize(firstZone.shape, firstZone.seatsPerTable).w * 100) / BOARD_W
    : 1;
  const scale = first ? Math.min(2.5, Math.max(0.4, first.width / baseWidth)) : 1;
  const items: LayoutItem[] = built.sections.map((section) => {
    const info = built.tables[section.name];
    const zone = zoneByName.get(info.zone) ?? input.zones[0];
    return {
      id: newItemId(),
      type: "table",
      floor: "main",
      number: info.number,
      shape: info.shape,
      seats: section.rows[0]?.seatCount ?? zone.seatsPerTable,
      x: section.x,
      y: section.y,
      group: zone.id,
    } satisfies LayoutTable;
  });
  for (const label of built.labels) {
    items.push({
      id: newItemId(),
      type: "label",
      floor: "main",
      kind: "stage",
      text: label.text,
      x: label.x,
      y: label.y,
      w: label.width,
      h: label.height,
    });
  }
  return {
    kind: "custom",
    floors: [{ id: "main", name: "Main floor", background: null }],
    groups,
    scale: Number(scale.toFixed(2)),
    items,
  };
}

export function newItemId() {
  return Math.random().toString(36).slice(2, 10);
}

/** Turns a theatre made with the quick form into seat blocks to drag around. */
export function customFromTheatre(input: TheatreBuilderInput): CustomBuilderInput {
  const built = buildTheatre(input);
  const first = Math.max(0, rowIndex(input.firstRow || "A"));
  const rowLabels = Array.from({ length: input.rows }, (_, i) => rowLabel(first + i));
  const groups: LayoutGroup[] = [
    { id: "g-default", name: input.defaultZoneName || "Standard", color: input.defaultColor, price: input.defaultPrice, priceMode: "seat", bookWhole: false },
    ...input.zones.map((zone) => ({ id: zone.id, name: zone.name, color: zone.color, price: zone.price, priceMode: "seat" as const, bookWhole: false })),
  ];
  const groupForRow = (label: string) => {
    const index = rowIndex(label);
    const zone = input.zones.find((z) => {
      const a = rowIndex(z.fromRow);
      const b = rowIndex(z.toRow);
      return a >= 0 && b >= 0 && index >= Math.min(a, b) && index <= Math.max(a, b);
    });
    return zone ? zone.id : "g-default";
  };
  const firstSection = built.sections[0];
  const scale = firstSection
    ? Math.min(2.5, Math.max(0.3, (firstSection.width * BOARD_W) / 100 / (firstSection.rows[0].seatCount * SEAT_PITCH)))
    : 1;
  const items: LayoutItem[] = [];
  for (const section of built.sections) {
    // One block per run of rows that share a price group.
    let start = 0;
    while (start < rowLabels.length) {
      const group = groupForRow(rowLabels[start]);
      let end = start;
      while (end + 1 < rowLabels.length && groupForRow(rowLabels[end + 1]) === group) end++;
      const rows = end - start + 1;
      const top = section.y - section.height / 2;
      items.push({
        id: newItemId(),
        type: "block",
        floor: "main",
        name: `${section.name} ${rowLabels[start]}–${rowLabels[end]}`,
        firstRow: rowLabels[start],
        rows,
        seatsPerRow: section.rows[0].seatCount,
        x: section.x,
        y: top + (section.height * (start + end + 1)) / 2 / rowLabels.length,
        group,
        rotation: 0,
        curve: 0,
        ...(input.rise ? { rise: input.rise, base: input.rise * start } : {}),
      });
      start = end + 1;
    }
  }
  for (const label of built.labels) {
    items.push({ id: newItemId(), type: "label", floor: "main", kind: "stage", text: label.text, x: label.x, y: label.y, w: label.width, h: label.height });
  }
  return { kind: "custom", floors: [{ id: "main", name: "Main floor", background: null }], groups, scale: Number(scale.toFixed(2)), items };
}
