import type { AgentMessage } from '@repo/contracts';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import { recordedAcpContent } from '../../../../lib/product/acp-feed-content.mocks';
import { toFeedView } from '../../view/to-feed-view';
import {
  compactingNotice,
  errorNotice,
} from '../feed-notice/feed-notice-fixtures';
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

const retryProgress =
  'Retrying (attempt 1/3, waiting 2s)...Retrying (attempt 2/3, waiting 4s)...Retrying (attempt 3/3, waiting 8s)...';

const { sessionId, turnId } = errorNotice.row;

const retryMessage = (text: string): AgentMessage => ({
  id: 'pi-retry-progress',
  sessionId,
  turnId,
  position: 0,
  revision: 1,
  state: 'settled' as const,
  sessionUpdate: 'agent_message' as const,
  messageId: 'pi-retry-progress',
  content: [{ type: 'text' as const, text }],
});

export const PiRetryBefore: Story = {
  args: {
    items: toFeedView(
      [retryMessage(retryProgress + 'Retry finished, resuming.')],
      snapshot,
    ).items,
  },
};

export const PiRetryFailed: Story = {
  args: {
    items: toFeedView(
      [
        retryMessage(retryProgress),
        {
          ...errorNotice.row,
          position: 1,
          title: 'Provider retries failed',
          description:
            '429 This request would exceed your account’s rate limit. Please try again later.',
        },
      ],
      snapshot,
    ).items,
  },
};
