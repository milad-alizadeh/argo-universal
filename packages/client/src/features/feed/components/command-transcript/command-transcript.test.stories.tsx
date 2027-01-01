import type { ToolCallUpdate } from '@repo/contracts';
import { layoutWidths, settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useState } from 'react';
import { Pressable, Text } from 'react-native';
import { expect, waitFor, within } from 'storybook/test';
import type { FeedToolCall } from '../../view/feed-view';
import { previewLines } from './command-entry-row';
import { CommandTranscript } from './command-transcript';
import {
  awaitingApprovalCommand,
  longCommand,
  longOutput,
  personRunCommand,
  settledCommands,
  waitingCommand,
} from './command-transcript-fixtures';

const meta = {
  title: 'Tests/Feed/CommandTranscript',
  component: CommandTranscript,
  args: settledCommands,
} satisfies Meta<typeof CommandTranscript>;

export default meta;

type Story = StoryObj<typeof meta>;

const expanded = 'aria-expanded';

const previews = (canvas: ReturnType<typeof within>): HTMLElement[] =>
  canvas.queryAllByTestId('command-output-preview');

// Each command's own line is the button that says whether its output shows.
const commandLines = (canvas: ReturnType<typeof within>): HTMLElement[] =>
  canvas
    .getAllByRole('button')
    .filter((button: HTMLElement) => button.hasAttribute(expanded));

// Each line opens and closes its own output; a press or the keyboard does it.
export const Disclosure: Story = {
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const [first, second] = commandLines(canvas);

    if (!first || !second) throw new Error('The fixture needs two commands');

    await expect(previews(canvas)).toHaveLength(0);
    await expect(first).toHaveAttribute(expanded, 'false');

    await userEvent.click(first);
    await expect(first).toHaveAttribute(expanded, 'true');
    await expect(previews(canvas)).toHaveLength(1);
    await expect(second).toHaveAttribute(expanded, 'false');

    second.focus();
    await userEvent.keyboard('{Enter}');
    await expect(second).toHaveAttribute(expanded, 'true');
    await expect(previews(canvas)).toHaveLength(2);

    await userEvent.click(first);
    await expect(first).toHaveAttribute(expanded, 'false');
    // A closing output animates out before it leaves.
    await waitFor(() => expect(previews(canvas)).toHaveLength(1));
    // The output is drawn once, under its command, never again as a card of its own.
    await expect(canvas.queryByText('Output', { exact: true })).toBeNull();
  },
};

function onlyCall(): FeedToolCall {
  const [call] = waitingCommand.calls;

  if (!call) throw new Error('The waiting fixture needs a command');

  return call;
}

const waitingCall = onlyCall();

const printed = (row: ToolCallUpdate, output: string): ToolCallUpdate => ({
  ...row,
  content: row.content.map((block) =>
    block.type === 'terminal' ? { ...block, output } : block,
  ),
});

const outputAfter = (chunks: number): string =>
  Array.from({ length: chunks }, (_, at) => `chunk ${at + 1}`).join('\n');

// Stands in for the Agent: each press sends the command's output so far, as Tool call updates do.
function ArrivingOutput(): React.JSX.Element {
  const [chunks, setChunks] = useState(0);

  const call: FeedToolCall = {
    ...waitingCall,
    row: printed(waitingCall.row, outputAfter(chunks)),
  };

  return (
    <>
      <Pressable role="button" onPress={() => setChunks((at) => at + 5)}>
        <Text>Print more</Text>
      </Pressable>
      <CommandTranscript calls={[call]} initialOutputMode="expanded" />
    </>
  );
}

const shownLines = (preview: HTMLElement): string[] =>
  (within(preview).getByTestId('command-output-text').textContent ?? '').split(
    '\n',
  );

