import { afterEach, expect, it, vi } from 'vitest';
import type { HeldTouch } from './idb-client';
import { liveTouch } from './live-touch';
import type { DevicePoint } from './simulator-ports';

type Sent = [string, number, number];

interface RecordingDevice {
  sent: Sent[];
  down: (point: DevicePoint) => HeldTouch;
}

function recordingDevice(): RecordingDevice {
  const sent: Sent[] = [];

  return {
    sent,
    down: ({ x, y }) => {
      sent.push(['down', x, y]);

      return {
        move: (to) => void sent.push(['move', to.x, to.y]),
        up: async (to) => void sent.push(['up', to.x, to.y]),
      };
    },
  };
}

afterEach(() => vi.useRealTimers());

it('sends each move to the device while the finger is still down', async () => {
  const device = recordingDevice();
  const touch = liveTouch(device.down);

  await touch('down', { x: 200, y: 700 });
  await touch('move', { x: 200, y: 600 });
  await touch('move', { x: 200, y: 400 });

  expect(device.sent).toEqual([
    ['down', 200, 700],
    ['move', 200, 600],
    ['move', 200, 400],
  ]);

  await touch('up', { x: 200, y: 380 });

  expect(device.sent.at(-1)).toEqual(['up', 200, 380]);
});

it('drops a move or lift that arrives with no finger down', async () => {
  const device = recordingDevice();
  const touch = liveTouch(device.down);

  await touch('move', { x: 1, y: 1 });
  await touch('up', { x: 1, y: 1 });
  await touch('down', { x: 2, y: 2 });
  await touch('up', { x: 3, y: 3 });
  await touch('move', { x: 4, y: 4 });

  expect(device.sent).toEqual([
    ['down', 2, 2],
    ['up', 3, 3],
  ]);
});

it('lifts a finger left down where it last was before a new press', async () => {
  const device = recordingDevice();
  const touch = liveTouch(device.down);

  await touch('down', { x: 1, y: 1 });
  await touch('move', { x: 5, y: 5 });
  await touch('down', { x: 9, y: 9 });

  expect(device.sent).toEqual([
    ['down', 1, 1],
    ['move', 5, 5],
    ['up', 5, 5],
    ['down', 9, 9],
  ]);
});

it('lifts a finger whose viewer went quiet, so the device is not held', async () => {
  vi.useFakeTimers();

  const device = recordingDevice();
  const touch = liveTouch(device.down, 1_000);

  await touch('down', { x: 1, y: 1 });
  vi.advanceTimersByTime(900);
  await touch('move', { x: 2, y: 2 });
  vi.advanceTimersByTime(900);

  expect(device.sent.at(-1)).toEqual(['move', 2, 2]);

  vi.advanceTimersByTime(200);

  expect(device.sent.at(-1)).toEqual(['up', 2, 2]);
});
