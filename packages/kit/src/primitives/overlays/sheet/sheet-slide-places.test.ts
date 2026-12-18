import type { ViewStyle } from 'react-native';
import { describe, expect, it } from 'vitest';
import { arrives, pagePlacement, type SlidePlaces } from './sheet-slide-places';

const width = 400;

const slideOf = (from: number, to: number, settled = false): SlidePlaces => ({
  places: { from, to },
  settled,
});

const at = (translateX: number): ViewStyle => ({
  transform: [{ translateX }],
});

describe('the Android sheet slide', () => {
  it('slides the page gone to in from its side and the page left out of the middle', () => {
    const push = slideOf(0, 1);

    expect(pagePlacement(push, 1, width).travel).toEqual({
      from: at(0),
      to: at(-width),
    });
    expect(pagePlacement(push, 0, width).travel).toEqual({
      from: at(0),
      to: at(-width),
    });
  });

  it('leaves the pages between two far places parked off screen', () => {
    const jump = pagePlacement(slideOf(0, 3), 1, width);

    expect(jump.travel).toBeUndefined();
    expect(jump.rest).toEqual(at(-2 * width));
  });

  it('gives a settled page no travel, so a new width does not replay the slide', () => {
    const settled = slideOf(0, 1, true);

    expect(pagePlacement(settled, 0, width).travel).toBeUndefined();
    expect(pagePlacement(settled, 1, width)).toEqual({ rest: at(-width) });
  });

  it('gives a page a new travel when a slide back interrupts it', () => {
    expect(pagePlacement(slideOf(1, 0), 1, width).travel).not.toEqual(
      pagePlacement(slideOf(0, 1), 1, width).travel,
    );
  });

  it('has only the page gone to report the end, and only while sliding', () => {
    expect(arrives(slideOf(0, 2), 2)).toBe(true);
    expect(arrives(slideOf(0, 2), 0)).toBe(false);
    expect(arrives(slideOf(0, 2, true), 2)).toBe(false);
  });
});
