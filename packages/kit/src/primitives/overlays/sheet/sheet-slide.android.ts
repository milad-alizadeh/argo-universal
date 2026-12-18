import { useCallback, useState } from 'react';
import type { ViewStyle } from 'react-native';
import { useReducedMotion, type CSSStyle } from 'react-native-reanimated';
import { cssBezier } from '../../../bezier-easing';
import {
  screenPlacement,
  type Places,
  type SlidePlaces,
} from './sheet-slide-places';

/*
 * Android's own page transition: 300ms on the platform's standard curve, the motion a Fragment or a
 * Compose destination slides across with. A spring carried the page for 860ms instead — three times
 * longer than anything else on the platform, and long enough that its tail was still moving when the
 * page's list mounted into it (owner, 2026-10-21).
 */
// Material’s standard easing, the curve Compose calls FastOutSlowIn.
const fastOut = 0.4,
  slowIn = 0.2;

const standardEasing = cssBezier({ x1: fastOut, y1: 0, x2: slowIn, y2: 1 });

const slideMilliseconds = 300;

export interface Slide extends SlidePlaces {
  // The slide's own end, rather than a guess at how long it takes: the page swaps its placeholder for its rows once the motion stops.
  settle: () => void;
}

/*
 * A slide interrupted part way is taken from the place it was going to rather than the point it had reached:
 * the pair of places is what each page animates between, and there is no pair to be read off a page halfway
 * across. The pages that are not of that pair take their new place on the frame the travel starts, both of
 * them off screen, so nothing of the jump is seen. Under Reduce Motion the pages jump and are settled at once.
 */
export function useSlide(slot: number): Slide {
  const reducedMotion = useReducedMotion();
  const [places, setPlaces] = useState<Places>({ from: slot, to: slot });
  const [settled, setSettled] = useState(true);
  const settle = useCallback(() => setSettled(true), []);

  if (places.to !== slot) {
    setPlaces({ from: places.to, to: slot });
    setSettled(reducedMotion);
  }

  return { places, settled, settle };
}

export function screenSlideStyle(
  slide: Slide,
  index: number,
  width: number,
): CSSStyle<ViewStyle> {
  const { rest, travel } = screenPlacement(slide, index, width);

  if (travel === undefined) return rest;

  return {
    ...rest,
    animationName: travel,
    animationDuration: slideMilliseconds,
    animationTimingFunction: standardEasing,
  };
}