// Output arrives into the open preview, which keeps to its last lines however much comes.
export const ArrivingOutputStaysBounded: Story = {
  render: () => <ArrivingOutput />,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    const more = canvas.getByRole('button', { name: 'Print more' });

    await expect(
      canvas.getAllByText('Waiting for output').length,
    ).toBeGreaterThan(0);

    await userEvent.click(more);
    await waitFor(() =>
      expect(canvas.getByText(/chunk 5$/)).toBeInTheDocument(),
    );
    await expect(canvas.queryByText('Waiting for output')).toBeNull();

    for (let press = 0; press < 4; press += 1) await userEvent.click(more);

    const [preview] = previews(canvas);

    if (!preview) throw new Error('The open command needs its preview');

    await waitFor(() => expect(preview).toHaveTextContent('chunk 25'));
    await expect(shownLines(preview)).toHaveLength(previewLines);
    await expect(preview).not.toHaveTextContent(/chunk 1\b/);
    await expect(canvas.getByText(/\b25 lines/)).toBeVisible();
  },
};

const body = (): ReturnType<typeof within> => within(document.body);

// Open full log shows every line the command printed, not only the preview's.
export const OpenFullOutput: Story = {
  args: longOutput,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('wide');
    await expect(canvas.queryByText('line 1 of 240')).toBeNull();

    // The full log opens from a labelled action under the output; the line has no icon for it.
    await expect(
      canvas.queryByRole('button', { name: /^Open full output/ }),
    ).toBeNull();
    await userEvent.click(
      canvas.getByRole('button', { name: /^Open full log: pnpm vitest/ }),
    );

    const output = await body().findByTestId('command-output');

    await waitFor(() =>
      expect(within(output).getByText('line 240 of 240')).toBeVisible(),
    );
    await expect(
      body().queryByText(/^(Input|Output|MCP|MCP tool|Tool call)$/i),
    ).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(body().queryByTestId('command-output')).toBeNull(),
    );
  },
};

// A command longer than the line wraps inside the transcript; nothing runs past its edge.
export const LongCommandWraps: Story = {
  args: longCommand,
  play: async ({ canvas, userEvent }) => {
    await settleLayout('phone');
    const transcript = canvas.getByRole('group', { name: 'Shell' });
    const command = canvas.getByTestId('command-text');
    await expect(command.scrollWidth).toBeGreaterThan(command.clientWidth);
    await userEvent.click(canvas.getByRole('button', { name: 'Show output' }));
    await waitFor(() =>
      expect(command.scrollWidth).toBeLessThanOrEqual(command.clientWidth),
    );
    const bounds = transcript.getBoundingClientRect();

    await expect(command.getBoundingClientRect().right).toBeLessThanOrEqual(
      bounds.right,
    );
    await expect(bounds.right).toBeLessThanOrEqual(window.innerWidth);
    await expect(command).toHaveTextContent(/head -20$/);
  },
};

// A command awaiting approval says so in a band of its own, which stays inside the transcript at phone width.
function approvalBandFits(width: number): Story {
  return {
    args: awaitingApprovalCommand,
    play: async ({ canvas }) => {
      await settleLayout(width);
      const band = canvas.getByTestId('command-approval');
      const transcript = canvas.getByRole('group', { name: 'Shell' });

      await expect(band).toHaveAttribute('role', 'status');
      await expect(band).toHaveTextContent(/Awaiting approval/);
      await expect(band.getBoundingClientRect().right).toBeLessThanOrEqual(
        transcript.getBoundingClientRect().right,
      );
    },
  };
}

export const ApprovalBandWide = approvalBandFits(layoutWidths.wide);

export const ApprovalBandPhone = approvalBandFits(layoutWidths.phone);

// A command the person ran says so on its card; one the Agent ran says nothing.
export const SaysWhoRanIt: Story = {
  args: personRunCommand,
  play: async ({ canvas }) => {
    await settleLayout('phone');

    await expect(canvas.getByText('you ran this')).toBeVisible();
  },
};

export const AgentCommandSaysNothing: Story = {
  args: settledCommands,
  play: async ({ canvas }) => {
    await settleLayout('phone');

    await expect(canvas.queryByText('you ran this')).toBeNull();
  },
};
