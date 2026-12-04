import { nextFrames } from '@repo/kit/mocks/next-frames';
import { settleOverlays } from '@repo/kit/mocks/settle-overlays';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, screen, waitFor, within } from 'storybook/test';
import { userEvent as browserUser } from 'vitest/browser';
import { settleChanges } from './session-changes-settle.test.mocks';
import { longChangedFiles } from './session-changes-sheet.mocks';
import {
  fewChanges,
  fileHeader,
  fileHeaders,
  findFileHeader,
  largeFile,
  longFileInMiddle,
  MemoryChangesInspector,
  scrollToFile,
  shortFile,
} from './session-changes.test.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesFold',
  globals: { mode: 'light' },
  args: { catalog: fewChanges },
  render: (args): JSX.Element => <MemoryChangesInspector {...args} />,
} satisfies Meta<typeof MemoryChangesInspector>;

export default meta;

type Story = StoryObj<typeof meta>;

const expanded = 'aria-expanded';

const checked = 'aria-checked';

// The last added line of the recorded long file: the list shows every line of a file's diff.
const lastAddedLine = 'new value 60';

const midLine = 'new value 30';

const diffLines = (): HTMLElement[] => screen.queryAllByTestId('diff-line');

// A file's Viewed mark, by the file's place in the list.
async function viewedMark(index: number): Promise<HTMLElement> {
  const mark = (await screen.findAllByRole('checkbox', { name: 'Viewed' }))[
    index
  ];

  if (!mark) throw new Error('Missing Viewed mark');

  return mark;
}

const tops = (): number[] =>
  fileHeaders().map((header) => header.getBoundingClientRect().top);

// The distance from each header to the next, in the order the files are listed.
const pitches = (): number[] =>
  tops()
    .slice(1)
    .map((top, index) => top - (tops()[index] ?? top));

const isOpen = (header: HTMLElement): boolean =>
  header.getAttribute(expanded) === 'true';

async function expectEvenPitch(): Promise<void> {
  const [first, ...rest] = pitches();

  await expect(first).toBeGreaterThan(0);

  for (const pitch of rest) await expect(pitch).toBeCloseTo(first ?? 0, 0);
}

// Files open when the list loads, so a reader sees every diff without a press per file.
function opensExpanded(width: number): Story {
  return {
    play: async () => {
      await settleLayout(width);
      await expect(await findFileHeader(largeFile)).toHaveAttribute(
        expanded,
        'true',
      );
      await expect(await screen.findByText(lastAddedLine)).toBeVisible();
      // A phone's list may draw the next file only once it scrolls toward it.
      await expect(await scrollToFile(shortFile)).toHaveAttribute(
        expanded,
        'true',
      );
    },
  };
}

export const OpensExpandedPhone = opensExpanded(layoutWidths.phone);

export const OpensExpandedWide = opensExpanded(layoutWidths.wide);

// Marking a file Viewed folds it, checks its mark and counts it; clearing the mark opens it and takes the count back.
function viewedFolds(width: number): Story {
  return {
    play: async ({ userEvent }) => {
      await settleChanges(width);
      await findFileHeader(largeFile);

      const mark = await viewedMark(0);
      await expect(mark).toHaveAttribute(checked, 'false');
      await expect(await screen.findByText(lastAddedLine)).toBeVisible();
      await userEvent.click(mark);
      await expect(mark).toHaveAttribute(checked, 'true');
      await expect(fileHeader(largeFile)).toHaveAttribute(expanded, 'false');
      await expect(screen.queryByText(lastAddedLine)).toBeNull();

      if (width === layoutWidths.wide)
        await expect(screen.getByText('1/4 viewed')).toBeVisible();

      await userEvent.click(mark);
      await expect(mark).toHaveAttribute(checked, 'false');
      await expect(fileHeader(largeFile)).toHaveAttribute(expanded, 'true');
      await expect(await screen.findByText(lastAddedLine)).toBeVisible();

      if (width === layoutWidths.wide)
        await expect(screen.getByText('0/4 viewed')).toBeVisible();
    },
  };
}

export const ViewedFoldsPhone = viewedFolds(layoutWidths.phone);

export const ViewedFoldsWide = viewedFolds(layoutWidths.wide);

