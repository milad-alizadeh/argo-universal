import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeEnvironment } from '../../../../mocks/conversation/fake-conversation-environment';
import { createWebRtcConversationConnection } from './webrtc-conversation-connection';

const answer = 'v=0 answer';

const firstCall = 'conversation-1';

const secondCall = 'conversation-2';

interface Call {
  environment: FakeEnvironment;
  connection: ReturnType<typeof createWebRtcConversationConnection>;
}

function fresh(): Call {
  const environment = new FakeEnvironment();

  return {
    environment,
    connection: createWebRtcConversationConnection(environment),
  };
}

async function connected(): Promise<Call> {
  const call = fresh();
  await call.connection.createOffer();
  await call.connection.accept(answer, firstCall);

  return call;
}

const cuesOf = (environment: FakeEnvironment): string[] =>
  environment.cues.map(({ cue }) => cue);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("a pressed call's start cue", () => {
  it('plays start at the press, before the microphone opens, and not again as the call connects', async () => {
    const { environment, connection } = fresh();

    connection.cueStarting();
    expect(cuesOf(environment)).toEqual(['start']);

    await connection.createOffer();
    await connection.accept(answer, firstCall);
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start']);
  });

  it('sends silence from a microphone opened while the press cue still rings, until it has rung out', async () => {
    const { environment, connection } = fresh();

    connection.cueStarting();
    vi.advanceTimersByTime(400);
    await connection.createOffer();

    expect(environment.microphone.muted).toBe(true);
    vi.advanceTimersByTime(450);
    expect(environment.microphone.muted).toBe(true);
    await vi.advanceTimersByTimeAsync(200);
    expect(environment.microphone.muted).toBe(false);
  });

  it('plays ended when a call started by a press closes after connecting', async () => {
    const { environment, connection } = fresh();
    connection.cueStarting();
    await connection.createOffer();
    await connection.accept(answer, firstCall);
    connection.cueConnected();

    connection.close();

    expect(cuesOf(environment)).toEqual(['start', 'ended']);
  });

  it('plays start on connect again for a later call nobody pressed for', async () => {
    const { environment, connection } = fresh();
    connection.cueStarting();
    await connection.createOffer();
    await connection.accept(answer, firstCall);
    connection.cueConnected();
    connection.close();
    await vi.advanceTimersByTimeAsync(1_100);

    await connection.createOffer();
    await connection.accept(answer, secondCall);
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });

  it('plays start once for a second tap on the same press', () => {
    const { environment, connection } = fresh();

    connection.cueStarting();
    connection.cueStarting();

    expect(cuesOf(environment)).toEqual(['start']);
  });

  it('plays ended when a pressed call closes before it connects, and forgets the press', async () => {
    const { environment, connection } = fresh();
    connection.cueStarting();

    connection.close();
    await connection.createOffer();
    await connection.accept(answer, firstCall);
    connection.cueConnected();

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });

  it("waits for the last call's ended cue before playing the next press's start cue", async () => {
    const { environment, connection } = await connected();
    connection.cueConnected();
    connection.close();

    connection.cueStarting();
    expect(cuesOf(environment)).toEqual(['start', 'ended']);
    vi.advanceTimersByTime(1_100);

    expect(cuesOf(environment)).toEqual(['start', 'ended', 'start']);
  });
});
