/** A video shown in place of the cover picture on the home page and at the top of the event page. */
export type CoverVideo = { url: string; width: number; height: number };

/** From this shape on, a video can cover the wide area on a computer without losing much of it. */
export const WIDE_VIDEO = 1.3;

function readVideo(value: unknown): CoverVideo | null {
  const saved = value as Partial<CoverVideo> | null | undefined;
  if (!saved || typeof saved.url !== "string" || !/^https?:\/\//.test(saved.url)) return null;
  const width = Number(saved.width), height = Number(saved.height);
  return width > 0 && height > 0 ? { url: saved.url, width, height } : null;
}

/** The two videos as saved from the dashboard: one for phones and the app, one for computers. Either may be missing. */
export function savedCoverVideos(publicPage: unknown) {
  const page = publicPage as { coverVideo?: unknown; coverVideoWide?: unknown } | null | undefined;
  return { phone: readVideo(page?.coverVideo), computer: readVideo(page?.coverVideoWide) };
}

/** What visitors get. `coverVideo` is for phones and the app, `coverVideoWide` covers the area on a computer. One wide video serves both. */
export function readCoverVideos(publicPage: unknown): { coverVideo: CoverVideo | null; coverVideoWide: CoverVideo | null } {
  const { phone, computer } = savedCoverVideos(publicPage);
  return { coverVideo: phone ?? computer, coverVideoWide: computer ?? (phone && phone.width / phone.height >= WIDE_VIDEO ? phone : null) };
}
