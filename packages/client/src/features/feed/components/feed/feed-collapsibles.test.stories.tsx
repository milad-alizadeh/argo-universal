import { sampleEachFrame } from '@repo/kit/mocks/sample-each-frame';
import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { type ReactElement, useState } from 'react';
import { expect, waitFor, within } from 'storybook/test';
import { recordedAgentMessage } from '../../../../lib/product/feed-message.mocks';
import { workingHeader } from '../live-header/live-header.mocks';
import { Feed, type FeedProps } from './feed';
import { shellCalls, shellItems, completingShell } from './feed-fixtures';
import {
  expandedAttribute,
  feedScrollId,
  openRow,
  scrollAwayFromEnd,
  scrolledToEnd,
  scrollToEnd,
  scrollUp,
  settleWait,
} from './feed-reader.mocks';
import { settledTopOf } from './feed-settled-top.mocks';
import { longRows } from './feed.mocks';
import { feedArgs, PagedFeed } from './paged-feed.mocks';

const meta = {
  title: 'Tests/Feed/Collapsibles',
  component: Feed,
  parameters: { screenPreview: true },
  args: feedArgs,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

// Long enough for the slowest close and the frames after it.
const closingFrames = 40;

const workingLabel = new RegExp(`^${workingHeader.text}`);

function CompletingTurn(args: FeedProps): ReactElement {
  const [running, setRunning] = useState(true);

  const [items] = useState<FeedProps['items']>(() => [
    ...args.items,
    {
      type: 'row',
      row: {
        ...recordedAgentMessage('agent-1', 'edit-and-command'),
        id: 'finishing-answer',
        content: [{ type: 'text', text: 'The release checks passed.' }],
        state: 'settled',
      },
    },
  ]);

  return (
    <>
      <button type="button" onClick={() => setRunning(false)}>
        Complete Turn
      </button>
      <Feed
        {...args}
        items={items}
        liveHeader={running ? workingHeader : null}
      />
    </>
  );
}

export const KeepsTheAnswerStillWhenWorkingCloses: Story = {
  render: (args) => <CompletingTurn {...args} />,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    const working = await canvas.findByRole('status', { name: workingLabel });
    await scrollToEnd(scroll);
    const answer = await canvas.findByText('The release checks passed.');
    const before = answer.getBoundingClientRect().top;
    const finish = canvas.getByRole('button', { name: 'Complete Turn' });

    const offsets = await sampleEachFrame(
      () => finish.click(),
      () => answer.getBoundingClientRect().top,
      closingFrames,
    );

    await expect(working).not.toBeInTheDocument();

    await expect(scrolledToEnd(scroll)).toBe(true);
    await expect(
      Math.max(...offsets, before) - Math.min(...offsets, before),
    ).toBeLessThanOrEqual(1);
  },
};

// Feed disclosures expand inline; code-title tooltip triggers open a popup.
const closedDisclosureRows = (scroll: HTMLElement): HTMLElement[] =>
  within(scroll)
    .queryAllByRole('button', { expanded: false })
    .filter((button) => !button.hasAttribute('aria-haspopup'));

// A command box's own line toggles its output inside a row; it is not a row of the group.
const isRow = (button: HTMLElement): boolean =>
  !button.hasAttribute('aria-haspopup') &&
  !button.closest('[data-testid="command-entry"]');

// Every disclosure row, open or closed.
const disclosureRows = (scroll: HTMLElement): HTMLElement[] =>
  within(scroll)
    .queryAllByRole('button')
    .filter((button) => button.hasAttribute(expandedAttribute))
    .filter(isRow);

// The last two rows, once the open group has drawn them after its own row.
async function lastTwoRowsIn(
  group: HTMLElement,
  rowsOf: () => HTMLElement[],
): Promise<[HTMLElement, HTMLElement]> {
  const inGroup = (row: HTMLElement | undefined): row is HTMLElement =>
    row !== undefined &&
    Boolean(
      group.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING,
    );

  const [trigger, below] = await waitFor(() => {
    const rows = rowsOf().slice(-2);

    if (!rows.every(inGroup) || rows.length < 2)
      throw new Error('The last group has not drawn two rows');

    return rows;
  });

  if (!trigger || !below) throw new Error('No two rows in the last group');

  return [trigger, below];
}

