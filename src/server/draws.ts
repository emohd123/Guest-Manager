import { randomInt } from "node:crypto";
import { and, asc, count, eq, isNotNull, isNull } from "drizzle-orm";
import { getDb } from "@/server/db";
import { drawEntries } from "@/server/db/schema";
import { splitPhone } from "@/lib/countries";
import { drawIsOpen, type WhatsOnItem } from "@/lib/whats-on";
import { readWhatsOn } from "@/server/whats-on";

/** `code` tells the app which message to show in the person's language. */
export class DrawError extends Error {
  constructor(public code: "not_found" | "closed" | "name" | "phone" | "instagram" | "phone_used" | "no_entries", message: string, public status: number) { super(message); }
}

/** The event with its draw, also after the event ended, so the dashboard keeps the entries. */
export async function findDraw(id: string) {
  const { enabled, items, companyId } = await readWhatsOn();
  const item = items.find((row) => row.id === id);
  if (!item?.draw) throw new DrawError("not_found", "This draw was not found.", 404);
  return { item: item as WhatsOnItem & { draw: NonNullable<WhatsOnItem["draw"]> }, enabled, companyId };
}

/** "@Name", "instagram.com/name/" and "name" are all the same account. */
export function readInstagram(value: unknown) {
  const name = String(value ?? "").trim().replace(/^(https?:\/\/)?(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@+/, "").toLowerCase();
  return /^(?!.*\.\.)[a-z0-9_][a-z0-9_.]{0,29}$/.test(name) && !name.endsWith(".") ? name : null;
}

/** One spelling per number, "+97333334444", so a number can enter once. */
export function readPhone(value: unknown) {
  const { iso, number } = splitPhone(String(value ?? "").slice(0, 40));
  const text = String(value ?? "").trim();
  if (!text.startsWith("+")) return null;
  const digits = number.replace(/^0+/, "");
  if (iso === "BH" ? !/^[1-9]\d{7}$/.test(digits) : digits.length < 6 || digits.length > 14) return null;
  return `+${text.replace(/\D/g, "").slice(0, -number.length)}${digits}`;
}

/** The number on a person's draw ticket, such as IT-482913. Every entry gets its own, and it doesn't tell how many people entered. */
export const drawReference = (number: number) => `IT-${((number * 387_421) % 900_000) + 100_000}`;

const withReference = <T extends { number: number }>({ number, ...row }: T) => ({ ...row, reference: drawReference(number) });

const mineColumns = { number: drawEntries.number, name: drawEntries.name, phone: drawEntries.phone, instagram: drawEntries.instagram };

export async function myEntry(drawId: string, userId: string) {
  const [row] = await getDb().select(mineColumns).from(drawEntries).where(and(eq(drawEntries.drawId, drawId), eq(drawEntries.userId, userId))).limit(1);
  return row ? withReference(row) : null;
}

/** Enters the draw, or corrects the details of an entry already made. */
export async function enterDraw(drawId: string, user: { id: string; email?: string | null }, body: { name?: unknown; phone?: unknown; instagram?: unknown }) {
  const { item, enabled } = await findDraw(drawId);
  if (!enabled || item.hidden || !drawIsOpen(item)) throw new DrawError("closed", "This draw is closed.", 410);
  const name = String(body.name ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (name.length < 2) throw new DrawError("name", "Enter your full name.", 400);
  const phone = readPhone(body.phone);
  if (!phone) throw new DrawError("phone", "Enter a valid mobile number.", 400);
  const instagram = readInstagram(body.instagram);
  if (!instagram) throw new DrawError("instagram", "Enter your Instagram username.", 400);
  const details = { email: user.email ?? "", name, phone, instagram, updatedAt: new Date() };
  try {
    const [row] = await getDb().insert(drawEntries).values({ drawId, userId: user.id, ...details })
      .onConflictDoUpdate({ target: [drawEntries.drawId, drawEntries.userId], set: details }).returning(mineColumns);
    return withReference(row);
  } catch (error) {
    const reason = (error as { cause?: { code?: string } }).cause ?? (error as { code?: string });
    if (reason.code === "23505") throw new DrawError("phone_used", "This mobile number is already in the draw.", 409);
    throw error;
  }
}

export async function drawEntryList(drawId: string) {
  const rows = await getDb().select({ id: drawEntries.id, number: drawEntries.number, name: drawEntries.name, phone: drawEntries.phone, instagram: drawEntries.instagram, email: drawEntries.email, tags: drawEntries.tags, createdAt: drawEntries.createdAt, wonAt: drawEntries.wonAt })
    .from(drawEntries).where(eq(drawEntries.drawId, drawId)).orderBy(asc(drawEntries.createdAt));
  return rows.map(withReference);
}

export async function drawEntryCounts() {
  const rows = await getDb().select({ drawId: drawEntries.drawId, total: count() }).from(drawEntries).groupBy(drawEntries.drawId);
  return Object.fromEntries(rows.map((row) => [row.drawId, row.total])) as Record<string, number>;
}

/** Saves how many different friends the person tagged. Not after the draw has a winner, so the pick stays fair. */
export async function setTags(drawId: string, entryId: string, tags: number) {
  const db = getDb();
  const [won] = await db.select({ id: drawEntries.id }).from(drawEntries).where(and(eq(drawEntries.drawId, drawId), isNotNull(drawEntries.wonAt))).limit(1);
  if (won) throw new DrawError("closed", "The winner is already picked, so the tags can't change.", 400);
  await db.update(drawEntries).set({ tags }).where(and(eq(drawEntries.drawId, drawId), eq(drawEntries.id, entryId)));
}

/** Reads "@name 3" lines. A name written twice keeps the higher number. */
export function readTagList(text: string) {
  const counts = new Map<string, number>(), unread: string[] = [];
  for (const line of text.split(/\r?\n/).map((row) => row.trim()).filter(Boolean)) {
    const found = /^(\S+?)[\s,:;=-]+(\d{1,3})$/.exec(line);
    const name = found && readInstagram(found[1]);
    const tags = Number(found?.[2]);
    if (!name || tags < 1) unread.push(line.slice(0, 60));
    else counts.set(name, Math.max(tags, counts.get(name) ?? 0));
  }
  return { counts, unread };
}

/** Fills in the tags of everyone on the list, by Instagram username. People who are not on it keep their number. */
export async function setTagList(drawId: string, text: string) {
  const { counts, unread } = readTagList(text);
  const db = getDb();
  return db.transaction(async (tx) => {
    const rows = await tx.select({ id: drawEntries.id, instagram: drawEntries.instagram, wonAt: drawEntries.wonAt }).from(drawEntries).where(eq(drawEntries.drawId, drawId));
    if (rows.some((row) => row.wonAt)) throw new DrawError("closed", "The winner is already picked, so the tags can't change.", 400);
    const names = rows.map((row) => row.instagram);
    const matched = rows.filter((row) => counts.has(row.instagram));
    for (const row of matched) await tx.update(drawEntries).set({ tags: counts.get(row.instagram)! }).where(eq(drawEntries.id, row.id));
    return {
      saved: matched.length,
      notEntered: [...counts.keys()].filter((name) => !names.includes(name)),
      twice: [...new Set(names.filter((name, index) => names.indexOf(name) !== index))],
      unread,
    };
  });
}

/** The position of the entry that holds the given chance, counting each entry once per tag. */
export function entryAtChance(tags: number[], chance: number) {
  let left = chance;
  return tags.findIndex((own) => (left -= own) < 0);
}

/** Picks one entry at random, with one chance per tagged friend. Picking again leaves out those already picked. */
export async function pickWinner(drawId: string) {
  const { item } = await findDraw(drawId);
  if (drawIsOpen(item)) throw new DrawError("closed", "The draw is still open. You can pick the winner after it closes.", 400);
  const db = getDb();
  const rows = await db.select({ id: drawEntries.id, tags: drawEntries.tags }).from(drawEntries).where(and(eq(drawEntries.drawId, drawId), isNull(drawEntries.wonAt))).orderBy(asc(drawEntries.id));
  if (!rows.length) throw new DrawError("no_entries", "There is nobody left to pick.", 400);
  const tags = rows.map((row) => row.tags);
  const picked = rows[entryAtChance(tags, randomInt(tags.reduce((sum, own) => sum + own, 0)))];
  const [winner] = await db.update(drawEntries).set({ wonAt: new Date() }).where(and(eq(drawEntries.id, picked.id), isNull(drawEntries.wonAt))).returning({ id: drawEntries.id, name: drawEntries.name });
  if (!winner) throw new DrawError("no_entries", "Please try again.", 409);
  return winner;
}
