import { expect, it } from 'vitest';
import type { PeachFrame } from './peach-ports';
import { FrameQueue } from './peach-video';

const frame = (byte: number, keyframe = false): PeachFrame => ({
  width: 2,
  height: 2,
  keyframe,
  data: new Uint8Array([byte]),
});

const taken = async (queue: FrameQueue): Promise<number | undefined> =>
  (await queue.take(1))?.data[0];

it('gives frames in order from the first keyframe', async () => {
  const queue = new FrameQueue();

  queue.push(frame(1));
  queue.push(frame(2, true));
  queue.push(frame(3));

  expect([await taken(queue), await taken(queue), await taken(queue)]).toEqual([
    2,
    3,
    undefined,
  ]);
});

it('drops what waits for a slow viewer and goes on from the next keyframe', async () => {
  const queue = new FrameQueue();

  queue.push(frame(0, true));

  for (let byte = 1; byte <= 40; byte += 1) queue.push(frame(byte));

  queue.push(frame(41, true));

  expect([await taken(queue), await taken(queue)]).toEqual([41, undefined]);
});
