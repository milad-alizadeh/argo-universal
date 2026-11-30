import { describe, expect, it } from 'vitest';
import { sameBands } from './band-voices';

describe('sameBands', () => {
  it.each([
    { name: 'the same levels', held: [0, 0.5], read: [0, 0.5], same: true },
    {
      name: 'a level that moved',
      held: [0, 0.5],
      read: [0, 0.75],
      same: false,
    },
    { name: 'bands not held yet', held: [], read: [0, 0], same: false },
  ])('$name', ({ held, read, same }) => {
    expect(sameBands(held, new Float32Array(read))).toBe(same);
  });
});
