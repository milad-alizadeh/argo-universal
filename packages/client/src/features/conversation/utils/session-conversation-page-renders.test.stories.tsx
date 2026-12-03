import { renderCounter } from '@repo/kit/mocks/render-counts';
import { Text } from '@repo/kit/primitives/content/text';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Profiler, useCallback, useEffect, useState } from 'react';
import { TextInput } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import {
  type ComposerConversation,
  conversationIsOpenHere,
} from '#features/composer';
import { SessionLayout } from '#lib/product/session-layout';
import { FakeConversationConnection } from '../../../../mocks/conversation/fake-conversation-connection';
import { conversationLevel } from '../types/conversation-connection';
import { sessionConversation } from './session-conversation';
import { sessionPageConversation } from './session-conversation-page';
import { callIn, inputOf, statusOf } from './session-conversation.test.mocks';

const meta = {
  title: 'Tests/Conversation/SessionGlowRenders',
  component: SessionLayout,
  tags: ['!autodocs'], // A render-count test, not a state to document.
  parameters: { screenPreview: true },
  args: {
    header: <Text>Session</Text>,
    feed: <Text>Feed</Text>,
    composer: <TextInput accessibilityLabel="Message" />,
  },
} satisfies Meta<typeof SessionLayout>;

export default meta;

type Story = StoryObj<typeof meta>;

const connection = new FakeConversationConnection();

// Puts the level on a call's slot, as the Composer's edge does.
const withLevel = (
  slot: ComposerConversation | undefined,
  _status: unknown,
  level: (() => number) | undefined,
): ComposerConversation | undefined =>
  conversationIsOpenHere(slot) ? { ...slot, ...(level && { level }) } : slot;

const ticker: { tick: (() => void) | null } = { tick: null };

const renders = renderCounter('session-glow');

/*
 * The Session page the Conversation belongs to, drawn again each second as its clock ticks and its Feed grows,
 * with the slot built the way `useSessionConversation` builds it: one level getter for the connection.
 */
function TickingSession(
  props: React.ComponentProps<typeof SessionLayout>,
): React.JSX.Element {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    ticker.tick = (): void => setSeconds((ticked) => ticked + 1);

    return (): void => {
      ticker.tick = null;
    };
  }, []);

  const input = inputOf(statusOf(callIn('s1')), 's1');
  const level = useCallback(() => conversationLevel(connection), []);
  const page = sessionPageConversation(
    connection,
    sessionConversation({ ...input, now: input.now + seconds * 1000 }),
    { drawEdge: withLevel, level },
  );

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <SessionLayout
        {...props}
        feed={<Text>{`Feed after ${seconds} s`}</Text>}
        conversation={
          conversationIsOpenHere(page.conversation)
            ? page.conversation
            : undefined
        }
      />
    </Profiler>
  );
}

const ticks = 3;

// Staying on the Session the Conversation belongs to never draws its glow again: only the Conversation's levels move it.
export const GlowDoesNotRenderWhileTheSessionUpdates: Story = {
  render: (args) => <TickingSession {...args} />,
  play: async ({ canvas, canvasElement }) => {
    await canvas.findByText('Feed after 0 s');
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-voice-beam]')).not.toBeNull(),
    );

    const counts = await renders.during(canvasElement, async () => {
      for (let tick = 1; tick <= ticks; tick += 1) {
        ticker.tick?.();
        await canvas.findByText(`Feed after ${tick} s`);
      }
    });

    await expect(counts.SessionLayout?.updates).toHaveLength(ticks);
    await expect(counts.VoiceGlow).toBeUndefined();
  },
};
