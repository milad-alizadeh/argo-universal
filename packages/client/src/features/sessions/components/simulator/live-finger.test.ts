import { expect, it } from 'vitest';
import { inOrder, LiveFinger } from './live-finger';
import type { ScreenTouch } from './simulator-screen-props';

it('sends a drag to the device as it happens: down, each move, then up', () => {
  const finger = new LiveFinger();

  expect(finger.press({ x: 0.5, y: 0.8 })).toEqual({
    phase: 'down',
    point: { x: 0.5, y: 0.8 },
  });
  expect(finger.move({ x: 0.5, y: 0.6 })).toEqual({
    phase: 'move',
    point: { x: 0.5, y: 0.6 },
  });
  expect(finger.move({ x: 0.5, y: 0.3 })).toEqual({
    phase: 'move',
    point: { x: 0.5, y: 0.3 },
  });
  expect(finger.release({ x: 0.5, y: 0.25 })).toEqual({
    phase: 'up',
    point: { x: 0.5, y: 0.25 },
  });
});

it('sends nothing for a pointer that moves over the picture without pressing', () => {
  const finger = new LiveFinger();

  expect(finger.move({ x: 0.2, y: 0.2 })).toBeUndefined();
  expect(finger.release({ x: 0.2, y: 0.2 })).toBeUndefined();
});

it('sends no move where the finger already is, so a held finger stays a long press', () => {
  const finger = new LiveFinger();

  finger.press({ x: 0.4, y: 0.4 });

  expect(finger.move({ x: 0.4, y: 0.4 })).toBeUndefined();
});

it('lifts a finger whose pointer was cancelled where it last was', () => {
  const finger = new LiveFinger();

  finger.press({ x: 0.1, y: 0.9 });
  finger.move({ x: 0.1, y: 0.5 });

  expect(finger.cancel()).toEqual({
    phase: 'up',
    point: { x: 0.1, y: 0.5 },
  });
  expect(finger.cancel()).toBeUndefined();
});

it('sends each touch after the one before has landed, keeping only the newest move that waits', async () => {
  const sent: string[] = [];
  const landed: (() => void)[] = [];

  const send = inOrder(async ({ phase, point }: ScreenTouch) => {
    sent.push(`${phase} ${point.y}`);
    await new Promise<void>((resolve) => landed.push(resolve));
  });

  send({ phase: 'down', point: { x: 0.5, y: 0.8 } });
  send({ phase: 'move', point: { x: 0.5, y: 0.7 } });
  send({ phase: 'move', point: { x: 0.5, y: 0.6 } });
  send({ phase: 'up', point: { x: 0.5, y: 0.6 } });

  expect(sent).toEqual(['down 0.8']);

  for (let step = 0; step < 3; step += 1) {
    landed.shift()?.();
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  expect(sent).toEqual(['down 0.8', 'move 0.6', 'up 0.6']);
});
