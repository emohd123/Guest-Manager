import * as z from "zod/v4";
import {
  BOARD_H,
  BOARD_W,
  LABEL_STYLES,
  LIMITS,
  SEAT_PITCH,
  ZONE_COLORS,
  newItemId,
  rowIndex,
  tableSize,
  validateCustom,
  type CustomBuilderInput,
  type LabelKind,
  type LayoutBlock,
  type LayoutGroup,
  type LayoutItem,
  type LayoutLabel,
  type LayoutTable,
  type TableShape,
} from "@/lib/seating-builder";

/**
 * What the AI sends back after reading a floor-plan photo or sketch. Kept flat
 * and simple so the model can fill it reliably; aiToCustom turns it into a
 * layout the designer can edit.
 * Positions are the centre of each thing, in percent of a 16:9 board
 * (x: 0 left to 100 right, y: 0 top to 100 bottom).
 */
export const AiLayoutSchema = z.object({
  summary: z.string().describe("One or two plain sentences on what you built and anything you were unsure about."),
  groups: z
    .array(
      z.object({
        name: z.string().describe("Price group name, e.g. VIP, Regular, Balcony."),
        sells: z.enum(["whole_table", "single_seat"]),
        price: z.number().nullable().describe("Price written on the plan or in the notes, else null."),
      }),
    )
    .describe("Price groups. At least one."),
  tables: z.array(
    z.object({
      number: z.number().int(),
      shape: z.enum(["round", "square", "long", "tall", "booth"]).describe("long = rectangle lying left-right, tall = rectangle standing up-down."),
      seats: z.number().int(),
      x: z.number(),
      y: z.number(),
      group: z.string().describe("Name of its price group."),
    }),
  ),
  seat_blocks: z.array(
    z.object({
      name: z.string().describe("Section name, e.g. Stalls left."),
      first_row: z.string().describe("Letter of the row nearest the stage, e.g. A."),
      rows: z.number().int(),
      seats_per_row: z.number().int(),
      x: z.number(),
      y: z.number(),
      width: z.number().describe("Width of the block in percent of the board width."),
      rotation: z.number().describe("Degrees clockwise, 0 when rows run left to right."),
      curve: z.number().describe("0 for straight rows, up to 40 for rows that curve round the stage."),
      group: z.string(),
    }),
  ),
  labels: z.array(
    z.object({
      kind: z.enum(["stage", "bar", "dj", "entrance", "wall", "area", "text"]),
      text: z.string(),
      x: z.number(),
      y: z.number(),
      width: z.number().describe("Percent of the board width."),
      height: z.number().describe("Percent of the board height."),
    }),
  ),
});

export type AiLayout = z.infer<typeof AiLayoutSchema>;

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));
const round1 = (value: number) => Math.round(value * 10) / 10;

/** Default prices when the plan shows none: whole tables vs single seats. */
const DEFAULT_PRICE = { whole_table: 200, single_seat: 25 } as const;

/**
 * Turns the AI's answer into a layout for the designer. Fixes anything out of
 * range (duplicate table numbers, too many seats, positions off the board) so
 * the result always opens and saves.
 */
