import { expect, it } from 'vitest';
import { canvasPixels } from './frame-decoder';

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
