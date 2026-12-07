import { expect, it } from 'vitest';
import { swipeEvents, type HidEvent } from './idb-client';
import type { DevicePoint } from './simulator-ports';

const touch = (point: DevicePoint, direction: 'DOWN' | 'UP'): HidEvent => ({
  press: { action: { touch: { point } }, direction },
});

const pausedFor = (events: HidEvent[]): number =>
  events.reduce(
    (total, event) => total + ('delay' in event ? event.delay.duration : 0),
    0,
  );

/*
 * idb's own HIDSwipe touches the end point twice with a pause before lifting, and iOS reads that finger as stopped,
 * so a pager springs back instead of turning the page.
 */
it.each([
  { name: 'left', from: { x: 300, y: 400 }, to: { x: 100, y: 400 } },
  { name: 'right', from: { x: 100, y: 400 }, to: { x: 300, y: 400 } },
  { name: 'up', from: { x: 200, y: 700 }, to: { x: 200, y: 200 } },
])(
  'lifts a swipe $name on the touch that reaches its end, without resting there',
  ({ from, to }) => {
    const events = swipeEvents(from, to, 0.25);

    expect(events[0]).toEqual(touch(from, 'DOWN'));
    expect(events.slice(-2)).toEqual([touch(to, 'DOWN'), touch(to, 'UP')]);
    expect(events.at(-3)).toHaveProperty('delay');
    expect(pausedFor(events)).toBeCloseTo(0.25);
  },
);
