import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { action } from 'storybook/actions';
import { WithStartedSessionRows } from '../started-sessions/started-session-rows.mocks';
import { Feed } from './feed';
import {
  loadingEarlier,
  messageWithThreeImages,
  startedSessions,
  subagentActions,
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
