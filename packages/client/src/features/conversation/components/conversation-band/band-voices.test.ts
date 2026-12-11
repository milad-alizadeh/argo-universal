import { describe, expect, it } from 'vitest';
import { sameVoices } from './band-voices';

interface Read {
  input: Float32Array;
  output: Float32Array;
}

const read = (input: number[], output: number[]): Read => ({
  input: new Float32Array(input),
  output: new Float32Array(output),
});

describe('sameVoices', () => {
  it.each([
    {
      name: 'the same levels',
      held: { user: [0, 0.5], agent: [0.25, 0] },
      next: read([0, 0.5], [0.25, 0]),
      same: true,
    },
    {
      name: "the person's level moved",
      held: { user: [0, 0.5], agent: [0.25, 0] },
      next: read([0, 0.75], [0.25, 0]),
      same: false,
    },
    {
      name: "the Agent's level moved",
      held: { user: [0, 0.5], agent: [0.25, 0] },
      next: read([0, 0.5], [0.5, 0]),
      same: false,
    },
    {
      name: 'nothing held yet',
      held: { user: [], agent: [] },
      next: read([0, 0], [0, 0]),
      same: false,
    },
  ])('$name', ({ held, next, same }) => {
    expect(sameVoices(held, next)).toBe(same);
  });
});
