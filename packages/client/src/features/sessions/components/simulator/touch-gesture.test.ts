import { expect, it } from 'vitest';
import { gestureOf } from './touch-gesture';

it('reads a press that barely moves as a tap where it lifted', () => {
  expect(gestureOf({ x: 0.5, y: 0.5 }, { x: 0.505, y: 0.5 }, 80)).toEqual({
    kind: 'tap',
    at: { x: 0.505, y: 0.5 },
  });
});

it('reads a drag as one swipe whose time is kept within what the device accepts', () => {
  expect(gestureOf({ x: 0.5, y: 0.8 }, { x: 0.5, y: 0.2 }, 20)).toMatchObject({
    kind: 'swipe',
    durationMs: 100,
  });
  expect(gestureOf({ x: 0.5, y: 0.8 }, { x: 0.5, y: 0.2 }, 5000)).toMatchObject(
    {
      durationMs: 1000,
    },
  );
});

it('rounds fractional pointer event times to milliseconds accepted by the Server', () => {
  expect(
    gestureOf({ x: 0.5, y: 0.8 }, { x: 0.5, y: 0.2 }, 220.75),
  ).toMatchObject({
    kind: 'swipe',
    durationMs: 221,
  });
});
