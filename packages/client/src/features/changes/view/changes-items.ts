import { isImagePath, isSvgPath } from './changes-images';
import type { ChangedFile, FileDiffPages } from './changes-view-props';
import { idle, settled } from './diff-pages-state';

/*
 * The Changes list as one flat list, so each file's header can stick to the top while its own diff scrolls under it:
 * a header per file, a separator between files, and under an opened file one row of every loaded page of its diff, so
 * the whole file scrolls sideways as one, then a status row when the load failed or the file has no lines to show. A
 * drawn `more` row, where a file's next page would go, asks for that page: the list draws rows only near the viewport.
 * Headers are always drawn, so they ask for nothing. Each file ends with an empty `end` row, where an opened file's
 * header stops sticking.
 *
 * Every file holds the same rows whether it is open or folded and however many pages have loaded: a row with nothing
 * to show is an empty `gap`. A fold or a page then moves no other row to a new place in the list, and the list draws
 * again only the rows whose items changed. A row moved to a new place draws again, and every header and end is always
 * drawn (#1895), so with hundreds of files one press drew them all.
 */
export type ChangesItem =
  | { kind: 'pendingHeader'; key: string; file: ChangedFile }
  | { kind: 'pendingBody'; key: string; file: ChangedFile }
  | { kind: 'separator'; key: string }
  | { kind: 'end'; key: string; path: string }
  | { kind: 'gap'; key: string }
  | ({ kind: 'header'; key: string; file: ChangedFile } & HeaderMarks)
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
  // The rows the list keeps drawn, wherever it is scrolled: every header and every end.
  drawn: string[];
}

/*
 * What a file's header shows of the reader's choices. They sit on the header's own item, so a press changes that one
 * item and the list draws that one row again; every other header and end stays drawn as it was (#1895).
 */
interface HeaderMarks {
  loading: boolean;
  open: boolean;
  viewed: boolean;
  // An SVG shown as its lines rather than drawn.
  lines: boolean;
}

type Diffs = Readonly<Record<string, FileDiffPages>>;

export type Lists = {
  folded: ReadonlySet<string>;
  viewed: ReadonlySet<string>;
  diffs: Diffs;
  // The SVGs shown as their lines rather than drawn.
  lines: ReadonlySet<string>;
  // Files that already entered the list stay in place if unfolded while their diff loads.
  shown?: ReadonlySet<string>;
};

const hasLines = (diff: FileDiffPages): boolean =>
  diff.pages.some((hunks) => hunks.length > 0);

// A file's diff has something to say below its pages: nothing is said while it loads.
const needsStatus = (diff: FileDiffPages): boolean =>
  diff.loadError !== undefined || (settled(diff) && !hasLines(diff));

// A file's place for one kind of row, empty while that row has nothing to show.
const gap = (slot: string, path: string): ChangesItem => ({
  kind: 'gap',
  key: `${slot}:${path}`,
});

export const headerKey = (path: string): string => `header:${path}`;

const separatorBefore = (file: ChangedFile, index: number): ChangesItem[] =>
  index > 0 ? [{ kind: 'separator', key: `separator:${file.path}` }] : [];

const headerItem = (
  file: ChangedFile,
  lists: Lists,
  loading: boolean,
): ChangesItem => ({
  loading,
  kind: 'header',
  key: headerKey(file.path),
  file,
  open: !lists.folded.has(file.path),
  viewed: lists.viewed.has(file.path),
  lines: lists.lines.has(file.path),
});

// An image is drawn in place of its diff, unless it is an SVG asked to show its lines.
const drawsImage = (path: string, lines: ReadonlySet<string>): boolean =>
  isImagePath(path) && !(isSvgPath(path) && lines.has(path));

/*
 * The pages so far in one row, so a new page grows it and its lines scroll sideways with the rest of the file. A
 * changed image is drawn there instead, carrying its file's diff so a failed image falls back to the row the diff
 * would have drawn.
 */
function bodyItem(
  file: ChangedFile,
  diff: FileDiffPages,
  image: boolean,
): ChangesItem {
  const key = `body:${file.path}`;

  if (image) return { kind: 'image', key, file, diff };

  return hasLines(diff)
    ? { kind: 'lines', key, file, pages: diff.pages }
    : gap('body', file.path);
}

