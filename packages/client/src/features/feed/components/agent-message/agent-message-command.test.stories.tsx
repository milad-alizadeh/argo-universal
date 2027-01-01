import { settleLayout } from '@repo/kit/mocks/story-layout';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { expect, fn } from 'storybook/test';
import { AgentMessage } from './agent-message';
import {
  codeAnswer,
  shellAnswer,
  shellBlockAnswer,
  streamingCommandAnswer,
} from './agent-message-fixtures';
import { RunCommandContext } from './run-command';

const meta = {
  title: 'Tests/Feed/AgentMessage/Command',
  component: AgentMessage,
  args: shellAnswer,
} satisfies Meta<typeof AgentMessage>;

export default meta;

type Story = StoryObj<typeof meta>;

const run = fn();

function Runnable({
  message,
}: {
  message: typeof shellAnswer;
}): React.JSX.Element {
  return (
    <RunCommandContext value={run}>
      <AgentMessage {...message} />
    </RunCommandContext>
  );
}

// Play runs the command, and only the press does: drawing the message runs nothing.
export const PlayRunsTheCommandOnce: Story = {
  render: () => <Runnable message={shellAnswer} />,
  play: async ({ canvas, userEvent }) => {
    run.mockClear();
    await settleLayout('phone');

    const play = canvas.getByRole('button', { name: 'Run: git status' });

    await expect(run).not.toHaveBeenCalled();

    await userEvent.click(play);

    await expect(run).toHaveBeenCalledTimes(1);
    await expect(run).toHaveBeenCalledWith('git status');
  },
};

// The whole block runs, every line of it.
export const PlayRunsEveryLineOfABlock: Story = {
  render: () => <Runnable message={shellBlockAnswer} />,
  play: async ({ canvas, userEvent }) => {
    run.mockClear();
    await settleLayout('phone');

    await userEvent.click(
      canvas.getByRole('button', { name: 'Run: cd apps/server\npnpm test' }),
    );

    await expect(run).toHaveBeenCalledTimes(1);
    await expect(run).toHaveBeenCalledWith('cd apps/server\npnpm test');
  },
};

// Outside a Session there is no Terminal to run in, so the fence offers Copy alone.
export const NoPlayWithoutATerminal: Story = {
  args: shellAnswer,
  play: async ({ canvas }) => {
    await settleLayout('phone');

    await expect(canvas.queryByRole('button', { name: /^Run:/u })).toBeNull();
    // Copy is revealed by hovering the block, so it is there without being drawn.
    await expect(
      canvas.getByRole('button', { name: 'Copy command' }),
    ).toBeInTheDocument();
  },
};

// Only a shell fence runs; other code keeps its plain block.
export const NoPlayOnOtherLanguages: Story = {
  render: () => <Runnable message={codeAnswer} />,
  play: async ({ canvas }) => {
    await settleLayout('phone');

    await expect(canvas.queryByRole('button', { name: /^Run:/u })).toBeNull();
    await expect(
      canvas.getByRole('button', { name: 'Copy code' }),
    ).toBeInTheDocument();
  },
};

// A fence the Agent is still writing offers no Play: pressing it would run half a command.
export const NoPlayWhileTheFenceIsOpen: Story = {
  render: () => (
    <RunCommandContext value={run}>
      <AgentMessage {...streamingCommandAnswer} />
    </RunCommandContext>
  ),
  play: async ({ canvas }) => {
    await settleLayout('phone');

    await expect(canvas.getByTestId('code-text')).toHaveTextContent('git stat');
    await expect(canvas.queryByRole('button', { name: /^Run:/u })).toBeNull();
  },
};
