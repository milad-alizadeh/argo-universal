import type { FileDiff } from '#features/feed';
import type { FileDiffPages } from './changes-view-props';

type Hunks = FileDiff['hunks'];

export type Hunk = Hunks[number];

type Line = Hunk['lines'][number];

// Where the next diff line is counted, in the old file and the new one.
type LinePlace = { oldLine: number; newLine: number };

const hunkStart = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function placeOf(header: string): LinePlace | undefined {
  const match = hunkStart.exec(header);
  const oldLine = Number(match?.[1]);
  const newLine = Number(match?.[2]);

  if (!Number.isInteger(oldLine) || !Number.isInteger(newLine))
    return undefined;

  return { oldLine, newLine };
}

function advanced(place: LinePlace, line: Line): LinePlace {
  switch (line.kind) {
    case 'added':
      return { ...place, newLine: place.newLine + 1 };
    case 'removed':
      return { ...place, oldLine: place.oldLine + 1 };
    case 'context':
      return { oldLine: place.oldLine + 1, newLine: place.newLine + 1 };
    case 'note':
      return place;
  }
}

function placeAfter(hunk: Hunk): LinePlace | undefined {
  const start = placeOf(hunk.header);

  if (!start) return undefined;

  return hunk.lines.reduce(advanced, start);
}

/*
 * A page that ends inside a hunk numbers the rest from the cut, so the headers differ. The rest
 * still belongs to that hunk when its line numbers carry on, and only then: a later hunk is left
 * apart, which is what draws the gap between hunks.
 */
function sameCut(last: Hunk, first: Hunk): boolean {
  if (last.header === first.header) return true;

  const after = placeAfter(last);
  const start = placeOf(first.header);

  return (
    after !== undefined &&
    start !== undefined &&
    after.oldLine === start.oldLine &&
    after.newLine === start.newLine
  );
}

function joinPage(joined: Hunk[], page: Hunks): Hunk[] {
  const [first, ...rest] = page;
  const last = joined.at(-1);

  if (!first || !last || !sameCut(last, first)) return [...joined, ...page];

  return [
    ...joined.slice(0, -1),
    { ...last, lines: [...last.lines, ...first.lines] },
    ...rest,
  ];
}

// A file's hunks from its loaded pages, each hunk whole again where a page cut it.
export function fileHunks(pages: FileDiffPages['pages']): Hunks {
  const cached = hunksByPages.get(pages);

  if (cached !== undefined) return cached;

  const hunks = pages.reduce<Hunk[]>(joinPage, []);
  hunksByPages.set(pages, hunks);

  return hunks;
}

const hunksByPages = new WeakMap<FileDiffPages['pages'], Hunks>();