export function aiToCustom(ai: AiLayout): { layout: CustomBuilderInput; error: string | null } {
  const groupsIn = ai.groups.length ? ai.groups : [{ name: "Standard", sells: "whole_table" as const, price: null }];
  const groups: LayoutGroup[] = [];
  const groupByName = new Map<string, LayoutGroup>();
  for (const g of groupsIn.slice(0, ZONE_COLORS.length)) {
    const name = g.name.trim().slice(0, 60) || `Group ${groups.length + 1}`;
    if (groupByName.has(name.toLowerCase())) continue;
    const wholeTable = g.sells === "whole_table";
    const group: LayoutGroup = {
      id: `g${groups.length + 1}`,
      name,
      color: ZONE_COLORS[groups.length % ZONE_COLORS.length],
      price: g.price && g.price > 0 ? Math.round(g.price) : DEFAULT_PRICE[g.sells],
      priceMode: wholeTable ? "table" : "seat",
      bookWhole: wholeTable,
    };
    groups.push(group);
    groupByName.set(name.toLowerCase(), group);
  }
  const groupFor = (name: string) => (groupByName.get(name.trim().toLowerCase()) ?? groups[0]).id;

  const items: LayoutItem[] = [];
  const usedNumbers = new Set<number>();
  let nextNumber = 1;
  const tables: LayoutTable[] = [];
  for (const t of ai.tables.slice(0, LIMITS.maxTables)) {
    let number = Math.round(t.number);
    if (!(number >= 1) || usedNumbers.has(number)) {
      while (usedNumbers.has(nextNumber)) nextNumber++;
      number = nextNumber;
    }
    usedNumbers.add(number);
    const table: LayoutTable = {
      id: newItemId(),
      type: "table",
      floor: "main",
      number,
      shape: (["round", "square", "long", "tall", "booth"].includes(t.shape) ? t.shape : "round") as TableShape,
      seats: Math.round(clamp(t.seats, 1, LIMITS.maxSeatsPerTable)),
      x: round1(clamp(t.x, 2, 98)),
      y: round1(clamp(t.y, 2, 98)),
      group: groupFor(t.group),
    };
    tables.push(table);
    items.push(table);
  }

  const blocks: Array<{ block: LayoutBlock; width: number }> = [];
  for (const b of ai.seat_blocks.slice(0, Math.max(0, 150 - tables.length))) {
    const firstRow = /^[A-Za-z]{1,2}$/.test(b.first_row.trim()) && rowIndex(b.first_row.trim().toUpperCase()) >= 0 ? b.first_row.trim().toUpperCase() : "A";
    const block: LayoutBlock = {
      id: newItemId(),
      type: "block",
      floor: "main",
      name: b.name.trim().slice(0, 60) || `Section ${blocks.length + 1}`,
      firstRow,
      rows: Math.round(clamp(b.rows, 1, LIMITS.maxRows)),
      seatsPerRow: Math.round(clamp(b.seats_per_row, 1, LIMITS.maxSeatsPerRow)),
      x: round1(clamp(b.x, 2, 98)),
      y: round1(clamp(b.y, 2, 98)),
      group: groupFor(b.group),
      rotation: Math.round(clamp(b.rotation, -180, 180)),
      curve: Math.round(clamp(b.curve, 0, 40)),
    };
    blocks.push({ block, width: clamp(b.width, 1, 100) });
    items.push(block);
  }

  for (const l of ai.labels.slice(0, 100)) {
    const kind = (Object.keys(LABEL_STYLES).includes(l.kind) ? l.kind : "text") as LabelKind;
    const label: LayoutLabel = {
      id: newItemId(),
      type: "label",
      floor: "main",
      kind,
      text: l.text.trim().slice(0, 60) || LABEL_STYLES[kind].text,
      x: round1(clamp(l.x, 0, 100)),
      y: round1(clamp(l.y, 0, 100)),
      w: round1(clamp(l.width, 1, 100)),
      h: round1(clamp(l.height, 1, 100)),
    };
    items.push(label);
  }

  const layout: CustomBuilderInput = {
    kind: "custom",
    floors: [{ id: "main", name: "Main floor", background: null }],
    groups,
    scale: pickScale(tables, blocks),
    items,
  };
  return { layout, error: validateCustom(layout) };
}

/**
 * One size setting is shared by every table and seat on the map. Pick it so
 * tables don't run into their neighbours and seat blocks are as wide as the
 * plan shows them.
 */
function pickScale(tables: LayoutTable[], blocks: Array<{ block: LayoutBlock; width: number }>) {
  const candidates: number[] = [];
  if (tables.length > 1) {
    const gaps = tables.map((a) => {
      let nearest = Infinity;
      for (const b of tables) {
        if (a === b) continue;
        const dx = ((a.x - b.x) * BOARD_W) / 100;
        const dy = ((a.y - b.y) * BOARD_H) / 100;
        nearest = Math.min(nearest, Math.hypot(dx, dy));
      }
      const size = tableSize(a.shape, a.seats);
      return nearest / Math.max(size.w, size.h);
    });
    gaps.sort((p, q) => p - q);
    // A table should take about 75% of the distance to its nearest neighbour.
    candidates.push(gaps[Math.floor(gaps.length * 0.25)] * 0.75);
  }
  if (blocks.length) {
    const ratios = blocks
      .map(({ block, width }) => ((width * BOARD_W) / 100) / (block.seatsPerRow * SEAT_PITCH))
      .sort((p, q) => p - q);
    candidates.push(ratios[Math.floor(ratios.length / 2)]);
  }
  const scale = candidates.length ? Math.min(...candidates) : 1;
  return Number(clamp(scale, 0.3, 2.5).toFixed(2));
}
