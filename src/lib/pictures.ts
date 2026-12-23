/** The widths Next.js can make (its defaults). The app asks for the same ones. */
const WIDTHS = [256, 384, 640, 828, 1200];
const STORAGE = process.env.NEXT_PUBLIC_SUPABASE_URL ? `${process.env.NEXT_PUBLIC_SUPABASE_URL.trim().replace(/\/+$/, "")}/storage/v1/object/public/` : null;

/**
 * Phones with very sharp screens don't need every pixel, so the `sizes` that go with this say 70vw where a picture fills the phone.
 * Smaller copies of a picture for `srcset`, or nothing when we can't resize it (another website's picture).
 */
export function smallerPictures(url: string): string | undefined {
  const path = url.replace(/^https:\/\/(?:www\.)?iticket\.info(?=\/)/, "");
  if (/\.(?:svg|gif)(?:[?#]|$)/i.test(path)) return undefined;
  const ours = path.startsWith("/whats-on/") || (STORAGE && path.startsWith(STORAGE));
  if (!ours) return undefined;
  return WIDTHS.map((width) => `/_next/image?url=${encodeURIComponent(path)}&w=${width}&q=75 ${width}w`).join(", ");
}
