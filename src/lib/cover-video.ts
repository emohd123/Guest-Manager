/** A video shown in place of the cover picture on the home page and at the top of the event page. */
export type CoverVideo = { url: string; width: number; height: number };

/** The cover video saved in an event's public page settings, or null when there is none. */
export function readCoverVideo(publicPage: unknown): CoverVideo | null {
  const saved = (publicPage as { coverVideo?: unknown } | null | undefined)?.coverVideo as Partial<CoverVideo> | null | undefined;
  if (!saved || typeof saved.url !== "string" || !/^https?:\/\//.test(saved.url)) return null;
  const width = Number(saved.width), height = Number(saved.height);
  return width > 0 && height > 0 ? { url: saved.url, width, height } : null;
}
