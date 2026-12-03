import { nextFrames } from '@repo/kit/mocks/next-frames';
import { layoutWidths } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { JSX } from 'react';
import { expect, fireEvent, screen } from 'storybook/test';
import type { FileDiff } from '#features/feed';
import { recordedFile } from '../../../../mocks/feed-edit-mock';
import { settleChanges } from './session-changes-settle.test.mocks';
import {
  drawnRows,
  fewChanges,
  findFileHeader,
  MemoryChangesInspector,
  scrollUntil,
} from './session-changes.test.mocks';

const widePath = '/repo/src/wide.ts';

const wideLines = 60;

// Small pages, so the file's diff arrives as several and a page boundary sits on screen.
const linesPerPage = 20;

const lineText = (index: number): string =>
  `export const wide${index} = '${'x'.repeat(160)}';`;

// One added file whose every line is far wider than a phone.
const wideFile: FileDiff = {
  ...recordedFile('agent-1'),
  path: widePath,
  operation: 'add',
  added: wideLines,
  removed: 0,
  hunks: [
    {
      header: `@@ -0,0 +1,${wideLines} @@`,
      lines: Array.from({ length: wideLines }, (_, index) => ({
        kind: 'added',
        number: index + 1,
        text: lineText(index),
      })),
    },
  ],
};

const widePages = {
  ...fewChanges,
  files: (): FileDiff[] => [wideFile],
  linesPerPage,
};

const meta = {
  title: 'Tests/Screens/Sessions/Session/ChangesSideways',
  globals: { mode: 'light' },
  args: { catalog: widePages },
  render: (args): JSX.Element => <MemoryChangesInspector {...args} />,
} satisfies Meta<typeof MemoryChangesInspector>;

export default meta;

type Story = StoryObj<typeof meta>;

const lineOf = (index: number): HTMLElement | undefined =>
  screen
    .queryAllByTestId('diff-line')
    .find((line) => line.textContent === lineText(index));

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
