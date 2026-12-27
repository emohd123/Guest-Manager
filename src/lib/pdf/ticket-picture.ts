// Server-only: gets the picture at the top of a PDF ticket ready.

import sharp from "sharp";

const MAX_BYTES = 25 * 1024 * 1024;

/**
 * The first of these pictures that can be loaded, as a JPEG the PDF can always show.
 * The PDF maker itself only reads PNG and JPEG and leaves an empty box for anything else (WebP, AVIF).
 * Never throws: a ticket without a picture is better than no ticket.
 */
export async function loadTicketPicture(candidates: unknown[], baseUrl?: string): Promise<string | undefined> {
  const urls = new Set(candidates.filter((url): url is string => typeof url === "string" && url.trim().length > 0).map((url) => url.trim()));
  for (const url of urls) {
    try {
      const response = await fetch(new URL(url, baseUrl), { signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (Number(response.headers.get("content-length") ?? 0) > MAX_BYTES) throw new Error("Picture is too big");
      const jpeg = await sharp(Buffer.from(await response.arrayBuffer()))
        .rotate()
        .resize({ width: 1200, height: 1600, fit: "inside", withoutEnlargement: true })
        .flatten({ background: "#ffffff" })
        .jpeg({ quality: 82 })
        .toBuffer();
      return `data:image/jpeg;base64,${jpeg.toString("base64")}`;
    } catch (error) {
      console.error("[ticket-picture] Could not use picture:", url.slice(0, 200), error);
    }
  }
  return undefined;
}
