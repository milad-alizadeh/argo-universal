import type { ConversationStartOutput } from '@repo/contracts';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeConversationConnection } from '../../../../mocks/conversation/fake-conversation-connection';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { AppConversation } from './app-conversation';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

type ServerStart = Parameters<AppConversation['start']>[1];

let app: AppConversation;

beforeEach(() => {
  app = new AppConversation();
});

const answerSdp = 'v=0 answer';

const noEnd = async (): Promise<void> => {};

const noFeed = (): void => {};

const answered = (): Promise<{ answer: string; conversationId: string }> =>
  Promise.resolve({ answer: answerSdp, conversationId: 'call-1' });

const refused = (): Promise<never> =>
  Promise.reject(new Error('Conversations are off'));

describe('starting a call from a Session page', () => {
  /*
   * A closed Session's Feed sends its rows and closes, and the page keeps no live changes after that. Starting a call
   * opens the Session on the Server, which then starts Turns the page never asked for, so the page resumes its Feed.
   */
  it("resumes the page's Feed once the Server started the call", async () => {
    const connection = new FakeConversationConnection();
    const resumed: string[] = [];

    await app.start(connection, {
      send: answered,
      end: noEnd,
      resumeFeed: () => resumed.push('feed'),
    });

    expect(connection.accepted).toEqual([answerSdp]);
    expect(resumed).toEqual(['feed']);
  });

  it('resumes it after a refused start too, so the Notice saying why arrives', async () => {
    const connection = new FakeConversationConnection();
    const resumed: string[] = [];

    await app.start(connection, {
      send: refused,
      end: noEnd,
      resumeFeed: () => resumed.push('feed'),
    });

    expect(connection.closed).toBe(true);
    expect(resumed).toEqual(['feed']);
  });

  it('leaves the Feed alone when the microphone was refused and nothing was sent', async () => {
    const connection = new FakeConversationConnection(
      Promise.reject(new Error('Microphone access is needed to talk.')),
    );

    const resumed: string[] = [];

    await app.start(connection, {
      send: answered,
      end: noEnd,
      resumeFeed: () => resumed.push('feed'),
    });

    expect(connection.closed).toBe(true);
    expect(resumed).toEqual([]);
  });
});

// Starts a call and counts how often it reported a failed start.
const startWith = async (
  connection: FakeConversationConnection,
  send: ServerStart['send'],
  signal?: AbortSignal,
): Promise<number> => {
  let failures = 0;

  await app.start(connection, {
    send,
    end: noEnd,
    resumeFeed: noFeed,
    onFailed: () => (failures += 1),
    ...(signal && { signal }),
  });

  return failures;
};

describe('telling the person a start failed', () => {
  it('says nothing when the Server answers', async () => {
    await expect(
      startWith(new FakeConversationConnection(), answered),
    ).resolves.toBe(0);
  });

  it('says so once when the Server refuses the start', async () => {
    await expect(
      startWith(new FakeConversationConnection(), refused),
    ).resolves.toBe(1);
  });

  it('says so once when the microphone is refused', async () => {
    const connection = new FakeConversationConnection(
      Promise.reject(new Error('Microphone access is needed to talk.')),
    );

    await expect(startWith(connection, answered)).resolves.toBe(1);
  });

  it('says nothing when the person ended the call before it started', async () => {
    const ended = new AbortController();

    const send = (): Promise<never> => {
      ended.abort();

      return refused();
    };

    await expect(
      startWith(new FakeConversationConnection(), send, ended.signal),
    ).resolves.toBe(0);
  });
});

it('ends the Conversation on the previous Server before starting on another Server', async () => {
  const live = new Set<string>();

  const server = (conversationId: string): ServerStart => ({
    send: async (): Promise<ConversationStartOutput> => {
      live.add(conversationId);

      return { answer: answerSdp, conversationId };
    },
    end: async (id: string): Promise<void> => {
      live.delete(id);
    },
    resumeFeed: noFeed,
  });

  const first = new FakeEnvironment();
  const firstId = 'on-first-server';
  const secondId = 'on-second-server';
  const second = new FakeEnvironment();
  const firstConnection = createWebRtcConversationConnection(first);
  const secondConnection = createWebRtcConversationConnection(second);

  try {
    await app.start(firstConnection, server(firstId));
    first.peer.connect();

    expect(live).toEqual(new Set([firstId]));

    await app.start(secondConnection, server(secondId));
    second.peer.connect();

    expect(live).toEqual(new Set([secondId]));
    expect(first.peer.closed).toBe(true);
    expect(first.microphone.stopped).toBe(true);
    expect(secondConnection.conversationId()).toBe(secondId);
  } finally {
    firstConnection.close();
    secondConnection.close();
  }
});

it('ends a superseded start on its own Server when its answer arrives late', async () => {
  const sent = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<Awaited<ReturnType<typeof answered>>>();
  const controller = new AbortController();
  const first = new FakeConversationConnection();
  const events: string[] = [];

  const previous = app.start(first, {
    send: () => {
      sent.resolve();

      return answer.promise;
    },
    end: async (id) => {
      events.push(`end ${id}`);
    },
    resumeFeed: noFeed,
    signal: controller.signal,
  });

  await sent.promise;

  controller.abort();

  const next = app.start(new FakeConversationConnection(), {
    send: async (): Promise<ConversationStartOutput> => {
      events.push('send to next Server');

      return { answer: answerSdp, conversationId: 'next' };
    },
    end: noEnd,
    resumeFeed: noFeed,
  });

  answer.resolve({ answer: answerSdp, conversationId: 'previous' });

  await Promise.all([previous, next]);

  expect(first.accepted).toEqual([]);
  expect(events).toEqual(['end previous', 'send to next Server']);
});

it('waits for the previous Server to acknowledge the end before creating another Conversation', async () => {
  const endRequested = Promise.withResolvers<void>();
  const ended = Promise.withResolvers<void>();
  const first = new FakeConversationConnection();

  await app.start(first, {
    send: answered,
    end: () => {
      endRequested.resolve();

      return ended.promise;
    },
    resumeFeed: noFeed,
  });

  const second = new FakeConversationConnection();
  const send = vi.fn<typeof answered>(answered);
  const followServer = vi.fn<() => void>();

  const next = app.start(second, {
    send,
    followServer,
    end: noEnd,
    resumeFeed: noFeed,
  });

  await endRequested.promise;

  expect(first.closed).toBe(true);
  expect(followServer).not.toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();

  ended.resolve();
  await next;

  expect(followServer).toHaveBeenCalledOnce();
  expect(second.accepted).toEqual([answerSdp]);
});

it('does not send a second offer if ending the previous Conversation fails', async () => {
  const end = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error('Server unreachable'))
    .mockImplementationOnce(noEnd);

  await app.start(new FakeConversationConnection(), {
    send: answered,
    end,
    resumeFeed: noFeed,
  });

  const send = vi.fn<typeof answered>(answered);

  const next = {
    send,
    end: noEnd,
    resumeFeed: noFeed,
  };

  await app.start(new FakeConversationConnection(), next);

  expect(send).not.toHaveBeenCalled();

  await app.start(new FakeConversationConnection(), next);

  expect(end).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenCalledTimes(1);
});
