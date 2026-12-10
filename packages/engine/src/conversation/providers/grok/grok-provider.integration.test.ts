import { createServer, type IncomingMessage, type Server } from 'node:http';
import type { Duplex } from 'node:stream';
import type { VoiceOption } from '@repo/contracts';
import { afterEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import { z } from 'zod';
import { MemoryVoices } from '#mocks/memory-voices';
import type { ConversationProviderEvent } from '../../provider';
import { ScriptedGrokPeer } from './grok-peer';
import { createGrokProvider, type GrokProvider } from './grok-provider';
import {
  grokConnectReason,
  grokLimitMs,
  grokLimitWhy,
  grokLostWhy,
  grokSignInReason,
  grokUnavailableReason,
  grokVoicesReason,
} from './grok-reasons';
import { fallbackGrokVoices } from './grok-voices';

const token = 'test-api-key';

type KeptVoices = {
  voices: MemoryVoices;
  readVoices: () => Promise<readonly VoiceOption[]>;
};

const keptVoices = (): KeptVoices => ({
  voices: new MemoryVoices(),
  readVoices: (): Promise<readonly VoiceOption[]> =>
    Promise.resolve(fallbackGrokVoices()),
});

const bytesOf = (data: Buffer | ArrayBuffer | Buffer[]): Buffer => {
  if (Buffer.isBuffer(data)) return data;

  if (Array.isArray(data)) return Buffer.concat(data);

  return Buffer.from(data);
};

const sessionMessage = z.object({
  session: z
    .object({ tools: z.array(z.object({ type: z.string() })).optional() })
    .optional(),
});

const sentMessage = z.object({
  type: z.string(),
  item: z
    .object({
      type: z.string().optional(),
      role: z.string().optional(),
      call_id: z.string().optional(),
    })
    .optional(),
});

class FakeGrokRealtime {
  public readonly opened: {
    url: string | undefined;
    authorization: string | undefined;
  }[] = [];
  public readonly incoming: { binary: boolean; text: string }[] = [];
  public status: number | undefined;
  private readonly http: Server;
  private readonly sockets = new WebSocketServer({ noServer: true });
  private readonly clients: WebSocket[] = [];
  private port = 0;

  public constructor() {
    this.http = createServer();
    this.http.on('upgrade', (request, socket, head) =>
      this.upgrade(request, socket, head),
    );
  }

  public async listen(): Promise<void> {
    await new Promise<void>((resolve) =>
      this.http.listen(0, '127.0.0.1', resolve),
    );
    const address = this.http.address();
    this.port = typeof address === 'object' && address ? address.port : 0;
  }

  public get url(): string {
    return `ws://127.0.0.1:${this.port}/v1/realtime?model=grok-voice-latest`;
  }

  public send<Event extends { type: string }>(event: Event): void {
    const text = JSON.stringify(event);

    for (const client of this.clients) client.send(text);
  }

  public sendBinary(packet: Buffer): void {
    for (const client of this.clients) client.send(packet);
  }

  public closeClients(): void {
    for (const client of this.clients) client.close();
  }

  public async close(): Promise<void> {
    for (const client of this.clients) client.terminate();
    this.sockets.close();
    await new Promise<void>((resolve) => this.http.close(() => resolve()));
  }

  private upgrade(
    request: IncomingMessage,
    socket: Duplex,
    head: Buffer,
  ): void {
    this.opened.push({
      url: request.url,
      authorization:
        typeof request.headers.authorization === 'string'
          ? request.headers.authorization
          : undefined,
    });

    if (this.status) {
      socket.write(
        `HTTP/1.1 ${this.status} No\r\nConnection: close\r\nContent-Length: 0\r\n\r\n`,
      );
      socket.destroy();

      return;
    }

    this.sockets.handleUpgrade(request, socket, head, (client) => {
      this.clients.push(client);
      client.on('message', (data, isBinary) => {
        const buffer = bytesOf(data);

        this.incoming.push({ binary: isBinary, text: buffer.toString('utf8') });
      });
    });
  }
}

const waitFor = async (ready: () => boolean): Promise<void> => {
  const started = Date.now();

  while (!ready()) {
    if (Date.now() - started > 2000) throw new Error('timed out');

    await new Promise((resolve) => setTimeout(resolve, 10));
  }
};

const textMessage = (message: { binary: boolean }): boolean => !message.binary;

const binaryMessage = (message: { binary: boolean }): boolean => message.binary;

const hasText = (realtime: FakeGrokRealtime | undefined): boolean =>
  realtime?.incoming.some(textMessage) === true;

const hasBinary = (realtime: FakeGrokRealtime | undefined): boolean =>
  realtime?.incoming.some(binaryMessage) === true;

const playedThree = (packet: Buffer): boolean => packet.toString() === 'three';

const isClosed = (event: ConversationProviderEvent): boolean =>
  event.type === 'closed';

const isWork = (event: ConversationProviderEvent): boolean =>
  event.type === 'work.requested';

const workCount = (events: ConversationProviderEvent[]): number =>
  events.filter(isWork).length;

let server: FakeGrokRealtime | undefined;

afterEach(async () => {
  await server?.close();
  server = undefined;
});

const providerFor = (
  peer: ScriptedGrokPeer,
  environment: NodeJS.ProcessEnv = { XAI_API_KEY: token },
  reads?: { count: number },
): GrokProvider =>
  createGrokProvider({
    environment,
    url: server?.url,
    peer,
    ...keptVoices(),
    readSignIn: () => {
      if (reads) reads.count += 1;

      return { present: false, reason: grokSignInReason };
    },
  });

describe('the socket and person audio', () => {
  it('sends the key on the socket, not in the url, and asks the sign-in for nothing', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    const reads = { count: 0 };
    const peer = new ScriptedGrokPeer();
    const provider = providerFor(peer, { XAI_API_KEY: token }, reads);

    await provider.availability();
    expect(server.opened).toHaveLength(0);
    expect(reads.count).toBe(0);

    const call = await provider.start({
      offer: 'v=0\r\noffer',
      briefing: 'briefing',
    });

    await waitFor(() => hasText(server));

    expect(server.opened[0]?.authorization).toBe(`Bearer ${token}`);
    expect(server.opened[0]?.url).not.toContain(token);
    expect(call.answer).toBe('v=0\r\ngrok-answer');
    expect(JSON.stringify(call)).not.toContain(token);
    expect(reads.count).toBe(0);

    const update = sessionMessage.parse(
      JSON.parse(
        server.incoming.find((message) => !message.binary)?.text ?? '{}',
      ),
    );

    expect(update.session?.tools?.map((tool) => tool.type)).toEqual([
      'function',
    ]);
    expect(JSON.stringify(update)).not.toContain('web_search');
  });

  it('holds person audio until session.updated, then drops unplayed audio until response.done', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    const peer = new ScriptedGrokPeer();

    const call = await providerFor(peer).start({
      offer: 'offer',
      briefing: 'briefing',
    });

    const events: ConversationProviderEvent[] = [];
    call.listen((event) => events.push(event));

    peer.hear(Buffer.from('mic'));
    await new Promise((resolve) => setTimeout(resolve, 30));
    expect(server.incoming.filter((message) => message.binary)).toHaveLength(0);

    server.send({ type: 'session.updated' });
    await waitFor(() => hasBinary(server));
    expect(server.incoming.find((message) => message.binary)?.text).toBe('mic');
    expect(events).toContainEqual({ type: 'status', status: 'connected' });

    server.send({ type: 'response.created' });
    server.sendBinary(Buffer.from('one'));
    await waitFor(() => peer.played.length === 1);
    server.send({ type: 'input_audio_buffer.speech_started' });
    server.sendBinary(Buffer.from('two'));
    await new Promise((resolve) => setTimeout(resolve, 30));

    expect(peer.drops).toBe(1);
    expect(peer.played).toHaveLength(0);
    server.send({ type: 'response.done', response: { status: 'cancelled' } });
    server.sendBinary(Buffer.from('three'));
    await waitFor(() => peer.played.some(playedThree));
    expect(
      events.some((event) => event.type === 'speaking' && event.interrupted),
    ).toBe(true);
  });
});

