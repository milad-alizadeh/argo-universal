import { expect, it } from 'vitest';
import { canvasPixels, halvings } from './frame-decoder';

const frame = { width: 1206, height: 2622 };

it('holds one canvas pixel per screen pixel of the box the picture is shown in', () => {
  expect(canvasPixels({ width: 393, height: 854.5 }, 2, frame)).toEqual({
    width: 786,
    height: 1709,
  });
});

it('holds the frame’s own size until the canvas is laid out', () => {
  expect(canvasPixels({ width: 0, height: 0 }, 2, frame)).toEqual(frame);
});

it('halves the frame until one last draw shrinks it by less than half', () => {
  expect(halvings(frame, { width: 280, height: 609 })).toEqual([
    { width: 603, height: 1311 },
    { width: 302, height: 656 },
  ]);
});

it('draws straight onto the canvas when the frame shrinks by less than half', () => {
  expect(halvings(frame, { width: 786, height: 1709 })).toEqual([]);
});
