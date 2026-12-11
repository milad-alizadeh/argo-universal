import { describe, expect, it } from 'vitest';
import { sameTreeRow, type TreeRow } from './list-tree';

const child: TreeRow = { depth: 2, through: [true, false], last: false };

const parent: TreeRow = { depth: 0, through: [], last: true, startsRail: true };

describe('sameTreeRow', () => {
  it('holds for a place rebuilt with the same lane', () => {
    expect(sameTreeRow(child, { ...child, through: [true, false] })).toBe(true);
    expect(sameTreeRow(parent, { ...parent })).toBe(true);
    expect(sameTreeRow()).toBe(true);
  });

  it.each<[string, TreeRow]>([
    ['a deeper row', { ...child, depth: 3 }],
    ['a rail that ends', { ...child, through: [true, true] }],
    ['a last child', { ...child, last: true }],
    ['a row that gained children', { ...child, startsRail: true }],
  ])('fails for %s', (_name, other) => {
    expect(sameTreeRow(child, other)).toBe(false);
  });

  it('fails for a row with no place', () => {
    expect(sameTreeRow(child)).toBe(false);
  });
});
