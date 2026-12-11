import { describe, expect, it } from 'vitest';
import { fileHunks, type Hunk } from './file-hunks';

const line = (
  text: string,
  kind: Hunk['lines'][number]['kind'] = 'added',
): Hunk['lines'][number] => ({
  kind,
  number: 1,
  text,
});

const hunk = (header: string, ...texts: string[]): Hunk => ({
  header,
  lines: texts.map((text) => line(text)),
});

const cut = (header: string, ...lines: Hunk['lines']): Hunk => ({
  header,
  lines,
});

describe('file hunks', () => {
  it('joins a hunk a page cut in two', () => {
    const pages = [
      [hunk('@@ a', 'one')],
      [hunk('@@ a', 'two'), hunk('@@ b', 'three')],
    ];

    expect(fileHunks(pages)).toEqual([
      hunk('@@ a', 'one', 'two'),
      hunk('@@ b', 'three'),
    ]);
  });

  it('keeps hunks that start on a new page apart', () => {
    const pages = [[hunk('@@ a', 'one')], [hunk('@@ b', 'two')]];

    expect(fileHunks(pages)).toEqual([
      hunk('@@ a', 'one'),
      hunk('@@ b', 'two'),
    ]);
  });

  it('joins a hunk a page numbered again from the cut', () => {
    const opened = cut(
      '@@ -1,2 +1,1 @@',
      line('keep', 'context'),
      line('old', 'removed'),
    );

    const rest = cut('@@ -3,1 +2,2 @@', line('new'), line('after', 'context'));

    const apart = hunk('@@ -20,1 +19,1 @@', 'apart');

    expect(fileHunks([[opened], [rest, apart]])).toEqual([
      cut('@@ -1,2 +1,1 @@', ...opened.lines, ...rest.lines),
      apart,
    ]);
  });

  it('keeps a later hunk apart when its line numbers do not carry on', () => {
    const pages = [
      [hunk('@@ -1,1 +1,1 @@', 'one')],
      [hunk('@@ -10,1 +10,1 @@', 'ten')],
    ];

    expect(fileHunks(pages)).toEqual([
      hunk('@@ -1,1 +1,1 @@', 'one'),
      hunk('@@ -10,1 +10,1 @@', 'ten'),
    ]);
  });

  it('keeps a page whole hunk by hunk, and skips an empty page', () => {
    const page = [hunk('@@ a', 'one'), hunk('@@ b', 'two')];

    expect(fileHunks([page, []])).toEqual(page);
  });
});
