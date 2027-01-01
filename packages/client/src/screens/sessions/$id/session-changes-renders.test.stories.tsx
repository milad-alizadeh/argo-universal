import { type RenderCount, renderCounter } from '@repo/kit/mocks/render-counts';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, Profiler, useCallback, useState } from 'react';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import {
  deliverDiffContinuation,
  DiffPageStory,
} from './session-changes-page.test.mocks';
import { ChangesInspectorStory } from './session-changes-sheet.mocks';
import {
  drawnRows,
  fewChanges,
  fileHeader,
  findFileHeader,
  hundredsFirstFile,
  hundredsOfChanges,
  largeFile,
  longPatchChanges,
  longPatchDiffs,
  longPatchPath,
  markOf,
  scrollToFile,
  scrollUntil,
  shortFile,
} from './session-changes.test.mocks';

const renders = renderCounter();

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesRenders',
  globals: { mode: 'light' },
  args: { changes: fewChanges },
  render: (args): JSX.Element => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <ChangesInspectorStory {...args} />
    </Profiler>
  ),
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof ChangesInspectorStory>;

export default meta;

type Story = StoryObj<typeof meta>;

// The last added line of the long file, pages past what first loads.
const lastAddedLine = 'new value 60';

const diffLines = (): HTMLElement[] => screen.queryAllByTestId('diff-line');

const updatesOf = (count?: RenderCount): object[] => count?.updates ?? [];

// The path of each row that rendered again, so a test can say which file's row it was.
const pathsOf = (count?: RenderCount): string[] =>
  updatesOf(count).flatMap((props) => {
    const { path } = JSON.parse(JSON.stringify(props)).item.file;

    return typeof path === 'string' ? [path] : [];
  });

// Another page of the long file draws that file's lines again; every other file's rows stay as they were.
export const DiffPageDrawsOnlyItsOwnRows: Story = {
  render: ({ changes }) => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <DiffPageStory changes={changes} />
    </Profiler>
  ),
  play: async ({ canvasElement }) => {
    await findFileHeader(largeFile);
    await waitFor(() => expect(diffLines().length).toBeGreaterThan(0));
    // Pages can take a while on a busy CI runner.
    await waitFor(
      () => expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
      { timeout: 10_000 },
    );

    const counts = await renders.during(canvasElement, () => {
      deliverDiffContinuation();

      return scrollUntil(
        drawnRows,
        () => screen.queryByText(lastAddedLine) !== null,
      );
    });

    await expect(
      pathsOf(counts.LinesRow).filter((path) => path !== largeFile),
    ).toEqual([]);
    await expect(updatesOf(counts.HeaderRow)).toEqual([]);
  },
};

const otherFiles = (count?: RenderCount): string[] =>
  pathsOf(count).filter((path) => path !== shortFile);

async function settled(): Promise<void> {
  await scrollToFile(shortFile);
  await waitFor(
    () => expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
    { timeout: 10_000 },
  );
}

const isOpen = (open: boolean): Promise<void> =>
  waitFor(() =>
    expect(fileHeader(shortFile)).toHaveAttribute(
      'aria-expanded',
      String(open),
    ),
  );

// Folding or opening one file draws that file's header; no other file's header or diff page draws again.
export const FoldingOneFileDrawsOnlyItsHeader: Story = {
  play: async ({ canvasElement }) => {
    await settled();

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(fileHeader(shortFile));
      await isOpen(false);
      await userEvent.click(fileHeader(shortFile));
      await isOpen(true);
    });

    await expect(otherFiles(counts.LinesRow)).toEqual([]);
    await expect(otherFiles(counts.HeaderRow)).toEqual([]);
    await expect(pathsOf(counts.HeaderRow)).toContain(shortFile);
  },
};

// Marking one file Viewed folds it, and draws only its own header.
export const MarkingOneFileViewedDrawsOnlyItsHeader: Story = {
  play: async ({ canvasElement }) => {
    await settled();

    const mark = markOf(await scrollToFile(shortFile));

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(mark);
      await isOpen(false);
    });

    await expect(otherFiles(counts.LinesRow)).toEqual([]);
    await expect(otherFiles(counts.HeaderRow)).toEqual([]);
    await expect(pathsOf(counts.HeaderRow)).toContain(shortFile);
  },
};

// Among 120 files, folding the first draws its header alone; the other files' headers and diffs stay as drawn.
export const FoldingOneOfManyFilesDrawsOnlyItsHeader: Story = {
  args: { changes: hundredsOfChanges },
  play: async ({ canvasElement }) => {
    await findFileHeader(hundredsFirstFile);
    await waitFor(
      () => expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
      { timeout: 10_000 },
    );

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(fileHeader(hundredsFirstFile));
      await waitFor(() =>
        expect(fileHeader(hundredsFirstFile)).toHaveAttribute(
          'aria-expanded',
          'false',
        ),
      );
    });

    await expect(updatesOf(counts.LinesRow)).toEqual([]);
    await expect(new Set(pathsOf(counts.HeaderRow))).toEqual(
      new Set([hundredsFirstFile]),
    );
    // The list draws only the rows near the reader, not every page of 120 files.
    await expect(screen.queryAllByTestId('diff-line').length).toBeLessThan(120);
  },
};

// The fixture delivers the next stage only when the view requests it.
function LongPatchStory(): JSX.Element {
  const [diffs, setDiffs] = useState(longPatchDiffs[0]);

  const onLoadDiff = useCallback((_path: string, pages: number): void => {
    setDiffs(longPatchDiffs[pages - 1] ?? longPatchDiffs.at(-1));
  }, []);

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <ChangesInspectorStory
        changes={{ ...longPatchChanges, diffs, onLoadDiff }}
      />
    </Profiler>
  );
}

// Opening a long patch only mounts the code lines near the reader.
export const ReopeningALongPatchBoundsLineMounts: Story = {
  render: () => <LongPatchStory />,
  beforeEach: () => settleLayout('phone'),
  play: async ({ canvasElement }) => {
    const header = await findFileHeader(longPatchPath);
    // Fold only once the patch has drawn, or the reopen has to wait for its first load too.
    await waitFor(() => expect(diffLines().length).toBeGreaterThan(0), {
      timeout: 10_000,
    });
    // The sheet takes a press while it still slides in for a swipe down, and closes.
    await settleOverlays();
    await userEvent.click(header);
    await waitFor(() => expect(diffLines()).toHaveLength(0));

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(fileHeader(longPatchPath));
      await waitFor(() => expect(diffLines().length).toBeGreaterThan(0), {
        timeout: 10_000,
      });
    });

    const mounts = counts.CodeLine?.mounts ?? 0;

    await expect(mounts).toBeGreaterThan(0);
    await expect(mounts).toBeLessThanOrEqual(160);
  },
};
