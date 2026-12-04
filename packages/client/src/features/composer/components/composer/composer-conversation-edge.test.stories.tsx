import { reduceMotion } from '@repo/kit/mocks/reduced-motion';
import { settleLayout, type LayoutName } from '@repo/kit/mocks/story-layout';
import { expect, fn, waitFor } from 'storybook/test';
import { cdp } from 'vitest/browser';
import { SessionLayout } from '#lib/product/session-layout';
import { composerProps } from '../../../../../mocks/composer-mock';
import type { Story } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { meta as composerTestMeta } from '../../../../../mocks/composer/composer-story-context.test.mocks';
import { Composer } from './composer';
import {
  edgeBlockedComposer,
  edgeConnectingComposer,
  edgeConnectedComposer,
  edgeMutedComposer,
  edgeReconnectingComposer,
} from './composer-conversation-edge-fixtures';
import { conversationIsOpenHere } from './composer-edge';
import { microphoneButtonId } from './composer-mute-buttons';

const meta = { ...composerTestMeta, title: 'Tests/Composer/Conversation/Edge' };

export default meta;

type Canvas = Parameters<NonNullable<Story['play']>>[0]['canvas'];

const onCall = (
  layout: Extract<LayoutName, 'wide' | 'phone'>,
  play: (canvas: Canvas) => Promise<void>,
  args: NonNullable<Story['args']> = edgeConnectedComposer,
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

// The caption shares the toolbar with the microphone at both browser widths.
const statusEdges = (layout: 'wide' | 'phone'): Story =>
  onCall(layout, async (canvas) => {
    const caption = canvas
      .getByTestId('conversation-edge')
      .getBoundingClientRect();

    const message = canvas
      .getByRole('textbox', { name: 'Message' })
      .getBoundingClientRect();

    await expect(caption.top).toBeGreaterThanOrEqual(message.bottom);

    const mic = canvas.getByTestId(microphoneButtonId);

    await waitFor(async () => {
      const box = mic.getBoundingClientRect();

      await expect(caption.right).toBeLessThanOrEqual(box.left);
      await expect(caption.top).toBeLessThan(box.bottom);
      await expect(caption.bottom).toBeGreaterThan(box.top);
    });
  });

export const StatusEdgeWide = statusEdges('wide');

export const StatusEdgeCompactWeb = statusEdges('phone');

const readLevel = fn(() => 0.7);

export const BackgroundReadsLevel: Story = {
  beforeEach: async () => {
    readLevel.mockClear();

    return reduceMotion();
  },
  ...onCall(
    'wide',
    async () => {
      await expect(readLevel).not.toHaveBeenCalled();
      await cdp().send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }],
      });

      await waitFor(() =>
        expect(readLevel.mock.calls.length).toBeGreaterThan(1),
      );
    },
    {
      ...edgeConnectedComposer,
      conversation: { ...edgeConnectedComposer.conversation, level: readLevel },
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

const compactWebState = (
  args: NonNullable<Story['args']>,
  name: string,
): Story =>
  onCall(
    'phone',
    async (canvas) => {
      await expect(canvas.getByLabelText(name)).toBeVisible();
      await expect(canvas.queryByPlaceholderText(name)).not.toBeInTheDocument();
    },
    args,
  );

export const CompactWebConnecting = compactWebState(
  edgeConnectingComposer,
  'Connecting…',
);

export const CompactWebConnected = compactWebState(
  edgeConnectedComposer,
  '2:43',
);

export const CompactWebMuted = compactWebState(edgeMutedComposer, '3:10');

export const CompactWebReconnecting = compactWebState(
  edgeReconnectingComposer,
  '3:14',
);

export const CompactWebBlocked = compactWebState(edgeBlockedComposer, '3:20');
