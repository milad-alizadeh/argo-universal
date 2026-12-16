import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, useEffect, useState } from 'react';
import { expect, screen, waitFor } from 'storybook/test';
import {
  deliverDiffContinuation,
  DiffPageStory,
} from './session-changes-page.test.mocks';
import { ChangesInspectorStory } from './session-changes-sheet.mocks';
import {
  addedPath,
  twoFiles,
  drawnRows,
  fewChanges,
  firstDiff,
  fileHeader,
  findFileHeader,
  largeFile,
  pagedChanges,
  scrollUntil,
  shortFile,
} from './session-changes.test.mocks';

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesPaging',
  globals: { mode: 'light' },
  args: { changes: pagedChanges },
  render: (args): JSX.Element => <ChangesInspectorStory {...args} />,
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof ChangesInspectorStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const loadingMore = /^Loading/;

const lastFile = '/repo/src/module-60/index.ts';

const lastAddedLine = 'new value 60';

const diffLines = (): HTMLElement[] => screen.queryAllByTestId('diff-line');

// Every file opens, so the long file's lines are the drawn lines above the next file's header.
function largeFileLines(): HTMLElement[] {
  const next = screen.queryByRole('button', { name: `Diff for ${shortFile}` });
  const end = next?.getBoundingClientRect().top ?? Infinity;

  return diffLines().filter(
    (line) => line.getBoundingClientRect().bottom <= end,
  );
}

function FilePageStory(): JSX.Element {
  const [rest, setRest] = useState(false);

  const changes = rest
    ? pagedChanges
    : {
        ...pagedChanges,
        files: pagedChanges.files?.slice(0, 20),
        moreFiles: true,
        onLoadMoreFiles: (): void => setRest(true),
      };

  return <ChangesInspectorStory changes={changes} />;
}

const firstPageArrived = new EventTarget();

function FirstDiffStory({ pair = false }: { pair?: boolean }): JSX.Element {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const arrive = (): void => setReady(true);
    firstPageArrived.addEventListener('load', arrive);

    return (): void => firstPageArrived.removeEventListener('load', arrive);
  }, []);

  if (!pair)
    return <ChangesInspectorStory changes={ready ? fewChanges : firstDiff} />;

  const changes = ready
    ? twoFiles
    : {
        ...twoFiles,
        diffs: { ...twoFiles.diffs, [addedPath]: { pages: [], loading: true } },
      };

  return <ChangesInspectorStory changes={changes} />;
}

// The toolbar counts the whole comparison while the files arrive twenty at a time, until the last.
export const FilesArriveInPages: Story = {
  render: () => <FilePageStory />,
  play: async () => {
    await findFileHeader(largeFile);
    await expect(screen.getByText('0/64 viewed')).toBeVisible();
    await expect(
      screen.queryByRole('button', { name: `Diff for ${lastFile}` }),
    ).toBeNull();
    await scrollUntil(
      drawnRows,
      () => screen.queryByLabelText(loadingMore) !== null,
    );
    await scrollUntil(
      drawnRows,
      () =>
        screen.queryByRole('button', { name: `Diff for ${lastFile}` }) !== null,
    );
    await waitFor(() =>
      expect(screen.queryByLabelText(loadingMore)).toBeNull(),
    );
  },
};

// The first diff page appears with its file header after the loading spinner.
export const HeaderArrivesWithFirstDiffPage: Story = {
  render: () => <FirstDiffStory />,
  play: async () => {
    const spinners = await screen.findAllByRole('progressbar');

    await expect(spinners).toHaveLength(1);
    await expect(spinners[0]).toHaveAccessibleName(
      expect.stringMatching(loadingMore),
    );
    await expect(
      screen.queryByRole('button', { name: `Diff for ${largeFile}` }),
    ).toBeNull();
    firstPageArrived.dispatchEvent(new Event('load'));
    await findFileHeader(largeFile);
    await expect(largeFileLines().length).toBeGreaterThan(0);
    await waitFor(() =>
      expect(screen.queryAllByRole('progressbar')).toHaveLength(0),
    );
  },
};

// A late first page must not move the next file under the reader's pointer.
export const LaterFileReadyFirst: Story = {
  render: () => <FirstDiffStory pair />,
  play: async () => {
    const next = await findFileHeader(shortFile);
    await screen.findByRole('progressbar', { name: loadingMore });
    const top = (): number => next.getBoundingClientRect().top;
    const before = top();

    firstPageArrived.dispatchEvent(new Event('load'));
    await findFileHeader(addedPath);
    await waitFor(() =>
      expect(
        screen.queryByRole('progressbar', { name: loadingMore }),
      ).toBeNull(),
    );
    await expect(top()).toBe(before);
  },
};

// An open diff shows its first page of lines, then the next as its end scrolls into view, down to its last line.
export const DiffArrivesInPages: Story = {
  render: () => <DiffPageStory changes={pagedChanges} />,
  play: async () => {
    await findFileHeader(largeFile);
    await waitFor(() => expect(diffLines().length).toBeGreaterThan(0));
    await expect(screen.queryByText(lastAddedLine)).toBeNull();
    deliverDiffContinuation();
    await scrollUntil(
      largeFileLines,
      () => screen.queryByText(lastAddedLine) !== null,
    );
    await expect(fileHeader(largeFile)).toHaveAttribute(
      'aria-expanded',
      'true',
    );
  },
};
