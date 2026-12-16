import { describe, expect, it } from 'vitest';
import {
  type ChangesItems,
  changesItems,
  changesItemsKeeper,
  diffsLoading,
} from './changes-items';
import type { ChangedFile, FileDiffPages } from './changes-view-props';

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
    viewed: new Set(),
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
it('keeps every header and every end drawn', () => {
  expect(listOf(['/a', '/b'], ['/a']).drawn).toEqual([
    'header:/a',
    'end:/a',
    'header:/b',
    'end:/b',
  ]);
});

const keysOf = (items: ChangesItems): string[] =>
  items.items.map(({ key }) => key);

const pagedDiff = (more: boolean): FileDiffPages => ({
  pages: [
    [
      {
        header: '@@ -1 +1 @@',
        lines: [{ kind: 'added', number: 1, text: 'line' }],
      },
    ],
  ],
  more,
});

const pagedPaths = ['/a', '/b', '/c'];

// Three settled files, the middle one with the diff given.
const listWith = (diff: FileDiffPages): ChangesItems =>
  changesItems(pagedPaths.map(file), {
    folded: new Set(),
    viewed: new Set(),
    diffs: { '/a': settled, '/b': diff, '/c': settled },
    lines: new Set(),
  });

/*
 * A row moved to a new place in the list draws again, so a fold, an opening or a landing page must leave every other
 * row where it was: with hundreds of files each press drew every header and end (#1895 keeps them drawn).
 */
describe('places in the list', () => {
  const paths = pagedPaths;

  it('stay the same when a file folds', () => {
    expect(keysOf(listOf(paths, ['/b']))).toEqual(keysOf(listOf(paths, [])));
  });

  it("stay the same when a file's last page lands", () => {
    expect(keysOf(listWith(pagedDiff(false)))).toEqual(
      keysOf(listWith(pagedDiff(true))),
    );
  });

  it('hold a folded file as its header and empty places', () => {
    const { items } = listOf(['/a'], ['/a']);

    expect(items.map(({ kind }) => kind)).toEqual([
      'header',
      'gap',
      'gap',
      'gap',
      'end',
    ]);
  });

  it('keep an already-shown file in place when it opens while its diff loads', () => {
    const files = paths.map(file);
    const keep = changesItemsKeeper();

    const collapsed = keep(files, {
      folded: new Set(paths),
      viewed: new Set(),
      diffs: {},
      lines: new Set(),
    });

    const expanded = keep(files, {
      folded: new Set(['/b', '/c']),
      viewed: new Set(),
      diffs: { '/a': loading },
      lines: new Set(),
    });

    expect(keysOf(expanded)).toEqual(keysOf(collapsed));
    expect(expanded.items[0]).toMatchObject({ kind: 'header', loading: true });
    expect(expanded.items[1]).toEqual(collapsed.items[1]);
  });

  it('reserve every slot while an earlier first page is pending', () => {
    const pending = listWith(loading);
    const ready = listWith(pagedDiff(false));

    expect(keysOf(pending)).toEqual(keysOf(ready));
    expect(pending.drawn).toEqual(ready.drawn);
    expect(pending.items).toContainEqual(
      expect.objectContaining({ kind: 'pendingHeader', key: 'header:/b' }),
    );
  });

  it('still wait for the first diff page before an unseen open file enters', () => {
    const keep = changesItemsKeeper();

    const { items } = keep([file('/a'), file('/b')], {
      folded: new Set(),
      viewed: new Set(),
      diffs: { '/a': loading, '/b': settled },
      lines: new Set(),
    });

    expect(
      items
        .filter((item) => item.kind === 'header')
        .map((item) => item.file.path),
    ).toEqual(['/b']);
  });
});
