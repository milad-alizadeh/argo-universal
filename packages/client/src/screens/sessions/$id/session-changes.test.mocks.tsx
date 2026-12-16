import { layoutWidths } from '@repo/kit/mocks/story-layout';
import { expect, screen, waitFor, within } from 'storybook/test';
import type { FileDiff } from '#features/feed';
import { recordedFile } from '../../../../mocks/feed-edit-mock';
import { changesProps } from '../../../features/changes/view/changes-story.mocks';

const branchNames = [
  'main',
  'release/2.4',
  'feature/inspector-tabs',
  'fix/diff-scroll',
  'chore/bump-expo',
];

// The long modified file of the recorded edits.
export const largeFile = '/repo/large.txt';

export const shortFile = '/repo/src/feed.ts';

// Recorded edits: a long modified file, a short one, an added file and a deleted one, each at its own path.
const fewFiles: FileDiff[] = [
  recordedFile('agent-2', 'edit-states'),
  { ...recordedFile('agent-1'), path: shortFile },
  {
    ...recordedFile('agent-1', 'edit-and-command', 'add'),
    path: '/repo/src/new-file.ts',
  },
  recordedFile('agent-2', 'edit-states', 'delete'),
];

// One recorded edit under many paths: the same list, only longer.
const moduleFiles = (count: number): FileDiff[] =>
  Array.from({ length: count }, (_, index) => ({
    ...recordedFile('agent-1'),
    path: `/repo/src/module-${index + 1}/index.ts`,
  }));

const manyFiles = moduleFiles(60);

if (fewFiles[0]?.path !== largeFile)
  throw new Error('Recorded catalog needs the long file first');

const addedFile = fewFiles.find((file) => file.operation === 'add');

const modifiedFile = fewFiles.find((file) => file.path === shortFile);

if (!addedFile || !modifiedFile)
  throw new Error('Recorded catalog needs an added and a modified file');

export const addedPath = addedFile.path;

export const twoFiles = changesProps([addedFile, modifiedFile]);

const branchProps = { names: branchNames };

export const fewChanges = { ...changesProps(fewFiles), branches: branchProps };

export const manyChanges = changesProps(manyFiles);

// A hundred and more files, so a press has many rows it must leave alone.
export const hundredsOfChanges = changesProps(moduleFiles(120));

export const hundredsFirstFile = '/repo/src/module-1/index.ts';

const longPatchLines = 600;

export const longPatchPath = '/repo/src/large-file.ts';

const longLines = Array.from({ length: longPatchLines }, (_, index) => ({
  kind: 'added' as const,
  number: index + 1,
  text: `export const field${index} = ${index};`,
}));

export const longPatchChanges = changesProps([
  {
    ...recordedFile('agent-1'),
    path: longPatchPath,
    operation: 'add',
    added: longPatchLines,
    removed: 0,
    hunks: [{ header: `@@ -0,0 +1,${longPatchLines} @@`, lines: longLines }],
  },
]);

// Explicit fixture states: the view must not request all 600 lines as soon as it opens the file.
const longPatchPage = (start: number, end: number): FileDiff['hunks'] => [
  {
    header: `@@ -0,0 +1,${longPatchLines} @@`,
    lines: longLines.slice(start, end),
  },
];

const firstPatchPage = longPatchPage(0, 80);

const secondPatchPage = longPatchPage(80, 160);

export const longPatchDiffs = [
  { [longPatchPath]: { pages: [firstPatchPage], more: true } },
  { [longPatchPath]: { pages: [firstPatchPage, secondPatchPage], more: true } },
  {
    [longPatchPath]: {
      pages: [
        firstPatchPage,
        secondPatchPage,
        longPatchPage(160, longPatchLines),
      ],
    },
  },
];

export const noChanges = changesProps([]);

export const changesOnMain = {
  ...fewChanges,
  otherComparison: { ...noChanges, branches: branchProps },
};

export const longFileInMiddle = changesProps([
  ...fewFiles.slice(0, 2).reverse(),
  ...manyFiles.slice(0, 10),
]);