describe('work handed to the Agent', () => {
  it('answers ask_agent once the calls are done, and speaks only a spoken reply', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    const peer = new ScriptedGrokPeer();

    const call = await providerFor(peer).start({
      offer: 'offer',
      briefing: 'briefing',
    });

    const events: ConversationProviderEvent[] = [];
    call.listen((event) => events.push(event));
    await waitFor(() => (server?.incoming.length ?? 0) > 0);
    server.incoming.length = 0;

    server.send({
      type: 'response.function_call_arguments.done',
      name: 'ask_agent',
      call_id: 'one',
      arguments: JSON.stringify({ request: 'continue' }),
    });
    server.send({
      type: 'response.function_call_arguments.done',
      name: 'ask_agent',
      call_id: 'two',
      arguments: JSON.stringify({ request: 'stop' }),
    });
    await waitFor(() => workCount(events) === 2);
    call.reply('one', 'done', 'background');
    call.reply('two', 'stopped', 'speak');
    call.tell('Look here.', 'speak');
    call.tell('Quiet context.', 'background');
    await waitFor(() => (server?.incoming.length ?? 0) >= 5);

    const messages = server.incoming.map((message) =>
      sentMessage.parse(JSON.parse(message.text)),
    );

    expect(
      events.filter((event) => event.type === 'work.requested'),
    ).toHaveLength(2);
    expect(
      messages.filter((message) => message.type === 'response.create'),
    ).toHaveLength(1);
    expect(messages.map((message) => message.item?.type)).toEqual([
      'function_call_output',
      'function_call_output',
      undefined,
      'force_message',
      'message',
    ]);
    expect(messages[4]?.item?.role).toBe('system');
    expect(JSON.stringify(messages)).not.toContain(token);
  });

  it('uses the sign-in token when no key is set', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    const reads = { count: 0 };

    const provider = createGrokProvider({
      environment: { XAI_API_KEY: '   ' },
      url: server.url,
      peer: new ScriptedGrokPeer(),
      ...keptVoices(),
      readSignIn: () => {
        reads.count += 1;

        return { present: true, token: 'test-sign-in-token' };
      },
    });

    await provider.start({ offer: 'offer', briefing: 'briefing' });
    await waitFor(() => server?.opened.length === 1);

    expect(reads.count).toBe(1);
    expect(server.opened[0]?.authorization).toBe('Bearer test-sign-in-token');
    expect(server.opened[0]?.url).not.toContain('test-sign-in-token');
  });
});

