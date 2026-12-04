import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type JSX, useState } from 'react';
import { View } from 'react-native';
import { expect } from 'storybook/test';
import { useSessionPanels } from '#features/sessions';
import type { MemoryCatalog } from '../../../features/changes/source/memory-changes.mocks';
import {
  atEnd,
  boxesOnScreen,
  cellOf,
  changesScroller,
  type HeaderBox,
  headerBox,
  overlaps,
} from './session-changes-scroll.test.mocks';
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

/*
 * How far the browser scrolls a frame ahead of the page's own code: it moves the content and holds each
 * `position: sticky` cell where it is, transform and all, before any scroll listener can answer. Under load, as in the
 * report, every frame is drawn this way first.
 */
const compositorLead = 8;

// Where a header's cell lands in that frame.
const compositorBox = (header: HTMLElement): HeaderBox =>
  headerBox(
    header,
    cellOf(header).style.position === 'sticky' ? 0 : compositorLead,
  );

// Between two folded files sits only their one-pixel separator, and a rounding pixel.
const joinWithin = 2;

const gaps = (boxes: HeaderBox[]): string[] =>
  boxes.flatMap((box, index) => {
    const next = boxes[index + 1];

    return next && next.top - box.bottom > joinWithin
      ? [`${box.path} / ${next.path}`]
      : [];
  });

// Where the headers fail to tile in the browser's next frame: two drawn over each other, or a blank between.
function overlapsAndGapsAhead(scroller: HTMLElement): string[] {
  const boxes = boxesOnScreen(scroller, compositorBox);

  return [
    ...overlaps(boxes).map((pair) => `overlap ${pair}`),
    ...gaps(boxes).map((pair) => `gap ${pair}`),
  ];
}

const settledOverlaps = (scroller: HTMLElement): string[] =>
  overlaps(boxesOnScreen(scroller));

const nextFrame = (): Promise<void> =>
  new Promise((resolve) => {
    requestAnimationFrame(() => resolve());
  });

// A trackpad's steps: fractional, and smaller than a header, so each header is caught partway through handing off.
const trackpadStep = 9.7;

// Far enough to cross dozens of folded headers handing off.
const foldedReach = 1500;

// Steps down to `foldedReach`, each left to settle, collecting what `check` finds along the way.
async function findWalkingDown(
  scroller: HTMLElement,
  step: number,
  check: (scroller: HTMLElement) => string[],
): Promise<string[]> {
  const seen = new Set<string>();

  while (scroller.scrollTop < foldedReach && !atEnd(scroller)) {
    scroller.scrollTop += step;
    await nextFrame();
    await nextFrame();

    for (const found of check(scroller)) seen.add(found);
  }

  return [...seen];
}

// Scrolling a list of folded files, its headers stay one under the next: none drawn over another, none leaving a blank.
export const FoldedHeadersScrollWithoutJitter: Story = {
  play: async () => {
    await findFileHeader(hundredsFirstFile);
    const scroller = await changesScroller();

    await expect(
      await findWalkingDown(scroller, trackpadStep, overlapsAndGapsAhead),
    ).toEqual([]);
  },
};

// An open file's header sticks over its own diff only: once the file ends, it leaves the folded files below it alone.
export const OpenHeaderLeavesFoldedFilesBelow: Story = {
  args: { open: 1 },
  play: async () => {
    await findFileHeader(hundredsFirstFile);
    const scroller = await changesScroller();

    await expect(
      await findWalkingDown(scroller, trackpadStep * 4, settledOverlaps),
    ).toEqual([]);
  },
};
