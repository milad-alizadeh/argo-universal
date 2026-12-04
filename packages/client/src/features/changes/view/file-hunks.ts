import type { FileDiff } from '#features/feed';
import type { FileDiffPages } from './changes-view-props';

type Hunks = FileDiff['hunks'];

export type Hunk = Hunks[number];

// A page that ends inside a hunk hands the rest of it to the next page under the same header.
function joinPage(joined: Hunk[], page: Hunks): Hunk[] {
  const [first, ...rest] = page;
  const last = joined.at(-1);

  if (!first) return joined;

  if (last?.header !== first.header) return [...joined, ...page];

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
