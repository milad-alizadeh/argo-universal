import type { ViewStyle } from 'react-native';
import { describe, expect, it } from 'vitest';
import {
  arrives,
  screenPlacement,
  type SlidePlaces,
} from './sheet-slide-places';

const width = 400;

const slideOf = (from: number, to: number, settled = false): SlidePlaces => ({
  places: { from, to },
  settled,
});

const at = (translateX: number): ViewStyle => ({
  transform: [{ translateX }],
});

describe('the Android sheet slide', () => {
  it('slides the screen gone to in from its side', () => {
    expect(screenPlacement(slideOf(0, 1), 1, width).travel).toEqual({
      from: at(0),
      to: at(-width),
    });
  });

  it('slides the screen left out of the middle', () => {
    expect(screenPlacement(slideOf(0, 1), 0, width).travel).toEqual({
      from: at(0),
      to: at(-width),
    });
  });

  it('leaves the screens between two far places parked off screen', () => {
    expect(screenPlacement(slideOf(0, 3), 1, width)).toEqual({
      rest: at(-2 * width),
    });
  });

  it('gives a settled screen no travel, so a new width does not replay the slide', () => {
    expect(screenPlacement(slideOf(0, 1, true), 1, width)).toEqual({
      rest: at(-width),
    });
  });

  it('slides a screen back from the middle when a pop interrupts its push', () => {
    expect(screenPlacement(slideOf(1, 0), 1, width).travel).toEqual({
      from: at(-width),
      to: at(0),
    });
  });

  it('has the screen gone to report the end', () => {
    expect(arrives(slideOf(0, 2), 2)).toBe(true);
  });

  it('has the screen left report no end', () => {
    expect(arrives(slideOf(0, 2), 0)).toBe(false);
  });

  it('has a settled slide report no end', () => {
    expect(arrives(slideOf(0, 2, true), 2)).toBe(false);
  });
});