describe('a refused call, the cap and a stored voice', () => {
  it('refuses a rejected key without putting it in the error, and does not open a socket for a bad offer', async () => {
    server = new FakeGrokRealtime();
    server.status = 401;
    await server.listen();
    const peer = new ScriptedGrokPeer();

    await expect(
      providerFor(peer).start({ offer: 'offer', briefing: 'briefing' }),
    ).rejects.toThrow(grokUnavailableReason);
    expect(peer.closed).toBe(true);

    const broken = new ScriptedGrokPeer();
    let connects = 0;

    const provider = createGrokProvider({
      environment: { XAI_API_KEY: token },
      peer: broken,
      ...keptVoices(),
      connect: (): Promise<{ send(): void; close(): void }> => {
        connects += 1;

        return Promise.resolve({
          send: (): void => {},
          close: (): void => {},
        });
      },
    });

    broken.answer = (): Promise<string> =>
      Promise.reject(new Error(`bad sdp ${token}`));

    await expect(
      provider.start({ offer: 'offer', briefing: 'briefing' }),
    ).rejects.toThrow(grokConnectReason);
    expect(connects).toBe(0);
    expect(broken.closed).toBe(true);
  });

  it('closes at the cap with the 120 minute reason, and a local hangup emits nothing', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    let fire: (() => void) | undefined;
    let waited = 0;
    const peer = new ScriptedGrokPeer();

    const provider = createGrokProvider({
      environment: { XAI_API_KEY: token },
      url: server.url,
      peer,
      ...keptVoices(),
      schedule: (ms, onFire): (() => void) => {
        waited = ms;
        fire = onFire;

        return (): void => {
          fire = undefined;
        };
      },
    });

    const call = await provider.start({ offer: 'offer', briefing: 'briefing' });
    const events: ConversationProviderEvent[] = [];
    call.listen((event) => events.push(event));

    expect(waited).toBe(grokLimitMs);
    call.end();
    fire?.();
    expect(events).toEqual([]);

    const again = new ScriptedGrokPeer();
    let cap: (() => void) | undefined;

    const second = createGrokProvider({
      environment: { XAI_API_KEY: token },
      url: server.url,
      peer: again,
      limitMs: 5,
      ...keptVoices(),
      schedule: (_ms, onFire): (() => void) => {
        cap = onFire;

        return (): void => {};
      },
    });

    const capped = await second.start({ offer: 'offer', briefing: 'briefing' });
    const closed: ConversationProviderEvent[] = [];
    capped.listen((event) => closed.push(event));
    cap?.();

    expect(closed).toEqual([
      { type: 'closed', reason: 'ended', why: grokLimitWhy },
    ]);
  });

  it('says the connection was lost when the socket closes', async () => {
    server = new FakeGrokRealtime();
    await server.listen();

    const call = await providerFor(new ScriptedGrokPeer()).start({
      offer: 'offer',
      briefing: 'briefing',
    });

    const events: ConversationProviderEvent[] = [];
    call.listen((event) => events.push(event));
    server.closeClients();
    await waitFor(() => events.some(isClosed));

    expect(events).toContainEqual({
      type: 'closed',
      reason: 'lost',
      why: grokLostWhy,
    });
  });

  it('keeps Eve when nothing is stored, and rejects a voice it does not list', async () => {
    const provider = createGrokProvider({
      environment: { NODE_ENV: 'test' },
      ...keptVoices(),
    });

    expect((await provider.voices('en-US')).voice).toBe('eve');
    await provider.chooseVoice('leo');
    expect((await provider.voices('en-US')).voice).toBe('leo');
    await expect(provider.chooseVoice('nope')).rejects.toThrow(
      'There is no voice nope',
    );
  });
});

