/**
 * Seating map maker: turns a short form ("20 round tables of 8", "rows A to P,
 * 20 seats each, 2 sections") into the iTicket seating plan format that the
 * dashboard saves and the customer map renders. No drawing needed.
 *
 * Prices in the form are entered in major units (e.g. BHD 200) and stored in
 * hundredths, the same unit tickets and orders use.
 */

export type TableShape = "round" | "long";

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

export type TablesBuilderInput = {
  kind: "tables";
  stage: boolean;
  stageText: string;
  zones: TableZone[];
};

export type TheatreBuilderInput = {
  kind: "theatre";
  stage: boolean;
  stageText: string;
  firstRow: string;
  rows: number;
  seatsPerRow: number;
  sections: 1 | 2 | 3;
  defaultZoneName: string;
  defaultPrice: number;
  defaultColor: string;
  zones: TheatreZone[];
};

export type BuilderInput = TablesBuilderInput | TheatreBuilderInput;

export type TableInfo = {
  number: number;
  shape: TableShape;
  whole: boolean;
  /** Width / height of the table drawing, so it stays round on every screen. */
  aspect: number;
  zone: string;
};

export type SaveSeat = {
  label: string;
  x: number;
  y: number;
  price: number | null;
  color: string | null;
  category: string | null;
  status: "available" | "blocked";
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
};

export type BuiltPlan = {
  sections: SaveSection[];
  labels: SaveLabel[];
  tables: Record<string, TableInfo>;
  totals: { seats: number; tables: number; maxRevenue: number };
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
const BOARD_W = 160;
const BOARD_H = 90;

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

function tableSize(shape: TableShape, seats: number) {
  if (shape === "round") return { w: 10, h: 10 };
  const perSide = Math.max(1, Math.ceil(seats / 2));
  return { w: perSide * 2.4 + 2.4, h: 8 };
}

function tableSeats(shape: TableShape, seats: number) {
  if (shape === "round") {
    return Array.from({ length: seats }, (_, i) => {
      const angle = -Math.PI / 2 + (i * 2 * Math.PI) / seats;
      return { x: Math.round(50 + 41 * Math.cos(angle)), y: Math.round(50 + 41 * Math.sin(angle)) };
    });
  }
  const top = Math.ceil(seats / 2);
  const bottom = seats - top;
  const along = (count: number, i: number, slots: number) =>
    Math.round(((i + 0.5 + (slots - count) / 2) / slots) * 100);
  return [
    ...Array.from({ length: top }, (_, i) => ({ x: along(top, i, top), y: 10 })),
    // Bottom side numbered right-to-left so seat numbers go round the table.
    ...Array.from({ length: bottom }, (_, i) => ({ x: along(bottom, bottom - 1 - i, top), y: 90 })),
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

function sectionNames(count: number) {
  if (count === 1) return ["Hall"];
  if (count === 2) return ["Left", "Right"];
  return ["Left", "Centre", "Right"];
}

function splitSeats(total: number, parts: number) {
  if (parts === 1) return [total];
  if (parts === 2) return [Math.ceil(total / 2), Math.floor(total / 2)];
  const side = Math.floor(total / 4);
  return [side, total - side * 2, side];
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
  const counts = splitSeats(input.seatsPerRow, input.sections).filter((c) => c > 0);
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
  return {
    sections,
    labels,
    tables: {},
    totals: { seats: input.rows * input.seatsPerRow, tables: 0, maxRevenue },
  };
}

export function validateBuilder(input: BuilderInput): string | null {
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
  if (input.seatsPerRow < 1 || input.seatsPerRow > LIMITS.maxSeatsPerRow)
    return `Choose 1 to ${LIMITS.maxSeatsPerRow} seats per row.`;
  if (rowIndex(input.firstRow) < 0) return "First row should be a letter, like A.";
  if (input.rows * input.seatsPerRow > LIMITS.maxSeats) return `Up to ${LIMITS.maxSeats} seats per event.`;
  if (input.zones.some((zone) => rowIndex(zone.fromRow) < 0 || rowIndex(zone.toRow) < 0))
    return "Price groups need row letters, like A to C.";
  return null;
}

export function buildPlan(input: BuilderInput): BuiltPlan {
  return input.kind === "tables" ? buildTables(input) : buildTheatre(input);
}

/** Same shape the server returns, so the preview uses the real customer map. */
export function toPreviewPlan(built: BuiltPlan, builder?: BuilderInput) {
  return {
    id: "preview",
    enabled: true,
    floor_plan_url: null,
    metadata: { labels: built.labels, tables: built.tables, builder },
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
          x: seat.x,
          y: seat.y,
          unavailable: false,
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