// A folded file's rows leave the list and the files below move up: no blank rows stay where its diff was.
function foldLeavesNoGap(width: number): Story {
  return {
    play: async ({ userEvent }) => {
      await settleChanges(width);
      await userEvent.click(await findFileHeader(largeFile));
      await expect(fileHeader(largeFile)).toHaveAttribute(expanded, 'false');
      await expect(screen.queryByText(lastAddedLine)).toBeNull();
      // The files below move up into view and their diffs load.
      await waitFor(() => expect(diffLines().length).toBeGreaterThan(0));

      // Fold the rest too: every file is then a header alone, so every header sits one row from the next.
      for (const header of fileHeaders().filter(isOpen))
        await userEvent.click(header);

      await waitFor(() => expect(diffLines()).toHaveLength(0));
      await expectEvenPitch();
    },
  };
}

export const FoldLeavesNoGapPhone = foldLeavesNoGap(layoutWidths.phone);

export const FoldLeavesNoGapWide = foldLeavesNoGap(layoutWidths.wide);

const topOf = (element: HTMLElement): number =>
  element.getBoundingClientRect().top;

// Scrolls well into the long file's diff, so its header is stuck and its top has left the viewport; the header's place then is where it should end.
async function scrollIntoLargeFile(): Promise<number> {
  const line = await screen.findByText(midLine);

  line.scrollIntoView({ block: 'start' });
  await waitFor(() =>
    expect(topOf(line)).toBeLessThan(topOf(fileHeader(largeFile)) + 100),
  );

  return topOf(fileHeader(largeFile));
}

type Press = (element: HTMLElement) => Promise<void>;

const foldByChevron = (press: Press): Promise<void> =>
  press(fileHeader(largeFile));

async function foldByMark(press: Press): Promise<void> {
  const row = fileHeader(largeFile).parentElement;

  if (!row) throw new Error('Missing file row');

  const mark = within(row).getByRole('checkbox', { name: 'Viewed' });

  await settleOverlays(mark);
  await press(mark);
}

// Folding a file scrolled part way leaves its header where it was stuck, with the next file directly under it.
function foldReturnsToHeader(
  width: number,
  foldWith: typeof foldByChevron,
): Story {
  return {
    args: { catalog: longFileInMiddle },
    play: async ({ userEvent }) => {
      await settleChanges(width);

      const stuckAt = await scrollIntoLargeFile();

      await foldWith((element) => userEvent.click(element));
      // The file folds once the list has scrolled back to its header.
      await waitFor(() =>
        expect(fileHeader(largeFile)).toHaveAttribute(expanded, 'false'),
      );
      await waitFor(async () => {
        const header = fileHeader(largeFile).getBoundingClientRect();

        const below = fileHeaders()
          .map((row) => row.getBoundingClientRect())
          .find((row) => row.top > header.top);

        await expect(header.top).toBeCloseTo(stuckAt, 0);
        // Only the rows' own padding between them: none of the folded diff is left.
        await expect((below?.top ?? Infinity) - header.bottom).toBeLessThan(
          header.height * 2,
        );
      });
    },
  };
}

export const FoldByChevronReturnsToHeaderPhone = foldReturnsToHeader(
  layoutWidths.phone,
  foldByChevron,
);

export const FoldByChevronReturnsToHeaderWide = foldReturnsToHeader(
  layoutWidths.wide,
  foldByChevron,
);

export const FoldByMarkReturnsToHeaderPhone = foldReturnsToHeader(
  layoutWidths.phone,
  foldByMark,
);

export const FoldByMarkReturnsToHeaderWide = foldReturnsToHeader(
  layoutWidths.wide,
  foldByMark,
);

interface Frame {
  scrollTop: number;
  open: boolean;
}

const changesScroller = (): HTMLElement =>
  screen.getByRole('list', { name: 'Changed files' });

// Every frame's scroll and fold until `done` settles, a few frames on, so a fold drawn in one frame is caught too.
async function framesDuring(
  done: () => Promise<void>,
  path = largeFile,
): Promise<Frame[]> {
  const frames: Frame[] = [];
  let frame: number;

  const record = (): void => {
    frames.push({
      scrollTop: changesScroller().scrollTop,
      open: isOpen(fileHeader(path)),
    });

    frame = requestAnimationFrame(record);
  };

  frame = requestAnimationFrame(record);

  try {
    await done();
    await waitFor(() => expect(isOpen(fileHeader(path))).toBe(false));
    await nextFrames();
  } finally {
    cancelAnimationFrame(frame);
  }

  return frames;
}

