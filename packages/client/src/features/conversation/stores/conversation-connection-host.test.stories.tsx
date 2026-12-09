import type { Meta, StoryObj } from '@storybook/react-native-web-vite';
import type * as React from 'react';
import { useContext, useState } from 'react';
import { Pressable, Text } from 'react-native';
import { expect, waitFor } from 'storybook/test';
import { ConversationFrameContext } from '#lib/product/conversation-frame-context';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { unreachedFailure } from '../hooks/use-ends-unreached';
import type { ConversationMoment } from '../utils/conversation-haptics';
import { callIn, statusOf } from '../utils/session-conversation.test.mocks';
import {
  ConversationConnectionHost,
  ConversationFrame,
} from './conversation-connection-host';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

// A short limit, so a story waits moments for a voice that never connects.
const connectLimitMs = 50;

type Unreached = { conversationId: string; failure: string };

// Each story's browser stand-in and connection, and the calls its host ended as failed with the failure each was given.
interface StoryApp {
  environment: FakeEnvironment;
  connection: ReturnType<typeof createWebRtcConversationConnection>;
  unreached: Unreached[];
  // The haptics the host played, in order.
  haptics: ConversationMoment[];
}

// Each story gets its own, so nothing leaks from one run into the next.
const app: StoryApp = {
  environment: new FakeEnvironment(),
  connection: createWebRtcConversationConnection(new FakeEnvironment()),
  unreached: [],
  haptics: [],
};

const freshApp = (): void => {
  app.environment = new FakeEnvironment();
  app.connection = createWebRtcConversationConnection(
    app.environment,
    connectLimitMs,
  );
  app.unreached = [];
  app.haptics = [];
};

const endLabel = 'End the call on the Server';

const joinLabel = 'The provider joins the call';

const glowLabel = 'Window glow active';

function FrameSignal(): React.JSX.Element | null {
  return useContext(ConversationFrameContext)?.active ? (
    <Text>{glowLabel}</Text>
  ) : null;
}

// The App at its root with Settings shown and no Session page: the Server's call ends while the person is elsewhere.
function AppOnSettings(): React.JSX.Element {
  const [status, setStatus] = useState(
    statusOf(callIn('s1', { status: 'connecting' })),
  );

  return (
    <ConversationFrame connection={app.connection}>
      <ConversationConnectionHost
        connection={app.connection}
        status={status}
        onUnreached={({ conversationId }, failure) =>
          app.unreached.push({ conversationId, failure })
        }
        haptic={(moment) => app.haptics.push(moment)}
      />
      <FrameSignal />
      <Text>Settings</Text>
      <Pressable
        accessibilityRole="button"
        onPress={() => setStatus(statusOf(null))}
      >
        <Text>{endLabel}</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        onPress={() => setStatus(statusOf(callIn('s1')))}
      >
        <Text>{joinLabel}</Text>
      </Pressable>
    </ConversationFrame>
  );
}

const meta = {
  title: 'Tests/Conversation/ConversationConnectionHost',
  component: AppOnSettings,
  beforeEach: freshApp,
} satisfies Meta<typeof AppOnSettings>;

export default meta;

type Story = StoryObj<typeof meta>;

export const OnlyTheCarryingAppGlows: Story = {
  play: async ({ canvas }) => {
    await canvas.findByText('Settings');
    await expect(canvas.queryByText(glowLabel)).toBeNull();

    await app.connection.createOffer();
    await app.connection.accept('answer', callIn('s1').conversationId);
    app.environment.peer.connect();

    await expect(await canvas.findByText(glowLabel)).toBeVisible();
  },
};

// A call that ends while no Session page is shown still releases the microphone.
export const ReleasesTheMicrophoneOffASessionPage: Story = {
  play: async ({ canvas, userEvent }) => {
    await app.connection.createOffer();
    await expect(app.environment.microphone.stopped).toBe(false);

    await userEvent.click(canvas.getByRole('button', { name: endLabel }));

    await waitFor(() => expect(app.environment.microphone.stopped).toBe(true));
    await expect(app.environment.peer.closed).toBe(true);
  },
};

// A voice that never reaches the provider ends the call as failed, saying why, instead of leaving the person waiting.
export const EndsACallWhoseVoiceNeverConnects: Story = {
  play: async () => {
    const call = callIn('s1');
    await app.connection.createOffer();
    await app.connection.accept('answer', call.conversationId);

    await waitFor(() =>
      expect(app.unreached).toEqual([
        { conversationId: call.conversationId, failure: unreachedFailure },
      ]),
    );
    await expect(app.environment.microphone.stopped).toBe(true);
    await expect(app.environment.peer.closed).toBe(true);
    await expect(app.haptics).toEqual(['failed']);
  },
};

// The App confirms the moment the person can talk, felt and heard, once a call, and not while it still connects.
export const FeelsAndHearsTheCallConnectOnce: Story = {
  play: async ({ canvas, userEvent }) => {
    await app.connection.createOffer();
    await app.connection.accept('answer', callIn('s1').conversationId);
    app.environment.peer.connect();
    await canvas.findByText(glowLabel);
    await expect(app.haptics).toEqual([]);
    await expect(app.environment.cues).toEqual([]);

    await userEvent.click(canvas.getByRole('button', { name: joinLabel }));
    await waitFor(() => expect(app.haptics).toEqual(['connected']));
    await expect(app.environment.cues.map(({ cue }) => cue)).toEqual(['start']);

    await userEvent.click(canvas.getByRole('button', { name: joinLabel }));
    await expect(app.haptics).toEqual(['connected']);
    await expect(app.environment.cues.map(({ cue }) => cue)).toEqual(['start']);
  },
};

// A call this App does not carry is another device's to feel.
export const LeavesAnotherDevicesCallAlone: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: joinLabel }));
    await canvas.findByText('Settings');

    await expect(app.haptics).toEqual([]);
  },
};
