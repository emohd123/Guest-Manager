import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { bahrainToday, whatsOnCategories, type WhatsOnItem } from "@/lib/whats-on";
import { changeWhatsOn, readWhatsOn } from "@/server/whats-on";
import { createSupabaseAdminClient } from "@/server/supabase/admin";
import { dashboardAdminProcedure, router } from "../index";

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date").refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), "Choose a real date");
const webAddress = z.string().trim().max(1000).regex(/^https:\/\/[^\s]+\.[^\s]+$/i, "The official page must start with https://");
/** One of our own pictures, a picture uploaded to our storage, or another secure address. */
function isPictureAddress(value: string) {
  const storage = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return /^(\/whats-on\/[\w.-]+|https:\/\/\S+)$/i.test(value) || (!!storage && value.startsWith(`${storage}/storage/`));
}

const itemInput = z.object({
  id: z.string().max(80).optional(),
  title: z.string().trim().min(1, "Add the event name").max(160),
  titleAr: z.string().trim().max(160),
  category: z.string().refine((slug) => whatsOnCategories.some((category) => category.slug === slug), "Choose a category"),
  from: day,
  to: day,
  hours: z.string().trim().max(160),
  hoursAr: z.string().trim().max(160),
  venue: z.string().trim().min(1, "Add the place").max(160),
  venueAr: z.string().trim().max(160),
  free: z.boolean(),
  url: webAddress,
  imageUrl: z.string().trim().max(1000).refine(isPictureAddress, "Add a picture"),
  gallery: z.array(z.string().trim().max(1000).refine(isPictureAddress, "Add a picture")).max(20).optional(),
  featured: z.boolean().optional(),
  imageCredit: z.string().trim().max(200),
  officialImage: z.boolean(),
  alsoCategory: z.string().refine((slug) => !slug || whatsOnCategories.some((category) => category.slug === slug), "Choose a category").optional(),
  repeats: z.string().trim().max(80).optional(),
  repeatsAr: z.string().trim().max(80).optional(),
  draw: z.object({ tickets: z.number().int().min(1).max(100), closes: z.string().datetime({ offset: true }), announced: day, video: z.string().max(500).optional() }).optional(),
  hidden: z.boolean().optional(),
}).refine((item) => item.to >= item.from, { message: "The last day can't be before the first day", path: ["to"] });

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

async function save(companyId: string | null, change: Parameters<typeof changeWhatsOn>[1]) {
  try {
    return await changeWhatsOn(companyId ?? "", change);
  } catch (error) {
    throw new TRPCError({ code: "BAD_REQUEST", message: error instanceof Error ? error.message : "Please try again." });
  }
}

export const whatsOnRouter = router({
  list: dashboardAdminProcedure.query(async () => {
    const { enabled, items } = await readWhatsOn();
    return { enabled, items };
  }),
  setEnabled: dashboardAdminProcedure.input(z.object({ enabled: z.boolean() })).mutation(({ ctx, input }) =>
    save(ctx.companyId, (current) => ({ ...current, enabled: input.enabled }))),
  /** Adds an event, or replaces the one with the same id. */
  save: dashboardAdminProcedure.input(itemInput).mutation(({ ctx, input }) => {
    const item: WhatsOnItem = { ...input, id: input.id || randomUUID(), checked: bahrainToday() };
    return save(ctx.companyId, (current) => {
      const exists = current.items.some((row) => row.id === item.id);
      if (!exists && current.items.length >= 100) throw new Error("The list is full. Remove old events first.");
      return { ...current, items: exists ? current.items.map((row) => (row.id === item.id ? item : row)) : [...current.items, item] };
    });
  }),
  /** Records that the details still match the official page. */
  markChecked: dashboardAdminProcedure.input(z.object({ id: z.string().max(80) })).mutation(({ ctx, input }) =>
    save(ctx.companyId, (current) => ({ ...current, items: current.items.map((row) => (row.id === input.id ? { ...row, checked: bahrainToday() } : row)) }))),
  remove: dashboardAdminProcedure.input(z.object({ id: z.string().max(80) })).mutation(({ ctx, input }) =>
    save(ctx.companyId, (current) => ({ ...current, items: current.items.filter((row) => row.id !== input.id) }))),
  /** One-time upload link, so pictures go straight to storage. */
  startImageUpload: dashboardAdminProcedure.input(z.object({ type: z.string(), size: z.number().positive() })).mutation(async ({ input }) => {
    const ext = IMAGE_TYPES[input.type];
    if (!ext) throw new TRPCError({ code: "BAD_REQUEST", message: "The picture must be a JPG, PNG or WEBP image." });
    if (input.size > 8 * 1024 * 1024) throw new TRPCError({ code: "BAD_REQUEST", message: "The picture must be 8 MB or smaller." });
    const bucket = createSupabaseAdminClient().storage.from("events");
    const path = `whats-on/${randomUUID()}.${ext}`;
    const { data, error } = await bucket.createSignedUploadUrl(path);
    if (error || !data) throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: error?.message ?? "Could not start the upload." });
    return { path, token: data.token, publicUrl: bucket.getPublicUrl(path).data.publicUrl };
  }),
});
