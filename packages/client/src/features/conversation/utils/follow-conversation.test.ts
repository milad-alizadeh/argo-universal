import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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
  hear: ReturnType<typeof followConversation>['hear'];
}

function app(): App {
  const environment = new FakeEnvironment();
  const connection = createWebRtcConversationConnection(environment);

  return { environment, connection, hear: followConversation(connection).hear };
}

const serverRestart = 'server-restart';

const providerClosed = 'provider-closed' as const;

const engineStopped = 'engine-stopped' as const;

const endedCueMs = 1_100;

async function connectedCall(): Promise<
  App & { follower: ReturnType<typeof followConversation> }
> {
  const running = app();
  const follower = followConversation(running.connection);
  const call = callIn('s1');
  await running.connection.createOffer();
  await running.connection.accept('answer', call.conversationId);
  running.connection.cueConnected();
  follower.hear(statusOf(call));

  return { ...running, follower };
}

describe('a connected call ending', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it.each([
    ['the person hangs up', 'person'],
    ['the voice hangs up', 'agent'],
    ['the connection drops', 'app-disconnected'],
  ] as const)(
    'keeps the call audio for the ended cue when %s',
    async (_name, reason) => {
      const { environment, follower } = await connectedCall();

      const ended = {
        conversationId: 'call-1',
        sessionId: 's1',
        reason,
      };

      if (reason === 'person') follower.hangUp();
      else follower.hear(statusOf(null, { ended }));

      expect(environment.microphone.stopped).toBe(false);
      expect(environment.peer.closed).toBe(false);
      await vi.advanceTimersByTimeAsync(endedCueMs);
      expect(environment.microphone.stopped).toBe(true);
      expect(environment.peer.closed).toBe(true);
    },
  );
});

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
});

describe('recovering this App’s Conversation', () => {
  it.each([
    'app-disconnected',
    providerClosed,
    serverRestart,
    'person',
  ] as const)(
    'only reopens this App’s lost Conversation after %s',
    async (reason) => {
      const { connection } = app();

      const reopen =
        vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

      const { hear } = followConversation(connection);
      const call = callIn('s1');
      await connection.createOffer();
      await connection.accept('answer', call.conversationId);
      hear(statusOf(call));

      const ended =
        reason === serverRestart
          ? null
          : {
              conversationId: call.conversationId,
              sessionId: call.sessionId,
              reason,
            };

      if (reason === serverRestart || reason === providerClosed)
        hear(statusOf(call), reopen, { online: false });

      hear(statusOf(null, { ended }), reopen);
      hear(statusOf(null, { ended }), reopen);

      expect(reopen.mock.calls).toEqual(
        reason === 'person'
          ? []
          : [['s1', { microphone: false, speaker: false }, undefined]],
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
      reason: engineStopped,
    };

    hear(statusOf(null, { ended }), reopen);
    expect(environment.microphone.stopped).toBe(true);

    hear(statusOf(null), reopen, { online: false });

    expect(reopen).not.toHaveBeenCalled();

    hear(statusOf(null), reopen);

    expect(reopen.mock.calls.map((args) => args.slice(0, 2))).toEqual([
      ['s1', { microphone: true, speaker: false }],
    ]);
  });

  it('keeps the same peer when the Server keeps the Conversation across a brief outage', async () => {
    const { environment, connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call));

    hear(statusOf(call), reopen, { online: false });
    hear(statusOf(call), reopen);

    expect(reopen).not.toHaveBeenCalled();
    expect(environment.peer.closed).toBe(false);
  });

  it('does not recover a Conversation the person ends during a Connection outage', async () => {
    const { environment, connection } = app();
    const follower = followConversation(connection);
    const reopen = vi.fn<() => void>();
    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    follower.hear(statusOf(call), reopen);
    follower.hear(statusOf(null), reopen, { online: false });

    follower.hangUp();
    follower.hear(statusOf(null), reopen);

    expect(environment.microphone.stopped).toBe(true);
    expect(reopen).not.toHaveBeenCalled();
  });

  it('cannot reopen a Conversation carried by another App', () => {
    const { hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    hear(statusOf(callIn('s1')), reopen);
    hear(statusOf(null), reopen, { online: false });
    hear(statusOf(null), reopen);

    expect(reopen).not.toHaveBeenCalled();
  });

  it('retries if the Connection drops again while reopening', async () => {
    const { connection, hear } = app();
    const attempt = Promise.withResolvers<boolean>();

    const reopen = vi
      .fn<() => Promise<boolean>>()
      .mockReturnValueOnce(attempt.promise)
      .mockResolvedValue(true);

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);

    hear(statusOf(call), reopen, { online: false });
    hear(statusOf(null), reopen);
    hear(statusOf(null), reopen, { online: false });
    hear(statusOf(null), reopen);
    expect(reopen).toHaveBeenCalledTimes(1);

    attempt.resolve(true);
    await attempt.promise;

    expect(reopen).toHaveBeenCalledTimes(2);
  });

  it('replaces the App’s failed media peer even while the Server still reports its Conversation', async () => {
    const { connection, hear, environment } = app();

    const reopen =
      vi.fn<
        (
          sessionId: string,
          mutes: ConversationMutes,
          replaceId?: string,
        ) => void
      >();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call), reopen);

    environment.peer.connect();
    environment.peer.fail();
    const failed = connection.failedConversationId();
    expect(failed).toBe(call.conversationId);
    hear(statusOf(call), reopen, { failed: call.conversationId });

    expect(reopen).toHaveBeenCalledExactlyOnceWith(
      's1',
      {
        microphone: false,
        speaker: false,
      },
      call.conversationId,
    );
  });
});

