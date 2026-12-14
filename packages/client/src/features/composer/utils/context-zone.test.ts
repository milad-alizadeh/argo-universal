import { expect, it } from 'vitest';
import { contextZone, smartZoneBoundaryPercent } from './status';

// The smart zone ends at a token count, so the same history reads the same on every window size.
it.each([
  { used: 60_000, size: 200_000, zone: 'smart' },
  { used: 60_000, size: 1_000_000, zone: 'smart' },
  { used: 99_999, size: 1_000_000, zone: 'smart' },
  { used: 100_000, size: 1_000_000, zone: 'dumb' },
  { used: 120_000, size: 200_000, zone: 'dumb' },
])('$used of $size tokens is the $zone zone', ({ used, zone }) => {
  expect(contextZone({ used })).toBe(zone);
});

it('marks where the smart zone ends along the window', () => {
  expect(smartZoneBoundaryPercent({ size: 200_000 })).toBe(50);
  expect(smartZoneBoundaryPercent({ size: 1_000_000 })).toBe(10);
});

it('marks nothing when the whole window is smart', () => {
  expect(smartZoneBoundaryPercent({ size: 64_000 })).toBeUndefined();
});
