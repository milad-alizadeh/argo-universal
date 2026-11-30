import { afterEach, expect, it, vi } from 'vitest';
import { PhoneLevelSampler } from './phone-level-sampler';

afterEach(() => {
  vi.useRealTimers();
});

it('reads the microphone and voice levels until the peer closes', async () => {
  vi.useFakeTimers();

  const report = [
    { type: 'media-source', kind: 'audio', audioLevel: 0.04 },
    { type: 'inbound-rtp', mediaType: 'audio', audioLevel: 0.16 },
    { type: 'media-source', kind: 'video', audioLevel: 1 },
  ];

  const pending = Promise.withResolvers<typeof report>();

  const read = vi
    .fn<() => Promise<typeof report>>()
    .mockResolvedValueOnce(report)
    .mockReturnValueOnce(pending.promise);

  const levels = { input: 0, output: 0 };
  const sampler = new PhoneLevelSampler(read, levels);

  sampler.start();
  await vi.advanceTimersByTimeAsync(50);
  expect(levels).toEqual({ input: 0.04, output: 0.16 });

  await vi.advanceTimersByTimeAsync(50);
  expect(read).toHaveBeenCalledTimes(2);
  sampler.stop();

  pending.resolve(report);
  await vi.advanceTimersByTimeAsync(100);
  expect(levels).toEqual({ input: 0, output: 0 });
  expect(read).toHaveBeenCalledTimes(2);
});

it('does not start sampling if the peer closed while creating the offer', async () => {
  vi.useFakeTimers();

  const read = vi.fn<() => Promise<[]>>();
  const sampler = new PhoneLevelSampler(read, { input: 0, output: 0 });

  sampler.stop();
  sampler.start();
  await vi.advanceTimersByTimeAsync(100);
  expect(read).not.toHaveBeenCalled();
});
