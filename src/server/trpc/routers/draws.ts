import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { drawIsOpen } from "@/lib/whats-on";
import { DrawError, drawEntryCounts, drawEntryList, findDraw, pickWinner, setTagList, setTags } from "@/server/draws";
import { readWhatsOn } from "@/server/whats-on";
import { buildXlsx } from "@/server/xlsx";
import { dashboardAdminProcedure, router } from "../index";

const input = z.object({ id: z.string().max(80) });

/** Entries hold people's phone numbers, so only iTicket's own administrators see them. */
async function ownDraw(companyId: string | null, id: string) {
  try {
    const found = await findDraw(id);
    if (!companyId || found.companyId !== companyId) throw new TRPCError({ code: "FORBIDDEN", message: "Only iTicket staff can see the draw." });
    return found.item;
  } catch (error) {
    if (error instanceof DrawError) throw new TRPCError({ code: "NOT_FOUND", message: error.message });
    throw error;
  }
}

export const drawsRouter = router({
  /** How many people entered each draw. */
  counts: dashboardAdminProcedure.query(async ({ ctx }) => {
    const { companyId } = await readWhatsOn();
    return companyId && companyId === ctx.companyId ? await drawEntryCounts() : ({} as Record<string, number>);
  }),
  entries: dashboardAdminProcedure.input(input).query(async ({ ctx, input: { id } }) => {
    const item = await ownDraw(ctx.companyId, id);
    return { title: item.title, draw: item.draw, open: drawIsOpen(item), entries: await drawEntryList(id) };
  }),
  setTags: dashboardAdminProcedure.input(input.extend({ entryId: z.string().uuid(), tags: z.number().int().min(1).max(999) })).mutation(async ({ ctx, input: { id, entryId, tags } }) => {
    await ownDraw(ctx.companyId, id);
    try {
      await setTags(id, entryId, tags);
    } catch (error) {
      if (error instanceof DrawError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  }),
  setTagList: dashboardAdminProcedure.input(input.extend({ text: z.string().min(1).max(200_000) })).mutation(async ({ ctx, input: { id, text } }) => {
    await ownDraw(ctx.companyId, id);
    try {
      return await setTagList(id, text);
    } catch (error) {
      if (error instanceof DrawError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  }),
  pickWinner: dashboardAdminProcedure.input(input).mutation(async ({ ctx, input: { id } }) => {
    await ownDraw(ctx.companyId, id);
    try {
      return await pickWinner(id);
    } catch (error) {
      if (error instanceof DrawError) throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
      throw error;
    }
  }),
  exportExcel: dashboardAdminProcedure.input(input).mutation(async ({ ctx, input: { id } }) => {
    await ownDraw(ctx.companyId, id);
    const when = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Bahrain", dateStyle: "short", timeStyle: "short" });
    const entries = await drawEntryList(id);
    const rows = entries.map((entry, index) => [String(index + 1), entry.name, entry.phone, `@${entry.instagram}`, String(entry.tags), entry.email, when.format(entry.createdAt), entry.wonAt ? "Winner" : ""]);
    const file = buildXlsx([{ name: "Draw entries", widths: [6, 28, 18, 26, 8, 34, 20, 10], numericColumns: [0, 4], rows: [["#", "Name", "Mobile", "Instagram", "Tags", "Email", "Entered (Bahrain time)", "Winner"], ...rows] }]);
    return { filename: `${id}-draw-entries.xlsx`, base64: Buffer.from(file).toString("base64") };
  }),
});