const moreItem = (file: ChangedFile, diff: FileDiffPages): ChangesItem =>
  idle(diff) && diff.more
    ? {
        kind: 'more',
        key: `more:${file.path}`,
        file,
        nextPages: diff.pages.length + 1,
      }
    : gap('more', file.path);

const statusItem = (file: ChangedFile, diff: FileDiffPages): ChangesItem =>
  needsStatus(diff)
    ? { kind: 'status', key: `status:${file.path}`, file, diff }
    : gap('status', file.path);

// Where an opened file's header is pushed off and stops sticking, so it never hangs over the folded files below.
const endItem = (file: ChangedFile): ChangesItem => ({
  kind: 'end',
  key: `end:${file.path}`,
  path: file.path,
});

// Reserve space on first display only. A reopen animates from zero when the body arrives.
function diffItems(
  file: ChangedFile,
  lists: Lists,
  { diff, reserve }: { diff: FileDiffPages | undefined; reserve: boolean },
): ChangesItem[] {
  const { path } = file;

  if (!diff)
    return [
      reserve
        ? { kind: 'pendingBody', key: `body:${path}`, file }
        : gap('body', path),
      gap('more', path),
      gap('status', path),
    ];

  const image = drawsImage(path, lists.lines);

  return [
    bodyItem(file, diff, image),
    image ? gap('more', path) : moreItem(file, diff),
    image ? gap('status', path) : statusItem(file, diff),
  ];
}

// A cached page stays usable during refresh. An error also settles the first read.
function firstPage(diffs: Diffs, path: string): FileDiffPages | undefined {
  const diff = Object.hasOwn(diffs, path) ? diffs[path] : undefined;

  return diff?.loading && !diff.pages.length ? undefined : diff;
}

// Keep every index stable when later files finish first. Reopened files keep their controls.
function fileItems(
  file: ChangedFile,
  lists: Lists,
  index: number,
): ChangesItem[] {
  const { path } = file;
  const folded = lists.folded.has(path);
  const diff = folded ? undefined : firstPage(lists.diffs, path);
  const loading = !folded && !diff;
  const reserve = loading && !lists.shown?.has(path);

  return [
    ...separatorBefore(file, index),
    reserve
      ? { kind: 'pendingHeader', key: headerKey(path), file }
      : headerItem(file, lists, loading),
    ...diffItems(file, lists, { diff, reserve }),
    endItem(file),
  ];
}

// No SVG shows its lines: every one is drawn.
export const noLines: ReadonlySet<string> = new Set();

export function changesItems(
  files: readonly ChangedFile[],
  lists: Lists,
): ChangesItems {
  const items = files.flatMap((file, index) => fileItems(file, lists, index));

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

// Builds the list's items while keeping unchanged rows' identity and remembering files that have entered the list.
export function changesItemsKeeper(): (
  files: readonly ChangedFile[],
  lists: Omit<Lists, 'shown'>,
) => ChangesItems {
  let last = new Map<string, ChangesItem>();
  let shown = new Set<string>();

  return (files, lists) => {
    const next = changesItems(files, { ...lists, shown });

    const kept = next.items.map((item) => {
      const previous = last.get(item.key);

      return previous && sameItem(previous, item) ? previous : item;
    });

    last = new Map(kept.map((item) => [item.key, item]));

    shown = new Set(
      kept.flatMap((item) => (item.kind === 'header' ? [item.file.path] : [])),
    );

    return { ...next, items: kept };
  };
}

// The list makes only a drawn row stick or push, and a row scrolled back to in one jump may not be drawn yet (#1895).
const alwaysDrawn = (item: ChangesItem): boolean =>
  item.kind === 'pendingHeader' ||
  item.kind === 'header' ||
  item.kind === 'end';

const sticks = (item: ChangesItem, folded: ReadonlySet<string>): boolean =>
  (item.kind === 'end' && !folded.has(item.path)) ||
  ((item.kind === 'pendingHeader' || item.kind === 'header') &&
    !folded.has(item.file.path));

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
