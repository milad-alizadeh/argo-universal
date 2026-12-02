import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { recordedAcpContent } from '../../../../lib/product/acp-feed-content.mocks';
import { toFeedView } from '../../view/to-feed-view';
import { compactingNotice } from '../feed-notice/feed-notice-fixtures';
import { Feed } from '../feed/feed';
import {
  thinkingHeader,
  workingLiveHeader,
} from '../live-header/live-header-fixtures';
import { completedCommand } from '../tool-call.mocks';
import { conversationPromptDuringToolCall } from './feed-content-fixtures';

const { rows, snapshot } = recordedAcpContent('agent-1');

const meta = {
  title: 'Feed/FeedContent',
  component: Feed,
  args: {
    items: toFeedView(rows, snapshot).items,
    liveHeader: null,
    loadingOlder: false,
    onStartReached: (): void => {},
    imageUrl: (): string => '',
  },
  argTypes: {
    items: { control: false },
    liveHeader: { control: false },
    liveToolCall: { control: false },
    loadingOlder: { control: 'boolean' },
    onStartReached: { control: false },
    imageUrl: { control: false },
    checkoutBranch: { control: 'text' },
    now: { control: 'number' },
    onOpenSubagent: { control: false },
    onAtEndChange: { control: false },
  },
  parameters: { screenPreview: true },
} satisfies Meta<typeof Feed>;

export default meta;

type Story = StoryObj<typeof meta>;

// Every content block an Agent can send, drawn through one recorded Feed.
export const SupportedContent: Story = { name: 'Supported content' };

// The Agent works on after a lone Tool call settles: Working titles that call's group, never a line of its own.
export const WorkingAfterToolCall: Story = {
  name: 'Working after a Tool call',
  args: {
    items: toFeedView([completedCommand], snapshot).items,
    ...workingLiveHeader,
  },
};

// The Agent thinks after a lone Tool call settles: the thought titles that call's group, so the Turn's work is one line.
export const ThoughtAfterToolCall: Story = {
  name: 'Thought after a Tool call',
  args: {
    items: toFeedView([completedCommand], snapshot).items,
    ...thinkingHeader,
  },
};

// A Compaction runs while the Agent works: its own row says so, and no Working line draws beneath it.
export const Compacting: Story = {
  args: {
    items: toFeedView([compactingNotice.row], snapshot).items,
    ...workingLiveHeader,
  },
};

// A Conversation's Prompt lands below the command still running: that command's own row says it runs, and no second line repeats it.
export const ConversationPromptDuringToolCall: Story = {
  name: 'Conversation Prompt during a Tool call',
  args: conversationPromptDuringToolCall,
};
