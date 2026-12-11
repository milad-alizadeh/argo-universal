import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { View } from 'react-native';
import { recordedImageUrl } from '../../../../lib/product/feed-message.mocks';
import { FeedImageUrlContext } from '../feed-image';
import {
  claudeOperations,
  parallelOperations,
  runningOperations,
  settledOperations,
} from './operation-group-fixtures';
import { ToolCallGroup } from './tool-call-group';
import {
  allowedOnceGroup,
  allowedOnceHeaderGroup,
  awaitingApprovalGroup,
  parallelGroup,
  runningExpandedGroup,
  runningGroup,
  settledGroup,
  failedCommandsGroup,
  commandLinesGroup,
  imageReadsExpandedGroup,
  imageReadsGroup,
  liveCallOnlyGroup,
} from './tool-call-group-fixtures';
import { renderRecordedActivity } from './tool-call-group-preview.mocks';

const meta = {
  title: 'Feed/ToolCallGroup',
  component: ToolCallGroup,
  argTypes: {
    group: { control: false },
    renderActivity: { control: false },
    initialOpen: { control: 'boolean' },
    now: { control: 'number' },
  },
  args: { ...settledGroup, renderActivity: renderRecordedActivity },
  decorators: [
    (Story): React.JSX.Element => (
      <FeedImageUrlContext.Provider value={recordedImageUrl}>
        <Story />
      </FeedImageUrlContext.Provider>
    ),
  ],
} satisfies Meta<typeof ToolCallGroup>;

export default meta;

type Story = StoryObj<typeof meta>;

// Still running: the live Tool call heads the group and the duration counts up.
export const Running: Story = { args: runningGroup };

// Opened while running: the command that runs behind the read opens under its own title.
export const RunningExpanded: Story = { args: runningExpandedGroup };

// Parallel calls: the live command heads the group while the read it overlaps stays in the list.
export const Parallel: Story = { args: parallelGroup };

// Settled: the group's own title heads it, with no duration.
export const Settled: Story = { args: settledGroup };

// The Tool call waits for a permission answer.
export const AwaitingApproval: Story = { args: awaitingApprovalGroup };

// The permission was answered with Allow once.
export const AllowedOnce: Story = { args: allowedOnceGroup };

export const FailedCommands: Story = { args: failedCommandsGroup };

// Commands an Agent titled by their command lines, each opening by changing into the Checkout.
export const CommandLines: Story = { args: commandLinesGroup };

export const AnsweredLiveHeader: Story = { args: allowedOnceHeaderGroup };

// Reads that returned images: the header ends in an overlapping stack of their thumbnails.
export const ImageReads: Story = { args: imageReadsGroup };

// Opened: each image read ends in a thumbnail instead of drawing a code block.
export const ImageReadsExpanded: Story = { args: imageReadsExpandedGroup };

export const RunningOperation: Story = {
  args: runningOperations,
};

export const SettledOperations: Story = {
  args: settledOperations,
};

export const ParallelOperations: Story = {
  args: parallelOperations,
};

export const ClaudeOperations: Story = {
  args: claudeOperations,
  decorators: [
    (Story): React.JSX.Element => (
      <View className="w-full max-w-160">
        <Story />
      </View>
    ),
  ],
};

// The live call is the only row and has no detail yet, so the header draws no chevron.
export const LiveCallOnly: Story = { args: liveCallOnlyGroup };
