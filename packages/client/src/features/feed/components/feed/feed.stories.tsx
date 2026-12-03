import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type { ReactElement } from 'react';
import { Feed } from './feed';
import {
  loadingEarlier,
  messageWithThreeImages,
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