async function fullyOpenedRow(row: HTMLElement): Promise<void> {
  await waitFor(async () => {
    const contentId = row.getAttribute('aria-controls');

    const content = contentId && document.getElementById(contentId);

    if (!content) throw new Error('No content controlled by the row');

    await expect(content.clientHeight).toBeGreaterThan(0);
    await expect(content.scrollHeight).toBe(content.clientHeight);
  }, settleWait);
}

// At the end, closing a row draws the rows above down into its place, while the rows below it hold still on every frame.
export const KeepsRowsBelowStillWhenRowClosesAtEnd: Story = {
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));

    const closedRows = (): HTMLElement[] => closedDisclosureRows(scroll);

    // The last group opens on its own rows.
    const lastGroup = closedRows().at(-1);

    if (!lastGroup) throw new Error('No closed row at the end');
    await openRow(lastGroup);

    // The reader opens one of its rows and reads on to the end, where the next one sits below it.
    const [trigger, below] = await lastTwoRowsIn(lastGroup, closedRows);

    await fullyOpenedRow(lastGroup);
    await openRow(trigger);
    await fullyOpenedRow(trigger);
    await scrollToEnd(scroll);
    await settledTopOf(() => below);

    await expect(scrolledToEnd(scroll)).toBe(true);

    const tops = await sampleEachFrame(
      () => trigger.click(),
      () => below.getBoundingClientRect().top,
      closingFrames,
    );

    await expect(trigger).toHaveAttribute(expandedAttribute, 'false');
    await expect(tops).toEqual(tops.map(() => tops[0]));
  },
};

export const KeepsPlaceWhenRowOpens: Story = {
  render: (args) => <PagedFeed {...args} rows={longRows} />,
  play: async ({ canvas }) => {
    await settleLayout('phone');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));

    // Away from the end, opening a row grows the Feed below it and leaves the rows above where they were.
    const closedRowInTopHalf = (): HTMLElement | undefined => {
      const view = scroll.getBoundingClientRect();

      return closedDisclosureRows(scroll).find((button) => {
        const { top } = button.getBoundingClientRect();

        return top > view.top + 40 && top < view.top + view.height / 2;
      });
    };

    await scrollAwayFromEnd(canvas, scroll);

    // Reads back a third of a screen at a time until a closed row sits in the top half.
    const trigger = await waitFor(
      () => {
        const found = closedRowInTopHalf();

        if (found) return found;
        scrollUp(scroll, scroll.clientHeight / 3);
        throw new Error('No closed row in view');
      },
      { timeout: 5000, interval: 100 },
    );

    const triggerTop = trigger.getBoundingClientRect().top;

    // The trigger's collapsible, which grows as it opens: a command's whole entry, or a disclosure's parent.
    const collapsible =
      trigger.closest<HTMLElement>('[data-testid="command-entry"]') ??
      trigger.parentElement;

    if (!collapsible) throw new Error('No collapsible around the row');
    const heightBefore = collapsible.offsetHeight;
    trigger.click();
    await waitFor(() =>
      expect(trigger).toHaveAttribute(expandedAttribute, 'true'),
    );
    // Once the row stops growing, the open has finished.
    let lastHeight = heightBefore;
    await waitFor(
      async () => {
        const height = collapsible.offsetHeight;
        const stoppedGrowing = height > heightBefore && height === lastHeight;
        lastHeight = height;
        await expect(stoppedGrowing).toBe(true);
      },
      { timeout: 5000, interval: 250 },
    );
    // Legend rounds the scroll on each layout pass while the row grows, which leaves it at most a few pixels off.
    await expect(
      Math.abs(trigger.getBoundingClientRect().top - triggerTop),
    ).toBeLessThanOrEqual(3);
    await expect(scrolledToEnd(scroll)).toBe(false);
  },
};

// Long enough for the slowest open and the frames after it.
const openingFrames = 40;

const groupName = 'Ran 1 command, Edited 2 files';