describe('recovering after provider-closed endings', () => {
  it('preserves sawOutage across status updates for the same Conversation so a late provider-closed still reopens', async () => {
    const { connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call), reopen);

    // Brief transport outage, then reconnect with a new status object for the SAME conversationId.
    hear(statusOf(call), reopen, { online: false });
    hear(statusOf(callIn('s1', { state: 'listening' })), reopen, {
      online: true,
    });

    const ended = {
      conversationId: call.conversationId,
      sessionId: call.sessionId,
      reason: providerClosed,
    };

    hear(statusOf(null, { ended }), reopen, { online: true });

    expect(reopen.mock.calls.map((args) => args.slice(0, 2))).toEqual([
      ['s1', { microphone: false, speaker: false }],
    ]);
  });

  it('reopens once when the provider closes a running Conversation mid-call without a Server WebSocket outage', async () => {
    const { connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const call = callIn('s1');
    await connection.createOffer();
    await connection.accept('answer', call.conversationId);
    hear(statusOf(call), reopen);

    const ended = {
      conversationId: call.conversationId,
      sessionId: call.sessionId,
      reason: providerClosed,
    };

    hear(statusOf(null, { ended }), reopen);
    hear(statusOf(null, { ended }), reopen);

    expect(reopen.mock.calls.map((args) => args.slice(0, 2))).toEqual([
      ['s1', { microphone: false, speaker: false }],
    ]);
  });

  it('caps consecutive provider-closed auto-reopens when the replacement call also fails before connecting', async () => {
    const { connection, hear } = app();

    const reopen =
      vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

    const first = callIn('s1', { conversationId: 'call-1' });
    await connection.createOffer();
    await connection.accept('answer', first.conversationId);
    hear(statusOf(first), reopen);

    hear(
      statusOf(null, {
        ended: {
          conversationId: first.conversationId,
          sessionId: first.sessionId,
          reason: providerClosed,
        },
      }),
      reopen,
    );
    expect(reopen).toHaveBeenCalledTimes(1);

    const replacement = callIn('s1', {
      conversationId: 'call-2',
      status: 'connecting',
    });

    await connection.createOffer();
    await connection.accept('answer', replacement.conversationId);
    hear(statusOf(replacement), reopen);

    hear(
      statusOf(null, {
        ended: {
          conversationId: replacement.conversationId,
          sessionId: replacement.sessionId,
          reason: providerClosed,
        },
      }),
      reopen,
    );

    expect(reopen).toHaveBeenCalledTimes(1);
  });

  it.each(['idle', 'limit-reached'] as const)(
    'does not reopen a Conversation that ended for %s',
    async (reason) => {
      const { connection, hear } = app();

      const reopen =
        vi.fn<(sessionId: string, mutes: ConversationMutes) => void>();

      const call = callIn('s1');
      await connection.createOffer();
      await connection.accept('answer', call.conversationId);
      hear(statusOf(call), reopen);

      hear(
        statusOf(null, {
          ended: {
            conversationId: call.conversationId,
            sessionId: call.sessionId,
            reason,
          },
        }),
        reopen,
      );

      expect(reopen).not.toHaveBeenCalled();
    },
  );
});

describe('following the Server’s standing', () => {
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

describe('recovering when a replacement Engine is still booting', () => {
  it('retries with backoff when reopening after engine-stopped fails transiently', async () => {
    vi.useFakeTimers();

    try {
      const { connection, hear } = app();

      const reopen = vi
        .fn<() => Promise<'started' | 'aborted' | 'failed'>>()
        .mockResolvedValueOnce('failed')
        .mockResolvedValueOnce('started');

      const call = callIn('s1');
      await connection.createOffer();
      await connection.accept('answer', call.conversationId);
      hear(statusOf(call));

      const ended = {
        conversationId: call.conversationId,
        sessionId: call.sessionId,
        reason: engineStopped,
      };

      hear(statusOf(null, { ended }), reopen);
      hear(statusOf(null), reopen, { online: false });
      hear(statusOf(null), reopen);
      await vi.advanceTimersByTimeAsync(0);
      expect(reopen).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(500);
      expect(reopen).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops recovering after exhausting transient reopen retries', async () => {
    vi.useFakeTimers();

    try {
      const { follower } = await connectedCall();
      const call = callIn('s1');

      const reopen = vi
        .fn<() => Promise<'started' | 'aborted' | 'failed'>>()
        .mockResolvedValue('failed');

      const ended = {
        conversationId: call.conversationId,
        sessionId: call.sessionId,
        reason: engineStopped,
      };

      follower.hear(statusOf(null, { ended }), reopen);
      follower.hear(statusOf(null), reopen, { online: false });
      follower.hear(statusOf(null), reopen);
      await vi.runAllTimersAsync();

      expect(reopen).toHaveBeenCalledTimes(6);
      expect(follower.recovering()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});
