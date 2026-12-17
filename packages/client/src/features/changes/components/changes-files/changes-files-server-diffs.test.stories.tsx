import { type RenderCount, renderCounter } from '@repo/kit/mocks/render-counts';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, Profiler } from 'react';
import { expect, screen, userEvent, waitFor } from 'storybook/test';
import {
  changedFileCount,
  firstFile,
  freshServerChanges,
  ServerChangesStory,
  serverWork,
  shortFileOnScreen,
} from '../../source/server-diffs.test.mocks';
import { revealFileHeader } from './file-header.test.mocks';

const renders = renderCounter();

const meta = {
  title: 'Tests/Changes/ChangesFiles/ServerDiffs',
  globals: { mode: 'light' },
  render: (): JSX.Element => (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <ServerChangesStory />
    </Profiler>
  ),
  beforeEach: async (): Promise<void> => {
    freshServerChanges();
    await settleLayout('phone');
  },
} satisfies Meta;

export default meta;

type Story = StoryObj<typeof meta>;

const fileHeader = (path: string): HTMLElement =>
  screen.getByRole('button', { name: `Diff for ${path}` });

const isOpen = (path: string, open: boolean): Promise<void> =>
  waitFor(() =>
    expect(fileHeader(path)).toHaveAttribute('aria-expanded', String(open)),
  );

// Every file's first page is read once, then nothing more is asked for.
async function settled(): Promise<void> {
  await isOpen(firstFile, true);
  await waitFor(
    () =>
      expect(new Set(serverWork().reads).size).toBeGreaterThanOrEqual(
        changedFileCount,
      ),
    { timeout: 10_000 },
  );
  await waitFor(() =>
    expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
  );
  await revealFileHeader(shortFileOnScreen);
}

// The files whose header the list drew again, in place or in a cell recycled as the fold shortens the list.
const redrawnHeaders = (count?: RenderCount): string[] => [
  ...new Set(
    (count?.updates ?? []).flatMap((props) => {
      const { item } = JSON.parse(JSON.stringify(props));
      const path = item?.kind === 'header' ? item.file?.path : undefined;

      return typeof path === 'string' ? [path] : [];
    }),
  ),
];

/*
 * Among 250 open files, folding one and opening it again draws that file's header, and no other file's header but
 * one whose next page lands meanwhile, as the long file above it may. Every header stays drawn (#1895), so each one
 * drawn again costs the press. Only the pressed file's diff is watched again.
 */
export const OneFileOfManyFoldsAlone: Story = {
  play: async ({ canvasElement }) => {
    await settled();

    for (const open of [false, true]) {
      const before = serverWork();

      const counts = await renders.during(canvasElement, async () => {
        await userEvent.click(fileHeader(shortFileOnScreen));
        await isOpen(shortFileOnScreen, open);
      });

      const after = serverWork();
      const paged = after.reads.slice(before.reads.length);

      const allowed = new Set([shortFileOnScreen, ...paged]);
      const headers = redrawnHeaders(counts.ChangesRow);

      await expect(headers).toContain(shortFileOnScreen);
      await expect(headers.filter((path) => !allowed.has(path))).toEqual([]);
      await expect(after.observersAdded - before.observersAdded).toBe(
        open ? 1 : 0,
      );
    }
  },
};
