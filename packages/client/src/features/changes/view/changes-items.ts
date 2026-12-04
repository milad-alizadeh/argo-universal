import { isImagePath, isSvgPath } from './changes-images';
import type { ChangedFile, FileDiffPages } from './changes-view-props';
import { idle, settled } from './diff-pages-state';

/*
 * The Changes list as one flat list, so each file's header can stick to the top while its own diff scrolls under it:
 * a header per file, a separator between files, and under an opened file one row of every loaded page of its diff, so
 * the whole file scrolls sideways as one, then a status row when the load failed or the file has no lines to show. A
 * drawn `more` row, where a file's next page would go, asks for that page: the list draws rows only near the viewport.
 * Headers are always drawn, so they ask for nothing. An opened file ends with an empty `end` row, where its header
 * stops sticking.
 */
export type ChangesItem =
  | { kind: 'separator'; key: string }
  | { kind: 'end'; key: string }
  | { kind: 'header'; key: string; file: ChangedFile }
  | {
      kind: 'lines';
      key: string;
      file: ChangedFile;
      pages: FileDiffPages['pages'];
    }
  | { kind: 'more'; key: string; file: ChangedFile; nextPages: number }
  | { kind: 'status'; key: string; file: ChangedFile; diff: FileDiffPages }
  | { kind: 'image'; key: string; file: ChangedFile; diff: FileDiffPages };

// The items under a file's header; the rest are the list's own parts.
const diffKinds = ['lines', 'more', 'status', 'image'] as const;

export type DiffItem = Extract<
  ChangesItem,
  { kind: (typeof diffKinds)[number] }
>;

const diffKindSet: ReadonlySet<ChangesItem['kind']> = new Set(diffKinds);

export const isDiffItem = (item: ChangesItem): item is DiffItem =>
  diffKindSet.has(item.kind);

export interface ChangesItems {
  items: ChangesItem[];
  // The places in `items` of the opened files' headers and ends.
  sticky: number[];
  // The rows the list keeps drawn, wherever it is scrolled: every header and every opened file's end.
  drawn: string[];
}

type Diffs = Readonly<Record<string, FileDiffPages>>;

export type Lists = {
  folded: ReadonlySet<string>;
  diffs: Diffs;
  // The SVGs shown as their lines rather than drawn.
  lines: ReadonlySet<string>;
};

const hasLines = (diff: FileDiffPages): boolean =>
  diff.pages.some((hunks) => hunks.length > 0);

// A file's diff has something to say below its pages: nothing is said while it loads.
const needsStatus = (diff: FileDiffPages): boolean =>
  diff.loadError !== undefined || (settled(diff) && !hasLines(diff));

// The pages so far in one row: each new page grows it, and its lines scroll sideways with the rest of the file.
const linesItems = (file: ChangedFile, diff: FileDiffPages): ChangesItem[] =>
  hasLines(diff)
    ? [{ kind: 'lines', key: `lines:${file.path}`, file, pages: diff.pages }]
    : [];

const moreItems = (file: ChangedFile, diff: FileDiffPages): ChangesItem[] =>
  idle(diff) && diff.more
    ? [
        {
          kind: 'more',
          key: `more:${file.path}`,
          file,
          nextPages: diff.pages.length + 1,
        },
      ]
    : [];

const statusItems = (file: ChangedFile, diff: FileDiffPages): ChangesItem[] =>
  needsStatus(diff)
    ? [{ kind: 'status', key: `status:${file.path}`, file, diff }]
    : [];

const diffItems = (file: ChangedFile, diff?: FileDiffPages): ChangesItem[] =>
  diff
    ? [
        ...linesItems(file, diff),
        ...moreItems(file, diff),
        ...statusItems(file, diff),
      ]
    : [];

export const headerKey = (path: string): string => `header:${path}`;

const separatorBefore = (file: ChangedFile, index: number): ChangesItem[] =>
  index > 0 ? [{ kind: 'separator', key: `separator:${file.path}` }] : [];

const headerItem = (file: ChangedFile): ChangesItem => ({
  kind: 'header',
  key: headerKey(file.path),
  file,
});

