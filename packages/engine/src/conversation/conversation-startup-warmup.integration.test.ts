import type { TerminalOutputResponse } from '@agentclientprotocol/sdk/unstable';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { startAcpEngine } from '#mocks/acp-engine';
import { offer } from '#mocks/conversation-engine';
import {
  startFakeEndpoint,
  type FakeGptLiveEndpoint,
} from '#mocks/gpt-live-endpoint';
import { finishSubscription } from '#mocks/list-observation';
import { openAccessSession, sessionIdentityStep } from '#mocks/session-access';
import type { CodexReading } from './providers/gpt-live/codex-auth';
import {
  createGptLiveProvider,
  defaultLostLinkLimitMs,
  type GptLiveProvider,
} from './providers/gpt-live/gpt-live-provider';

const chatGptToken = 'chatgpt-token';

function makeProvider(
  endpoint: FakeGptLiveEndpoint,
  read: () => Promise<CodexReading>,
): GptLiveProvider {
  return createGptLiveProvider({
    auth: { read },
    callsUrl: `${endpoint.httpBase}/backend-api/codex/realtime/calls`,
    accountUrl: `${endpoint.httpBase}/backend-api`,
    linkUrl: `${endpoint.linkBase}/v1/live`,
  });
}

describe('Conversation startup warm-up', () => {
  const endpoints: FakeGptLiveEndpoint[] = [];

  afterEach(async () => {
    while (endpoints.length > 0) await endpoints.pop()?.close();
  });

  it('reads Codex auth only once when starting a GPT-Live Conversation (no double warm-up)', async () => {
    const endpoint = await startFakeEndpoint({ accepts: [chatGptToken] });
    endpoints.push(endpoint);

    const read = vi.fn<() => Promise<CodexReading>>(async () => ({
      signedIn: true,
      token: chatGptToken,
    }));

    const provider = makeProvider(endpoint, read);
    const outputs: TerminalOutputResponse[] = [];

    const host = await startAcpEngine({
      steps: [sessionIdentityStep(outputs)],
      conversationProvider: provider,
    });

    const { sessionId } = await openAccessSession({ host, outputs }, 'Hello');

    read.mockClear();

    const started = await host.caller.conversation.start({
      sessionId,
      offer,
    });

    expect(started.conversationId).toBeTruthy();
    expect(read).toHaveBeenCalledTimes(1);

    // Calling conversation.status() while a Conversation is active skips re-probing Codex auth.
    read.mockClear();
    const status = await host.caller.conversation.status();
    expect(status.conversation?.conversationId).toBe(started.conversationId);
    expect(status.availability).toEqual({ usable: true });
    expect(read).not.toHaveBeenCalled();

    await host.caller.conversation.end({ sessionId });
  });

  it('includes the chosen provider in conversation.updates without calling getSettings or probing auth', async () => {
    const endpoint = await startFakeEndpoint({ accepts: [chatGptToken] });
    endpoints.push(endpoint);

    const read = vi.fn<() => Promise<CodexReading>>(async () => ({
      signedIn: true,
      token: chatGptToken,
    }));

    const provider = makeProvider(endpoint, read);

    const host = await startAcpEngine({
      steps: [],
      conversationProvider: provider,
    });

    read.mockClear();

    const stream = await host.caller.conversation.updates();
    const watching = stream[Symbol.asyncIterator]();
    const first = await watching.next();

    expect(first.value).toMatchObject({ provider: 'gpt-live' });
    expect(read).not.toHaveBeenCalled();

    await finishSubscription(watching);
  });

  it('allows a 15 second control-link reconnect grace by default for brief Wi-Fi or cellular hiccups', () => {
    expect(defaultLostLinkLimitMs).toBe(15_000);
  });
});
