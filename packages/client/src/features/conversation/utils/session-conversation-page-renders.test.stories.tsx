import { nextFrames } from '@repo/kit/mocks/next-frames';
import { renderCounter } from '@repo/kit/mocks/render-counts';
import { phoneInset } from '@repo/kit/mocks/story-layout';
import { Text } from '@repo/kit/primitives/content/text';
import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { Profiler, useState } from 'react';
import { Pressable, TextInput } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { conversationIsOpenHere } from '#features/composer';
import { SessionLayout } from '#lib/product/session-layout';
import { FakeConversationConnection } from '../../../../mocks/conversation/fake-conversation-connection';
import { useSessionPageConversation } from '../hooks/use-session-page-conversation';
import { sessionConversation } from './session-conversation';
import { callIn, inputOf, statusOf } from './session-conversation.test.mocks';

const meta = {
  title: 'Tests/Conversation/SessionConversationPageRenders',
  component: SessionLayout,
  // A render-count test, not a state to document.
  tags: ['!autodocs'],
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

const renders = renderCounter('session-glow');

function TickingSession(
  props: React.ComponentProps<typeof SessionLayout>,
): React.JSX.Element {
  const [seconds, setSeconds] = useState(0);

  const input = inputOf(statusOf(callIn('s1')), 's1');

  const page = useSessionPageConversation(
    connection,
    sessionConversation({ ...input, now: input.now + seconds * 1000 }),
  );

  return (
    <Profiler id={renders.id} onRender={renders.onRender}>
      <SessionLayout
        {...props}
        feed={
          <Pressable
            accessibilityRole="button"
            onPress={() => setSeconds(seconds + 1)}
          >
            <Text>{`Feed after ${seconds} s`}</Text>
          </Pressable>
        }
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
  play: async ({ canvas, canvasElement, userEvent }) => {
    await canvas.findByText('Feed after 0 s');
    const composer = canvas.getByTestId('composer-column');

    await waitFor(async () => {
      const beam = canvasElement.querySelector('[data-voice-beam]');

      await expect(
        beam?.parentElement?.getBoundingClientRect().height,
      ).toBeCloseTo(composer.getBoundingClientRect().height + phoneInset());
    });
    await nextFrames();

    const counts = await renders.during(canvasElement, async () => {
      for (let tick = 1; tick <= ticks; tick += 1) {
        await userEvent.click(
          canvas.getByRole('button', { name: `Feed after ${tick - 1} s` }),
        );
        await canvas.findByText(`Feed after ${tick} s`);
      }
    });

    await expect(counts.SessionLayout?.updates).toHaveLength(ticks);
    await expect(counts.VoiceGlow).toBeUndefined();
  },
};