// The newest group of a command and two edits, opened down to one file's patch inside its edits.
async function openedEditsInGroup(
  canvas: ReturnType<typeof within>,
): Promise<HTMLElement> {
  const group = (await canvas.findAllByRole('button', { name: groupName })).at(
    -1,
  );

  if (!group?.parentElement) throw new Error('No command and edits group');
  await openRow(group);
  const inGroup = within(group.parentElement);
  const edits = await inGroup.findByRole('button', { name: 'Edited 2 files' });
  await openRow(edits);

  const file = await inGroup.findByRole('button', {
    name: /^Edited large\.txt, plus \d+, minus \d+$/,
  });

  await openRow(file);
  await fullyOpenedRow(file);
  await fullyOpenedRow(edits);

  return edits;
}

const feedRowId = 'feed-column';

// The Feed row holding an element, and how far below its top the next row starts.
function rowAndNextRow(
  element: HTMLElement,
  scroll: HTMLElement,
): () => { height: number; nextRowAt: number } {
  return () => {
    const row = element.closest<HTMLElement>(`[data-testid="${feedRowId}"]`);

    if (!row) throw new Error('No Feed row around the element');
    const { top, height } = row.getBoundingClientRect();

    const nextTop = within(scroll)
      .queryAllByTestId(feedRowId)
      .flatMap((other) => {
        const otherTop = other.getBoundingClientRect().top;

        return otherTop > top ? [otherTop] : [];
      })
      .sort((a, b) => a - b)[0];

    return { height, nextRowAt: (nextTop ?? top + height) - top };
  };
}

// Reads a row and the row below it on each frame of a press, until both have settled.
async function rowsWhilePressing(
  press: HTMLElement,
  read: () => { height: number; nextRowAt: number },
): Promise<{ height: number; nextRowAt: number }[]> {
  const readings: { height: number; nextRowAt: number }[] = [];
  await sampleEachFrame(
    () => press.click(),
    () => readings.push(read()),
    openingFrames,
  );

  return readings;
}

const nextRowMisplaced = ({
  height,
  nextRowAt,
}: {
  height: number;
  nextRowAt: number;
}): boolean => Math.abs(nextRowAt - height) > 1;

/*
 * A nested row closed and opened again moves the rows below it with it on every frame. Its rows
 * closed with it, so it opens straight to its new size, never to the size it had before.
 */
export const MovesRowsBelowWithNestedRowClosingAndOpeningAgain: Story = {
  play: async ({ canvas }) => {
    await settleLayout('wide');
    const scroll = await canvas.findByTestId(feedScrollId);
    await waitFor(() => expect(scrolledToEnd(scroll)).toBe(true));
    const edits = await openedEditsInGroup(canvas);
    const read = rowAndNextRow(edits, scroll);

    const closing = await rowsWhilePressing(edits, read);
    const opening = await rowsWhilePressing(edits, read);

    await expect(edits).toHaveAttribute(expandedAttribute, 'true');
    await expect([...closing, ...opening].filter(nextRowMisplaced)).toEqual([]);
    const heights = opening.map(({ height }) => height);
    await expect(heights).toEqual(heights.toSorted((a, b) => a - b));
  },
};

const hideOutput = 'Hide output';

const outputText = 'command-output-text';

const outputPreview = 'command-output-preview';

const shellBox = { name: 'Shell' };

// The commands run as one group, titled by the command that waits for approval.
const shellGroup = { name: /^rm -rf node_modules/ };

// Waits for at least `least` rows drawn by `rowsOf`, as a group draws its rows after it opens.
function rowsDrawn(
  rowsOf: () => HTMLElement[],
  least = 1,
): Promise<HTMLElement[]> {
  return waitFor(() => {
    const rows = rowsOf();

    if (rows.length < least) throw new Error('The rows have not drawn yet');

    return rows;
  });
}