// The same file twice, as two pages can send it: the list and its counts take it once.
export const repeatedChanges = changesProps([...fewFiles, ...fewFiles]);

export const loadingChanges = { mainBranch: 'main', branches: branchProps };

const loadError = "Git couldn't find main.";

export const unloadableChanges = { ...loadingChanges, loadError };

export const staleChanges = { ...fewChanges, loadError };

export const pagedChanges = changesProps([...fewFiles, ...manyFiles]);

const firstHunks = fewFiles[0]?.hunks ?? [];

export const firstDiff = {
  ...fewChanges,
  diffs: {
    ...fewChanges.diffs,
    [largeFile]: { pages: [], loading: true },
  },
};

export const loadedDiffPages = {
  ...fewChanges,
  diffs: {
    ...fewChanges.diffs,
    [largeFile]: {
      pages: [
        firstHunks.map((hunk) => ({ ...hunk, lines: hunk.lines.slice(0, 20) })),
        firstHunks.map((hunk) => ({ ...hunk, lines: hunk.lines.slice(20) })),
      ],
    },
  },
};

export const firstDiffPage = {
  ...fewChanges,
  diffs: {
    ...fewChanges.diffs,
    [largeFile]: {
      pages: [
        firstHunks.map((hunk) => ({ ...hunk, lines: hunk.lines.slice(0, 20) })),
      ],
      more: true,
    },
  },
};

export const widths = [layoutWidths.phone, layoutWidths.wide];

export const allChanges = 'All Changes (vs main)';

// The picker's pill is named by its title and shows the chosen comparison.
export async function picker(label: string): Promise<HTMLElement> {
  const trigger = await screen.findByRole('button', { name: /^Comparison/ });
  await expect(trigger).toHaveTextContent(label);

  return trigger;
}

export const fileHeader = (path: string): HTMLElement =>
  screen.getByRole('button', { name: `Diff for ${path}` });

export const findFileHeader = (path: string): Promise<HTMLElement> =>
  screen.findByRole('button', { name: `Diff for ${path}` });

export const fileHeaders = (): HTMLElement[] =>
  screen.getAllByRole('button', { name: /^Diff for / });

// The drawn file headers and diff lines: an open file is mostly its lines, so the list's end is often one of them.
export const drawnRows = (): HTMLElement[] => [
  ...screen.queryAllByRole('button', { name: /^Diff for / }),
  ...screen.queryAllByTestId('diff-line'),
];

// Legend List places its rows itself, so the lowest on screen is not the last in the document.
const lowest = (rows: HTMLElement[]): HTMLElement | undefined =>
  rows
    .toSorted(
      (a, b) =>
        a.getBoundingClientRect().bottom - b.getBoundingClientRect().bottom,
    )
    .at(-1);

// Brings the lowest drawn row to the top until `done` holds, a screen at a time, so the list draws or asks for what comes next.
export async function scrollUntil(
  rows: () => HTMLElement[],
  done: () => boolean,
): Promise<void> {
  await waitFor(
    () => {
      lowest(rows())?.scrollIntoView({ block: 'start' });

      if (!done()) throw new Error('Still scrolling');
    },
    { timeout: 20_000, interval: 100 },
  );
}

// The Viewed mark beside a file's header: the nearest ancestor of the header that holds one.
export function markOf(header: HTMLElement): HTMLElement {
  for (let row = header.parentElement; row; row = row.parentElement) {
    const mark = within(row).queryByRole('checkbox', { name: 'Viewed' });

    if (mark) return mark;
  }

  throw new Error('Missing Viewed mark');
}

// The file list draws only the rows near the viewport, so a far file's header appears once the list scrolls to it.
export async function scrollToFile(path: string): Promise<HTMLElement> {
  await scrollUntil(
    drawnRows,
    () => screen.queryByRole('button', { name: `Diff for ${path}` }) !== null,
  );

  return fileHeader(path);
}
