import { describe, expect, it } from 'vitest';
import { changesItems, diffsLoading } from './changes-items';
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

const stickyKeys = (paths: string[], folded: string[]): string[] => {
  const { items, sticky } = changesItems(paths.map(file), {
    folded: new Set(folded),
    diffs: Object.fromEntries(paths.map((path) => [path, settled])),
    lines: new Set(),
  });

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
