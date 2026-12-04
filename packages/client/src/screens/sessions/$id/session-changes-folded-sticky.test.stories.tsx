import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, useState } from 'react';
import { View } from 'react-native';
import { expect, screen, waitFor } from 'storybook/test';
import { useSessionPanels } from '#features/sessions';
import type { MemoryCatalog } from '../../../features/changes/source/memory-changes.mocks';
import {
  findFileHeader,
  hundredsFirstFile,
  hundredsOfChanges,
  useMemoryChanges,
} from './session-changes.test.mocks';
import { SessionInspector } from './session-inspector';

interface FoldedProps {
  catalog: MemoryCatalog;
  // How many files at the top stay open; the rest are folded.
  open?: number;
}

// The Changes tab with files folded, as when each one is marked Viewed: past the open ones, the list is only headers.
function FoldedChangesInspector({
  catalog,
  open = 0,
}: FoldedProps): JSX.Element {
  const panels = useSessionPanels(['changes']);
  const [shown, setShown] = useState(false);

  if (!shown) {
    panels.select('changes');
    setShown(true);
  }

  const changes = useMemoryChanges(catalog, panels.state.shown === 'changes');
  const folded = (changes.files ?? []).slice(open).map((file) => file.path);

  return (
    <View className="h-175 w-full flex-row">
      <SessionInspector panels={panels} changes={{ ...changes, folded }} />
    </View>
  );
}

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesFoldedSticky',
  globals: { mode: 'light' },
  args: { catalog: hundredsOfChanges },
  render: (args): JSX.Element => <FoldedChangesInspector {...args} />,
  beforeEach: (): Promise<void> => settleLayout('wide'),
} satisfies Meta<typeof FoldedChangesInspector>;

export default meta;

type Story = StoryObj<typeof meta>;

const changesScroller = (): Promise<HTMLElement> =>
  waitFor(() => {
    const list = screen.getByRole('list', { name: 'Changed files' });

    if (list.scrollHeight <= list.clientHeight + 50)
      throw new Error('Changed files do not scroll');

    return list;
  });

const headers = (): HTMLElement[] =>
  screen.queryAllByRole('button', { name: /^Diff for / });

function cellOf(header: HTMLElement): HTMLElement {
  const cell = header.closest<HTMLElement>('[style*="contain:"]');

  if (!cell) throw new Error('A file header is not inside a list cell');

  return cell;
}

type Box = { path: string; top: number; bottom: number };

/*
 * How far the browser scrolls a frame ahead of the page's own code: it moves the content and holds each
 * `position: sticky` cell where it is, transform and all, before any scroll listener can answer. Under load, as in the
 * report, every frame is drawn this way first.
 */
const compositorLead = 8;

const pathOf = (header: HTMLElement): string =>
  (header.getAttribute('aria-label') ?? '').replace('Diff for ', '');

const boxOf = (header: HTMLElement): Box => {
  const box = cellOf(header).getBoundingClientRect();

  return {
    path: pathOf(header),
    top: Math.round(box.top),
    bottom: Math.round(box.bottom),
  };
};

// Where a header's cell lands in that frame.
const leadBoxOf = (header: HTMLElement): Box => {
  const cell = cellOf(header);
  const box = cell.getBoundingClientRect();
  const lead = cell.style.position === 'sticky' ? 0 : compositorLead;

  return {
    path: pathOf(header),
    top: Math.round(box.top - lead),
    bottom: Math.round(box.bottom - lead),
  };
};

// Between two folded files sits only their one-pixel separator, and a rounding pixel.
const joinWithin = 2;

// Where the headers on screen fail to tile in the browser's next frame: two drawn over each other, or a blank between.
function breaks(scroller: HTMLElement): string[] {
  const view = scroller.getBoundingClientRect();

  const shown = headers()
    .map(leadBoxOf)
    .filter((box) => box.bottom > view.top && box.top < view.bottom)
    .sort((a, b) => a.top - b.top);

  return shown.flatMap((box, index) => {
    const next = shown[index + 1];

    if (!next) return [];

    if (next.top < box.bottom) return [`overlap ${box.path} / ${next.path}`];

    return next.top - box.bottom > joinWithin
      ? [`gap ${box.path} / ${next.path}`]
      : [];
  });
}

const frame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

const settledBreaks = (scroller: HTMLElement): string[] => {
  const view = scroller.getBoundingClientRect();

  const shown = headers()
    .map(boxOf)
    .filter((box) => box.bottom > view.top && box.top < view.bottom)
    .sort((a, b) => a.top - b.top);

  return shown.flatMap((box, index) => {
    const next = shown[index + 1];

    return next && next.top < box.bottom
      ? [`overlap ${box.path} / ${next.path}`]
      : [];
  });
};

// A trackpad's steps: fractional, and smaller than a header, so each header is caught partway through handing off.
const trackpadStep = 9.7;

const reach = 1500;

const atEnd = (scroller: HTMLElement): boolean =>
  scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;

// Each settled step, and the frame the browser would draw ahead of the next.
async function breaksDown(scroller: HTMLElement): Promise<string[]> {
  const seen = new Set<string>();

  while (scroller.scrollTop < reach && !atEnd(scroller)) {
    scroller.scrollTop += trackpadStep;
    await frame();
    await frame();

    for (const found of breaks(scroller)) seen.add(found);
  }

  return [...seen];
}

// Scrolling a list of folded files, its headers stay one under the next: none drawn over another, none leaving a blank.
export const FoldedHeadersScrollWithoutJitter: Story = {
  play: async () => {
    await findFileHeader(hundredsFirstFile);
    const scroller = await changesScroller();

    await expect(await breaksDown(scroller)).toEqual([]);
  },
};

// Each settled step down, where the open file's header, once its file has scrolled by, is drawn over a folded one.
async function overlapsDown(scroller: HTMLElement): Promise<string[]> {
  const seen = new Set<string>();

  while (scroller.scrollTop < reach && !atEnd(scroller)) {
    scroller.scrollTop += trackpadStep * 4;
    await frame();
    await frame();

    for (const found of settledBreaks(scroller)) seen.add(found);
  }

  return [...seen];
}

// An open file's header sticks over its own diff only: once the file ends, it leaves the folded files below it alone.
export const OpenHeaderLeavesFoldedFilesBelow: Story = {
  args: { open: 1 },
  play: async () => {
    await findFileHeader(hundredsFirstFile);
    const scroller = await changesScroller();

    await expect(await overlapsDown(scroller)).toEqual([]);
  },
};
