import { useWindowDimensions } from "react-native";

// Phones are narrower than this, so nothing here changes how they look.
const TABLET_WIDTH = 600;
// From this width there is room for two columns: a tablet held sideways.
const TWO_COLUMNS_WIDTH = 1000;

/** Keeps a page or panel at a readable width, in the middle of a tablet's screen. */
export const page = (maxWidth = 760) => ({ width: "100%", maxWidth, alignSelf: "center" }) as const;

/** The size of the app's window, which on a tablet can also be a part of the screen. */
export function useScreen() {
  const { width, height } = useWindowDimensions();
  return { width, height, tablet: width >= TABLET_WIDTH, twoColumns: width >= TWO_COLUMNS_WIDTH };
}