// Opens the group of commands, then each command's row, which stays folded until pressed, and returns their Shell boxes.
async function openedShellBoxes(
  canvas: ReturnType<typeof within>,
): Promise<HTMLElement[]> {
  const group = await canvas.findByRole('button', shellGroup);

  await expect(canvas.queryByRole('group', shellBox)).toBeNull();
  await openRow(group);

  const rows = await rowsDrawn(() =>
    canvas.queryAllByRole('button', { expanded: false }).filter(isRow),
  );

  for (const row of rows) await openRow(row);

  return canvas.findAllByRole('group', shellBox);
}

// One group holds the commands; each command's row, once pressed, opens over its Shell box and what it printed.
export const IndependentShellCalls: Story = {
  args: shellCalls,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const cards = await openedShellBoxes(canvas);
    await expect(cards).toHaveLength(11);
    const [first, second] = cards;
    const approval = cards.at(-1);

    if (!first || !second || !approval)
      throw new Error('Need consecutive commands');
    await expect(within(first).getByTestId(outputText)).toHaveTextContent(
      '{"count": 42} Ready',
    );
    await expect(
      canvas.getAllByRole('button', { name: hideOutput }),
    ).toHaveLength(cards.length);
    await expect(first.textContent?.match(/import json/g)).toHaveLength(1);
    await expect(
      canvas.queryByText(/^(Input|Output|MCP|MCP tool|Tool call)$/i),
    ).toBeNull();
    await expect(within(approval).getByRole('status')).toHaveTextContent(
      'Awaiting approval',
    );

    // Each box still hides and shows its own output.
    const shown = canvas.getAllByTestId(outputPreview).length;

    await userEvent.click(
      within(first).getByRole('button', { name: hideOutput }),
    );
    await waitFor(() =>
      expect(canvas.getAllByTestId(outputPreview)).toHaveLength(shown - 1),
    );
    await expect(within(second).getByTestId(outputText)).toHaveTextContent(
      '12 a1b2c3d',
    );
  },
};

function StreamingShellCalls(args: FeedProps): ReactElement {
  const [chunk, setChunk] = useState('');

  return (
    <>
      <button type="button" onClick={() => setChunk('\nFinished suite')}>
        Append output
      </button>
      <Feed {...args} items={shellItems(chunk)} />
    </>
  );
}

export const StreamingShell: Story = {
  args: shellCalls,
  render: (args) => <StreamingShellCalls {...args} />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    const cards = await openedShellBoxes(canvas);
    const running = cards.at(-2);

    if (!running) throw new Error('Need a running command');
    await expect(within(running).getByTestId(outputText)).toHaveTextContent(
      'RUN',
    );
    await userEvent.click(
      canvas.getByRole('button', { name: 'Append output' }),
    );
    await waitFor(() =>
      expect(within(running).getByTestId(outputText)).toHaveTextContent(
        'Finished suite',
      ),
    );
  },
};

function CompletingShell(args: FeedProps): ReactElement {
  const [stage, setStage] = useState(0);

  return (
    <>
      <button type="button" onClick={() => setStage(stage + 1)}>
        Advance call
      </button>
      <Feed {...args} items={completingShell(stage)} />
    </>
  );
}

// A Shell box a person opened stays open through completion; once a second command joins, each is a folded row.
export const ShellStaysOpenUntilASecondCommand: Story = {
  args: shellCalls,
  render: (args) => <CompletingShell {...args} />,
  play: async ({ canvas, canvasElement, userEvent }) => {
    await settleLayout('wide');

    // The running command titles its group: opening the group shows its Shell box and what it prints.
    const [group] = await rowsDrawn(() => disclosureRows(canvasElement));

    if (!group) throw new Error('No command to open');
    await openRow(group);
    const advance = canvas.getByRole('button', { name: 'Advance call' });
    await userEvent.click(advance);
    await expect(canvas.getByTestId(outputText)).toHaveTextContent('RUN');
    await userEvent.click(advance);

    // A second command makes each a row of the group, folded until a person opens it.
    const [first] = await rowsDrawn(
      () => closedDisclosureRows(canvasElement).filter(isRow),
      2,
    );

    if (!first) throw new Error('No command row');
    await expect(canvas.queryByRole('group', shellBox)).toBeNull();
    await openRow(first);
    await expect(canvas.getByTestId(outputText)).toHaveTextContent('RUN');
  },
};
