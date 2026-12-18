import type { ViewStyle } from 'react-native';

/*
 * The transition rather than the places: which place the sheet is leaving and which it is going to. Every
 * page reads the same pair and works out where it stands, so only the two places the reader travels between
 * ever move, however many places apart they sit.
 */
export interface Places {
  from: number;
  to: number;
}

export interface SlidePlaces {
  places: Places;
  // Whether the pages are standing still. A pushed page draws its own rows only once it has stopped moving.
  settled: boolean;
}

export interface ScreenPlacement {
  rest: ViewStyle;
  // Where a travelling page sets off from and comes to rest; none for a page standing still.
  travel?: { from: ViewStyle; to: ViewStyle };
}

/*
 * Where a page stands, in screen widths from the one the reader is on: nought for that page, and a whole
 * width to one side or the other for every other page, whichever side it lies on.
 */
const restOf = (index: number, places: Places): number =>
  Math.sign(index - places.to);

// Where a travelling page sets off from: the page being gone to from its side, the page being left from the middle.
const startOf = (index: number, places: Places): number =>
  index === places.to ? Math.sign(index - places.from) : 0;

const travels = (index: number, slide: SlidePlaces): boolean =>
  !slide.settled && (index === slide.places.from || index === slide.places.to);

/*
 * Only the page being left and the page being gone to travel; the rest are already parked off screen and stay
 * there. A settled page has no travel, so a new width cannot replay the last slide.
 */
export function screenPlacement(
  slide: SlidePlaces,
  index: number,
  width: number,
): ScreenPlacement {
  // The pages are laid out side by side, so a page's own place in the row comes off where it is to stand.
  const at = (offset: number): ViewStyle => ({
    transform: [{ translateX: (offset - index) * width }],
  });

  const rest = at(restOf(index, slide.places));

  if (!travels(index, slide)) return { rest };

  return { rest, travel: { from: at(startOf(index, slide.places)), to: rest } };
}

// The page being gone to reports the slide's end; an interrupted slide reports none, so its placeholder stays up.
export const arrives = (slide: SlidePlaces, index: number): boolean =>
  !slide.settled && index === slide.places.to;
