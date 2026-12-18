import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { action } from 'storybook/actions';
import { WithStartedSessionRows } from '../started-sessions/started-session-rows.mocks';
import { Feed } from './feed';
import {
  cursorTurnSteps,
  loadingEarlier,
  shellCalls,
  messageWithThreeImages,
  startedSessions,
  subagentActions,
  toolCalls,
} from './feed-fixtures';

const meta = {
  title: 'Feed/Feed',
  parameters: { screenPreview: true },
  render: (args): ReactElement => <Feed {...args} />,
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

export const LoadingEarlier: Story = { args: loadingEarlier };

export const MessageWithThreeImages: Story = { args: messageWithThreeImages };

// Tool call headers, each with its icon, title and chevron; a header opens its group.
export const ToolCalls: Story = { args: toolCalls };

export const SubagentActions: Story = {
  args: { ...subagentActions, onOpenSubagent: () => {} },
};

// Sessions the Agent started, as their Sessions list rows on one plate between its messages.
export const StartedSessions: Story = {
  args: startedSessions,
  decorators: [
    (Story): ReactElement => (
      <WithStartedSessionRows onSelect={action('Open Session')}>
        <Story />
      </WithStartedSessionRows>
    ),
  ],
};

export const ShellCalls: Story = { args: shellCalls };

// A Cursor Agent's Turn, its text segments as messages between their Tool calls.
export const CursorTurnSteps: Story = { args: cursorTurnSteps };
