import { describe, expect, it, vi } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { createWebRtcConversationConnection } from '../stores/webrtc-conversation-connection';
import type {
  ConversationConnection,
  ConversationMutes,
} from '../types/conversation-connection';
import { followConversation } from './follow-conversation';
import { callIn, statusOf } from './session-conversation.test.mocks';

interface App {
  environment: FakeEnvironment;
  connection: ConversationConnection;
  // Where the statuses the App hears from the Server go.
  hear: ReturnType<typeof followConversation>;
}

function app(): App {
  const environment = new FakeEnvironment();
  const connection = createWebRtcConversationConnection(environment);

  return { environment, connection, hear: followConversation(connection) };
}

describe("the App's voice connection follows the Server's call", () => {
  it('releases the microphone when the call ends, whatever screen is shown', async () => {
    const { environment, connection, hear } = app();
    hear(statusOf(null));
    await connection.createOffer();
    hear(statusOf(callIn('s1')));

    hear(statusOf(null));

    expect(environment.microphone.stopped).toBe(true);
    expect(environment.peer.closed).toBe(true);
  });

  it.each(['app-disconnected', 'server-restart', 'person'] as const)(
    'only reopens this App’s lost Conversation after %s',
    async (reason) => {
      const { connection } = app();

      const reopen =
        vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

      const hear = followConversation(connection);
      const call = callIn('s1');
      await connection.createOffer();
      await connection.accept('answer', call.conversationId);
      hear(statusOf(call));

      const ended =
        reason === 'server-restart'
          ? null
          : {
              conversationId: call.conversationId,
              sessionId: call.sessionId,
              reason,
            };

      hear(statusOf(null, { ended }), reopen);
      hear(statusOf(null, { ended }), reopen);

      expect(reopen.mock.calls).toEqual(
        reason === 'person'
          ? []
          : [['s1', { microphone: false, speaker: false }]],
      );
    },
  );

  it('waits for the replacement Engine and keeps the previous mutes', async () => {
    const { environment, connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call));

    connection.setMicrophoneMuted(true);

    const ended = {
      conversationId: call.conversationId,
      sessionId: call.sessionId,
      reason: 'engine-stopped' as const,
    };

    hear(statusOf(null, { ended }), reopen);
    expect(environment.microphone.stopped).toBe(true);

    hear(statusOf(null), reopen, false);

    expect(reopen).not.toHaveBeenCalled();

    hear(statusOf(null), reopen);

    expect(reopen).toHaveBeenCalledExactlyOnceWith('s1', {
      microphone: true,
      speaker: false,
    });
  });

  it('keeps the same peer when the Server keeps the Conversation across a brief outage', async () => {
    const { environment, connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call));

    hear(statusOf(call), reopen, false);
    hear(statusOf(call), reopen);

    expect(reopen).not.toHaveBeenCalled();
    expect(environment.peer.closed).toBe(false);
  });

  it('cannot reopen a Conversation carried by another App', () => {
    const { hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    hear(statusOf(callIn('s1')), reopen);
    hear(statusOf(null), reopen, false);
    hear(statusOf(null), reopen);

    expect(reopen).not.toHaveBeenCalled();
  });

  it('keeps the microphone while the call runs', async () => {
    const { environment, connection, hear } = app();
    await connection.createOffer();

    hear(statusOf(callIn('s1')));
    hear(statusOf(callIn('s1', { state: 'talking' })));

    expect(environment.microphone.stopped).toBe(false);
  });

  it('keeps a call being started open while the Server still has none', async () => {
    const { environment, connection, hear } = app();
    hear(statusOf(null));
    await connection.createOffer();

    hear(statusOf(null, { partials: [] }));

    expect(environment.microphone.stopped).toBe(false);
  });

  it('starts the next call unmuted', async () => {
    const { connection, hear } = app();
    await connection.createOffer();
    hear(statusOf(callIn('s1')));
    connection.setMicrophoneMuted(true);

    hear(statusOf(null));

    expect(connection.mutes()).toEqual({ microphone: false, speaker: false });
  });

  it('plays a running call at the volume the Server holds, as soon as it changes', async () => {
    const { environment, connection, hear } = app();
    await connection.createOffer();
    environment.peer.voiceArrives();
    hear(statusOf(callIn('s1')));

    hear(statusOf(callIn('s1'), { volume: 30, microphoneGain: 120 }));

    expect(environment.playback.volume).toBeCloseTo(0.3);
    await expect.poll(() => environment.microphone.gain).toBeCloseTo(1.2);
  });
});
