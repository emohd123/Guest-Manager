/** The featured card on the app's home page, in real pixels on a common phone. */
const CARD = { width: 1080, height: 1700 };
/** Same limits as the app (mobile/src/ui/FeaturedEvents.tsx): other pictures are shown whole. */
const UPRIGHT = 0.9;
const MAX_STRETCH = 1.35;

export const BEST_PICTURE_SIZE = "Best size: upright, 1080 × 1920 pixels. A wide picture of 1920 × 1080 also works.";

export type PictureCheck = { good: boolean; fillsScreen: boolean; message: string };

/** How a picture of this size will look on the app's home page. */
export function checkAppPicture(width: number, height: number): PictureCheck {
  const size = `${width} × ${height}`;
  const upright = width / height < UPRIGHT;
  const fillsScreen = upright && Math.max(CARD.width / width, CARD.height / height) <= MAX_STRETCH;
  if (fillsScreen) return { good: true, fillsScreen, message: `Good size (${size}). It fills the whole phone screen.` };
  if (upright) return { good: false, fillsScreen, message: `This picture is too small (${size}) to fill the phone screen, so the app shows it smaller. Use 1080 × 1920 if you can.` };
  if (width < CARD.width) return { good: false, fillsScreen, message: `This picture is small (${size}), so it can look blurry in the app. Use a bigger one: 1080 × 1920 upright, or 1920 × 1080 wide.` };
  return { good: true, fillsScreen, message: `Good size (${size}). The app shows the whole picture from edge to edge. To fill the phone screen, use an upright one of 1080 × 1920.` };
}