// An image is drawn in place of its diff, unless it is an SVG asked to show its lines.
const drawsImage = (path: string, lines: ReadonlySet<string>): boolean =>
  isImagePath(path) && !(isSvgPath(path) && lines.has(path));

// The image row carries its file's diff, so a failed image falls back to the row the diff would have drawn.
const imageItems = (file: ChangedFile, diff?: FileDiffPages): ChangesItem[] =>
  diff ? [{ kind: 'image', key: `image:${file.path}`, file, diff }] : [];

// Where an opened file's header is pushed off and stops sticking, so it never hangs over the folded files below.
const endItem = (file: ChangedFile): ChangesItem => ({
  kind: 'end',
  key: `end:${file.path}`,
});

function openedItems(file: ChangedFile, lists: Lists): ChangesItem[] {
  if (lists.folded.has(file.path)) return [];
  const diff = lists.diffs[file.path];

  return [
    ...(drawsImage(file.path, lists.lines)
      ? imageItems(file, diff)
      : diffItems(file, diff)),
    endItem(file),
  ];
}

// Open files enter the list with their first diff page or its error.
function readyFile(
  { path }: ChangedFile,
  { folded, diffs }: Pick<Lists, 'folded' | 'diffs'>,
): boolean {
  if (folded.has(path)) return true;

  return Object.hasOwn(diffs, path) && firstPageReady(diffs[path]);
}

function firstPageReady(diff: FileDiffPages | undefined): boolean {
  if (!diff) return false;

  return !diff.loading || diff.pages.length > 0;
}

const allItems = (files: readonly ChangedFile[], lists: Lists): ChangesItem[] =>
  files.flatMap((file, index): ChangesItem[] => [
    ...separatorBefore(file, index),
    headerItem(file),
    ...openedItems(file, lists),
  ]);

// No SVG shows its lines: every one is drawn.
export const noLines: ReadonlySet<string> = new Set();

export function changesItems(
  files: readonly ChangedFile[],
  lists: Lists,
): ChangesItems {
  const ready = files.filter((file) => readyFile(file, lists));
  const items = allItems(ready, lists);

  return {
    items,
    sticky: stickyIndices(items, lists.folded),
    drawn: items.flatMap((item) => (alwaysDrawn(item) ? [item.key] : [])),
  };
}

function sameItem(kept: ChangesItem, item: ChangesItem): boolean {
  const fields = new Map(Object.entries(kept));

  return Object.entries(item).every(
    ([field, value]) => fields.get(field) === value,
  );
}

// The last draw's item for any key whose fields are unchanged, so a diff page landing redraws only its own file's rows.
export function itemKeeper(): (items: ChangesItem[]) => ChangesItem[] {
  let last = new Map<string, ChangesItem>();

  return (items) => {
    const kept = items.map((item) => {
      const previous = last.get(item.key);

      return previous && sameItem(previous, item) ? previous : item;
    });

    last = new Map(kept.map((item) => [item.key, item]));

    return kept;
  };
}

// The list makes only a drawn row stick or push, and a row scrolled back to in one jump may not be drawn yet (#1895).
const alwaysDrawn = (item: ChangesItem): boolean =>
  item.kind === 'header' || item.kind === 'end';

const sticks = (item: ChangesItem, folded: ReadonlySet<string>): boolean =>
  item.kind === 'end' ||
  (item.kind === 'header' && !folded.has(item.file.path));

/*
 * A folded file has nothing under its header to stick over, so its header stays in its place. On the web each handoff
 * between stuck headers is pushed by script a frame behind the browser's scroll, so a run of folded headers that each
 * stuck would jitter on every row (#2903).
 */
const stickyIndices = (
  items: readonly ChangesItem[],
  folded: ReadonlySet<string>,
): number[] =>
  items.flatMap((item, index) => (sticks(item, folded) ? [index] : []));

/*
 * Some open file's diff has a page on its way: the list says so once, at its end. A folded file draws no rows, so
 * its diff loading says nothing.
 */
export const diffsLoading = (
  diffs: Diffs,
  folded: ReadonlySet<string>,
): boolean =>
  Object.entries(diffs).some(
    ([path, diff]) => diff.loading && !folded.has(path),
  );
