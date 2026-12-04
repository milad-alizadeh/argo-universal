import { describe, expect, it } from 'vitest';
import { type ChangesItems, changesItems, diffsLoading } from './changes-items';
import type { ChangedFile } from './changes-view-props';

const loading = { pages: [], loading: true };

const settled = { pages: [[]] };

describe('diffs loading', () => {
  it('is true while an open file has a page on its way', () => {
    expect(diffsLoading({ '/a': loading }, new Set())).toBe(true);
  });

  it('is false while only a folded file has a page on its way', () => {
    expect(diffsLoading({ '/a': loading }, new Set(['/a']))).toBe(false);
  });

  it('is true while any open file loads, however many are folded', () => {
    const diffs = { '/a': loading, '/b': loading, '/c': settled };

    expect(diffsLoading(diffs, new Set(['/a']))).toBe(true);
  });

  it('is false once every diff has settled', () => {
    expect(diffsLoading({ '/a': settled }, new Set())).toBe(false);
  });
});

const file = (path: string): ChangedFile => ({
  path,
  operation: 'modify',
  added: 1,
  removed: 1,
});

const listOf = (paths: string[], folded: string[]): ChangesItems =>
  changesItems(paths.map(file), {
    folded: new Set(folded),
    diffs: Object.fromEntries(paths.map((path) => [path, settled])),
    lines: new Set(),
  });

const stickyKeys = (paths: string[], folded: string[]): string[] => {
  const { items, sticky } = listOf(paths, folded);

  return sticky.map((index) => items[index]?.key ?? '');
};

describe('sticky items', () => {
  it("are each open file's header and end", () => {
    expect(stickyKeys(['/a', '/b'], [])).toEqual([
      'header:/a',
      'end:/a',
      'header:/b',
      'end:/b',
    ]);
  });

  it('leave out folded files, which have nothing to stick over (#2903)', () => {
    expect(stickyKeys(['/a', '/b', '/c'], ['/a', '/c'])).toEqual([
      'header:/b',
      'end:/b',
    ]);
  });
});

// A row the list has not drawn can neither stick nor push the stuck header off (#1895).
it("keeps every header and every opened file's end drawn", () => {
  expect(listOf(['/a', '/b'], ['/a']).drawn).toEqual([
    'header:/a',
    'header:/b',
    'end:/b',
  ]);
});
