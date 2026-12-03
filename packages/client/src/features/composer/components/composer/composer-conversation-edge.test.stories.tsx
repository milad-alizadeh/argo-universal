import { settleLayout, type LayoutName } from '@repo/kit/mocks/story-layout';
import { expect, fn, waitFor } from 'storybook/test';
import { SessionLayout } from '#lib/product/session-layout';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import {
  edgeBlockedComposer,
  edgeConnectingComposer,
  edgeListeningComposer,
  edgeMutedComposer,
  edgeReconnectingComposer,
  edgeTalkingComposer,
  edgeThinkingComposer,
} from './composer-conversation-edge-fixtures';
import { conversationIsOpenHere } from './composer-edge';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation/Edge' };

export default meta;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const onCall = (
  layout: Extract<LayoutName, 'wide' | 'phone'>,
  play: (canvas: Canvas) => Promise<void>,
  args: NonNullable<Story['args']> = edgeTalkingComposer,
): Story => ({
  render: (args) => (
    <Composer {...composerProps({ ...args, sessionStarted: true })} />
  ),
  args,
  play: async ({ canvas }) => {
    await settleLayout(layout);
    await play(canvas);
  },
});

// The timer stays inside the status edge at every width.
const statusEdges = (layout: 'wide' | 'phone'): Story =>
  onCall(layout, async (canvas) => {
    const edge = canvas
      .getByTestId('conversation-edge')
      .getBoundingClientRect();

    const timer = canvas.getByText('2:51').getBoundingClientRect();

    await expect(timer.bottom).toBeLessThanOrEqual(edge.bottom);
    await expect(timer.top).toBeGreaterThanOrEqual(edge.top);
  });

export const StatusEdgeWide = statusEdges('wide');

export const StatusEdgePhone = statusEdges('phone');

const readLevel = fn(() => 0.7);

export const BackgroundReadsLevel: Story = {
  beforeEach: () => {
    readLevel.mockClear();
  },
  ...onCall(
    'wide',
    async () => {
      await waitFor(() =>
        expect(readLevel.mock.calls.length).toBeGreaterThan(1),
      );
    },
    {
      ...edgeTalkingComposer,
      conversation: { ...edgeTalkingComposer.conversation, level: readLevel },
    },
  ),
  render: (args) => {
    const props = composerProps({ ...args, sessionStarted: true });
    const conversation = props.conversation;

    return (
      <SessionLayout
        header={null}
        feed={null}
        composer={<Composer {...props} />}
        conversation={
          conversationIsOpenHere(conversation) ? conversation : undefined
        }
      />
    );
  },
};

const phoneState = (args: NonNullable<Story['args']>, name: string): Story =>
  onCall(
    'phone',
    async (canvas) => {
      await expect(await canvas.findByRole('img', { name })).toBeVisible();
      await expect(canvas.queryByText(name)).not.toBeInTheDocument();
      await expect(canvas.queryByPlaceholderText(name)).not.toBeInTheDocument();
    },
    args,
  );

export const PhoneConnecting = phoneState(
  edgeConnectingComposer,
  'Connecting…',
);

export const PhoneListening = phoneState(edgeListeningComposer, 'Listening');

export const PhoneTalking = phoneState(edgeTalkingComposer, 'Talking');

export const PhoneThinking = phoneState(edgeThinkingComposer, 'Thinking');

export const PhoneMuted = phoneState(edgeMutedComposer, 'Mic off');

export const PhoneReconnecting = phoneState(
  edgeReconnectingComposer,
  'Reconnecting…',
);

export const PhoneBlocked = phoneState(edgeBlockedComposer, 'Mic blocked');
