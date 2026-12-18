import { type RenderCount, renderCounter } from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, Profiler } from 'react';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import {
  BigFileStory,
  bigFile,
  forgetKeptViewed,
  RestartableBigFileStory,
  bigFileLastLine,
  bigFileLines,
  bigFileWork,
  checkoutChanged,
  freshBigFile,
} from '../../source/big-file-server.test.mocks';

const renders = renderCounter();

const meta = {
  title: 'Tests/Changes/ChangesFiles/BigFile',
  globals: { mode: 'light' },
  render: (): JSX.Element => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <BigFileStory />
    </Profiler>
  ),
  beforeEach: async (): Promise<void> => {
    freshBigFile();
    forgetKeptViewed();
    await settleLayout('wide');
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const diffLines = (): HTMLElement[] => screen.queryAllByTestId('diff-line');

// A line's code is split into coloured runs, so it is matched whole.
const lastLineDrawn = (): boolean =>
  diffLines().some((line) => line.textContent === bigFileLastLine);

const fileHeader = (): HTMLElement =>
  screen.getByRole('button', { name: `Diff for ${bigFile}` });

const isOpen = (open: boolean): Promise<void> =>
  waitFor(() =>
    expect(fileHeader()).toHaveAttribute('aria-expanded', String(open)),
  );

const updates = (count?: RenderCount): number => count?.updates.length ?? 0;

const mounts = (count?: RenderCount): number => count?.mounts ?? 0;

// The Server has answered every read it was asked for.
const answered = (): Promise<void> =>
  waitFor(() => expect(bigFileWork().waiting).toBe(0), { timeout: 10_000 });

/*
 * The lines the first page brings, drawn before the reader scrolls. Written out, so the
 * expected numbers do not follow the production constant (`diffLinesPerPage`).
 */
const firstPageLines = 80;

async function firstPageDrawn(): Promise<void> {
  await waitFor(() => expect(diffLines()).toHaveLength(firstPageLines), {
    timeout: 10_000,
  });
  await answered();
}

const atBottom = (list: HTMLElement): boolean =>
  list.scrollTop + list.clientHeight >= list.scrollHeight - 1;

/*
 * Scrolls the list a little at a time, as a wheel does, so each page boundary comes into view and asks for the next.
 * The list reads what is in view on each scroll, so at the bottom it keeps nudging, as a reader's wheel goes on turning.
 */
async function scrollToTheEnd(root: HTMLElement): Promise<void> {
  const list = root.querySelector<HTMLElement>('[data-testid="changes-files"]');

  if (!list) throw new Error('Missing the Changes list');

  await waitFor(
    () => {
      list.scrollTop += atBottom(list) ? -2 : 300;

      if (!lastLineDrawn()) throw new Error('Still scrolling');
    },
    { timeout: 20_000, interval: 50 },
  );
  await answered();
}

// How far the diff's box runs past its last drawn line: space held for lines not drawn yet.
function blankBelowLines(root: HTMLElement): number {
  const scroll = root.querySelector('[data-testid="diff-scroll"]');
  const last = diffLines().at(-1);

  if (!scroll || !last) return 0;

  return (
    scroll.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom
  );
}

// The most blank space seen below the drawn lines on any frame while `action` runs.
async function mostBlankDuring(
  root: HTMLElement,
  action: () => Promise<void>,
): Promise<number> {
  let most = 0;
  let watching = true;

  const look = (): void => {
    most = Math.max(most, blankBelowLines(root));

    if (watching) requestAnimationFrame(look);
  };

  look();
  await action().finally(() => {
    watching = false;
  });

  return most;
}

const lineHeight = (): number =>
  diffLines()[0]?.getBoundingClientRect().height ?? 0;

// Every page of a long file adds its own lines: no line already drawn is drawn again, and the new ones show at once.
export const ScrollingABigFileDrawsEachLineOnce: Story = {
  play: async ({ canvasElement }) => {
    await firstPageDrawn();

    let blank = 0;

    const counts = await renders.during(canvasElement, async () => {
      blank = await mostBlankDuring(canvasElement, () =>
        scrollToTheEnd(canvasElement),
      );
    });

    await expect(diffLines()).toHaveLength(bigFileLines);
    await expect(updates(counts.CodeLine)).toBe(0);
    await expect(mounts(counts.CodeLine)).toBe(bigFileLines - firstPageLines);
    await expect(blank).toBeLessThan(lineHeight());
  },
};

// Opening a long file again mounts each of its lines once, a screen at a time, and draws none of them twice.
export const ReopeningABigFileDrawsEachLineOnce: Story = {
  play: async ({ canvasElement }) => {
    await firstPageDrawn();
    await scrollToTheEnd(canvasElement);
    await userEvent.click(fileHeader());
    await isOpen(false);
    await waitFor(() => expect(diffLines()).toHaveLength(0));

    const counts = await renders.during(canvasElement, async () => {
      await userEvent.click(fileHeader());
      await isOpen(true);
      await waitFor(() => expect(diffLines()).toHaveLength(bigFileLines), {
        timeout: 10_000,
      });
    });

    await expect(updates(counts.CodeLine)).toBe(0);
    await expect(mounts(counts.CodeLine)).toBe(bigFileLines);
  },
};

// A Checkout change that leaves the file as it was reads it again without a spinner or a row drawn again.
export const ACheckoutChangeRedrawsNothingOfAnUnchangedFile: Story = {
  play: async ({ canvasElement }) => {
    await firstPageDrawn();
    const before = bigFileWork().reads.length;

    const counts = await renders.during(canvasElement, async () => {
      checkoutChanged();
      await waitFor(() =>
        expect(bigFileWork().reads.length).toBeGreaterThan(before),
      );
      await answered();
    });

    await expect(bigFileWork().reads.slice(before)).toContain('session.diff:0');
    await expect(mounts(counts.LoadingMore)).toBe(0);
    await expect(updates(counts.ChangesRow)).toBe(0);
    await expect(mounts(counts.ChangesRow)).toBe(0);
  },
};

// A page the reader reaches while the Checkout's change is read again still loads once that read ends.
export const APageReachedDuringAReloadStillLoads: Story = {
  play: async ({ canvasElement }) => {
    await firstPageDrawn();

    checkoutChanged();
    await scrollToTheEnd(canvasElement);

    await expect(diffLines()).toHaveLength(bigFileLines);
  },
};

// A mark made on a file is still there, and the file still folded, once the App restarts.
export const ViewedSurvivesARestart: Story = {
  render: () => <RestartableBigFileStory />,
  play: async () => {
    await firstPageDrawn();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Viewed' }));
    await isOpen(false);

    await userEvent.click(
      screen.getByRole('button', { name: 'Restart the App' }),
    );

    await waitFor(() =>
      expect(screen.getByRole('checkbox', { name: 'Viewed' })).toBeChecked(),
    );
    await isOpen(false);
  },
};