describe('a voice list from the endpoint', () => {
  it('lists the voices the key reads, and the five names when there is no key', async () => {
    server = new FakeGrokRealtime();
    await server.listen();
    let reads = 0;

    const provider = createGrokProvider({
      environment: { XAI_API_KEY: token, NODE_ENV: 'test' },
      url: server.url,
      peer: new ScriptedGrokPeer(),
      voices: new MemoryVoices(),
      readVoices: (): Promise<readonly VoiceOption[]> => {
        reads += 1;

        return Promise.resolve([{ id: 'orion', label: 'Orion' }]);
      },
    });

    expect(
      (await provider.voices('en-US')).voices.map((voice) => voice.id),
    ).toEqual(['orion']);
    await provider.chooseVoice('orion');
    await provider.start({ offer: 'offer', briefing: 'briefing' });
    await waitFor(() => hasText(server));

    expect(server.incoming.find((message) => !message.binary)?.text).toContain(
      '"voice":"orion"',
    );
    expect(reads).toBeGreaterThan(0);

    let fallbackReads = 0;

    const fallback = createGrokProvider({
      environment: { NODE_ENV: 'test' },
      voices: new MemoryVoices(),
      readVoices: (): Promise<readonly VoiceOption[]> => {
        fallbackReads += 1;

        return Promise.resolve([]);
      },
    });

    expect(
      (await fallback.voices('en-US')).voices.map((voice) => voice.id),
    ).toEqual(['eve', 'ara', 'rex', 'sal', 'leo']);
    expect(fallbackReads).toBe(0);
  });

  it('closes the peer without answering when the voice list fails', async () => {
    const peer = new ScriptedGrokPeer();

    const provider = createGrokProvider({
      environment: { XAI_API_KEY: token, NODE_ENV: 'test' },
      peer,
      voices: new MemoryVoices(),
      readVoices: (): Promise<readonly VoiceOption[]> =>
        Promise.reject(new Error(grokVoicesReason)),
    });

    await expect(
      provider.start({ offer: 'offer', briefing: 'briefing' }),
    ).rejects.toThrow(grokVoicesReason);
    expect(peer.closed).toBe(true);
    expect(peer.offer).toBe('');
  });
});
