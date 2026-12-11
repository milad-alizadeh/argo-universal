import { nextFrames } from '@repo/kit/mocks/next-frames';
import { layoutWidths } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, fireEvent, screen } from 'storybook/test';
import { changesProps } from '../../../features/changes/view/changes-story.mocks';
import { settleChanges } from './session-changes-settle.test.mocks';
import {
  ChangesInspectorStory,
  wideFile,
  wideLine,
} from './session-changes-sheet.mocks';
import {
  drawnRows,
  findFileHeader,
  scrollUntil,
} from './session-changes.test.mocks';

const widePath = '/repo/src/wide.ts';

const wideLines = 60;

// Small pages, so the file's diff arrives as several and a page boundary sits on screen.
const linesPerPage = 20;

const wide = wideFile(widePath, wideLines);

const [hunk] = wide.hunks;

if (!hunk)
  throw new Error('The wide file needs a hunk spanning the page boundary');

const widePages = {
  ...changesProps([wide]),
  diffs: {
    [widePath]: {
      pages: [
        [{ ...hunk, lines: hunk.lines.slice(0, linesPerPage) }],
        [{ ...hunk, lines: hunk.lines.slice(linesPerPage) }],
      ],
    },
  },
};

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesSideways',
  globals: { mode: 'light' },
  args: { changes: widePages },
  render: (args): JSX.Element => <ChangesInspectorStory {...args} />,
} satisfies Meta<typeof ChangesInspectorStory>;

export default meta;

type Story = StoryObj<typeof meta>;

const lineOf = (index: number): HTMLElement | undefined =>
  screen
    .queryAllByTestId('diff-line')
    .find((line) => line.textContent === wideLine(index));

function drawnLine(index: number): HTMLElement {
  const line = lineOf(index);

  if (!line) throw new Error(`Line ${index} is not drawn`);

  return line;
}

const scrollsSideways = (element: HTMLElement): boolean =>
  ['auto', 'scroll'].includes(getComputedStyle(element).overflowX) &&
  element.scrollWidth > element.clientWidth + 1;

// The nearest box around a line that scrolls it sideways.
function sidewaysScroller(line: HTMLElement): HTMLElement {
  let box = line.parentElement;

  while (box && !scrollsSideways(box)) box = box.parentElement;

  if (!box) throw new Error('A diff line has no sideways scroller');

  return box;
}

const leftOf = (element: HTMLElement): number =>
  element.getBoundingClientRect().left;

// The last line of one page and the first of the next move together: a file's diff scrolls sideways as one.
export const WholeFileScrollsSidewaysAsOne: Story = {
  play: async () => {
    await settleChanges(layoutWidths.phone);
    await findFileHeader(widePath);
    await scrollUntil(drawnRows, () => lineOf(linesPerPage) !== undefined);
    drawnLine(linesPerPage - 1).scrollIntoView({ block: 'center' });
    await nextFrames();

    const scroller = sidewaysScroller(drawnLine(linesPerPage - 1));
    const before = leftOf(drawnLine(linesPerPage));

    scroller.scrollLeft = 200;
    await fireEvent.scroll(scroller);
    await nextFrames();

    await expect(leftOf(drawnLine(linesPerPage - 1))).toBeLessThan(before);
    await expect(leftOf(drawnLine(linesPerPage))).toBeCloseTo(
      leftOf(drawnLine(linesPerPage - 1)),
      0,
    );
  },
};