// Frames where the open file stood between where the list was and where it ends: the reader watched it travel.
const travelling = (frames: Frame[], from: number, to: number): Frame[] =>
  frames.filter(
    (frame) =>
      frame.open && frame.scrollTop < from - 1 && frame.scrollTop > to + 1,
  );

/*
 * Ticking the file whose header is stuck scrolls the list back to that header, so the reader sees where it goes, and
 * folds the file only once it is there: never a jump.
 */
export const FoldByMarkTravelsToHeaderFirst: Story = {
  args: { catalog: longFileInMiddle },
  play: async ({ userEvent }) => {
    await settleChanges(layoutWidths.phone);
    await scrollIntoLargeFile();

    const from = changesScroller().scrollTop;

    const frames = await framesDuring(() =>
      foldByMark((element) => userEvent.click(element)),
    );

    const to = changesScroller().scrollTop;
    const firstFolded = frames.find((frame) => !frame.open);

    await expect(to).toBeLessThan(from);
    await expect(travelling(frames, from, to).length).toBeGreaterThan(1);
    await expect(firstFolded?.scrollTop).toBeCloseTo(to, 0);
  },
};

const pagedFile =
  '/repo/packages/client/src/features/inspector/settings/section-4/inspector-settings-section-4.ts';

export const ViewedKeepsPagedHeaderWide: Story = {
  args: { catalog: longChangedFiles },
  play: async () => {
    await settleChanges(layoutWidths.wide);
    const header = await findFileHeader(pagedFile);
    await screen.findAllByTestId('diff-line');

    const list = changesScroller();
    // Reach the file before scrolling under its pinned header, so estimates of the preceding files have settled.
    await waitFor(async () => {
      const offset = topOf(header) - topOf(list);

      if (offset < 0 || offset > 3 * header.offsetHeight) {
        list.scrollTop += offset - 2 * header.offsetHeight;
        throw new Error('Scrolling to the file');
      }

      await expect(offset).toBeGreaterThanOrEqual(0);
    });
    const headerOffset = list.scrollTop + topOf(header) - topOf(list);
    list.scrollTop = headerOffset + 250;

    const mark = await waitFor(() => {
      const bounds = header.getBoundingClientRect();

      const mark = screen
        .getAllByRole('checkbox', { name: 'Viewed' })
        .find((checkbox) => {
          const { x, y, width, height } = checkbox.getBoundingClientRect();
          const middle = y + height / 2;

          return (
            middle >= bounds.top &&
            middle <= bounds.bottom &&
            checkbox.contains(document.elementFromPoint(x + width / 2, middle))
          );
        });

      if (!mark)
        throw new Error('The pinned file’s Viewed mark is still offscreen');

      return mark;
    });

    await nextFrames();
    await expect(list.scrollTop).toBeGreaterThan(headerOffset);

    const frames = await framesDuring(() => browserUser.click(mark), pagedFile);

    const finalOffset = list.scrollTop;
    await expect(finalOffset).toBeGreaterThan(list.clientHeight);
    await expect(
      Math.min(...frames.map(({ scrollTop }) => scrollTop)),
    ).toBeGreaterThanOrEqual(headerOffset - header.offsetHeight);
    await expect(topOf(fileHeader(pagedFile))).toBeGreaterThanOrEqual(
      topOf(list),
    );
    await expect(topOf(fileHeader(pagedFile))).toBeLessThan(
      topOf(list) + header.offsetHeight,
    );
  },
};

// A file whose header is in view keeps its place when it folds: only the files below move.
export const FoldInViewStaysPut: Story = {
  play: async ({ userEvent }) => {
    await settleChanges(layoutWidths.wide);
    await userEvent.click(await findFileHeader(largeFile));

    const header = await findFileHeader(shortFile);
    const before = topOf(header);

    await userEvent.click(header);
    await expect(fileHeader(shortFile)).toHaveAttribute(expanded, 'false');
    await nextFrames();
    await expect(topOf(fileHeader(shortFile))).toBeCloseTo(before, 0);
  },
};

// Only a wider window labels the mark: a phone keeps the bare circle.
export const ViewedLabelOnlyWhenWide: Story = {
  play: async () => {
    await settleLayout('phone');
    await findFileHeader(largeFile);
    await expect(screen.queryByText('Viewed')).toBeNull();
    await settleLayout('wide');
    await expect(await screen.findAllByText('Viewed')).not.toHaveLength(0);
  },
};
