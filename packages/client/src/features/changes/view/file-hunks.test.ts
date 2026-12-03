import { describe, expect, it } from 'vitest';
import type { FileDiff } from '#features/feed';
import { fileHunks } from './file-hunks';

type Hunk = FileDiff['hunks'][number];

const line = (text: string): Hunk['lines'][number] => ({
  kind: 'added',
  number: 1,
  text,
});

const hunk = (header: string, ...texts: string[]): Hunk => ({
  header,
  lines: texts.map(line),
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

  it('keeps a page whole hunk by hunk, and skips an empty page', () => {
    const page = [hunk('@@ a', 'one'), hunk('@@ b', 'two')];

    expect(fileHunks([page, []])).toEqual(page);
  });
});
