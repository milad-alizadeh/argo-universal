import type { QueryClient } from '@tanstack/react-query';
import { z } from 'zod';

export const pairedIp = '127.0.0.1';

export const pairedPort = 7339;

export const ownComputerName = 'This Mac';

export const pairedComputerName = "Milad's Mac mini";

const ClientRequest = z.looseObject({ method: z.string() });

type ClientRequest = z.infer<typeof ClientRequest>;

const SystemInfoRequest = z.object({
  id: z.number(),
  method: z.literal('query'),
  params: z.object({ path: z.literal('system.info') }),
});

const ConversationUpdatesRequest = z.object({
  method: z.literal('subscription'),
  params: z.object({ path: z.literal('conversation.updates') }),
});

export const conversationSubscriptions: string[] = [];

export interface ConnectionReport {
  serverUrl: string;
  open: number;
  closed: number;
  screenSubscriptions: number;
  statesScreensSaw: string[];
  answersScreensSaw: string[];
  cachesScreensSaw: number;
}

type Send = (data: string) => void;

type OnRequest = (url: URL, request: ClientRequest, reply: Send) => void;

let onRequest: OnRequest | undefined;

const sockets: WebSocketMock[] = [];

const statesScreensSaw = new Set<string>();

const answersScreensSaw = new Set<string>();

const cachesScreensSaw = new Set<QueryClient>();

let screenSubscriptions = 0;

const listeners = new Set<() => void>();

let report = buildReport();

export const currentReport = (): ConnectionReport => report;

export function recordScreenSubscription(): void {
  screenSubscriptions += 1;
  changed();
}

export function recordScreenState(state: string): void {
  statesScreensSaw.add(state);
  changed();
}

export function recordScreenAnswer(serverId: string, name: string): void {
  answersScreensSaw.add(`${serverId}=${name}`);
  changed();
}

export function recordScreenCache(cache: QueryClient): void {
  cachesScreensSaw.add(cache);
  changed();
}

function buildReport(): ConnectionReport {
  const serverUrl = sockets.at(-1)?.url;
  const closed = sockets.filter((socket) => socket.isClosed()).length;

  return {
    // tRPC's Connection parameters add transport query fields to the socket URL.
    serverUrl: serverUrl ? new URL(serverUrl).origin : '',
    open: sockets.length - closed,
    closed,
    screenSubscriptions,
    statesScreensSaw: [...statesScreensSaw],
    answersScreensSaw: [...answersScreensSaw],
    cachesScreensSaw: cachesScreensSaw.size,
  };
}

function changed(): void {
  report = buildReport();

  for (const listener of listeners) listener();
}

export function subscribe(listener: () => void) {
  listeners.add(listener);

  return (): boolean => listeners.delete(listener);
}

// Stands in for the Server's end of each WebSocket: it opens at once, answers PING and hands requests to the scenario.
class WebSocketMock extends EventTarget implements WebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly CONNECTING = WebSocketMock.CONNECTING;
  readonly OPEN = WebSocketMock.OPEN;
  readonly CLOSING = WebSocketMock.CLOSING;
  readonly CLOSED = WebSocketMock.CLOSED;
  readonly bufferedAmount = 0;
  readonly extensions = '';
  readonly protocol = '';
  readonly url: WebSocket['url'];
  onopen: WebSocket['onopen'] = null;
  onerror: WebSocket['onerror'] = null;
  onclose: WebSocket['onclose'] = null;
  onmessage: WebSocket['onmessage'] = null;
  readyState: WebSocket['readyState'] = WebSocketMock.CONNECTING;
  binaryType: WebSocket['binaryType'] = 'blob';

  constructor(
    url: ConstructorParameters<typeof WebSocket>[0],
    _protocols?: ConstructorParameters<typeof WebSocket>[1],
  ) {
    super();
    this.url = url.toString();
    this.forwardEventsToHandlers();
    sockets.push(this);
    changed();
    this.openSoon();
  }

  private forwardEventsToHandlers(): void {
    this.addEventListener('open', (event): void => {
      this.onopen?.call(this, event);
    });
    this.addEventListener('error', (event): void => {
      this.onerror?.call(this, event);
    });
    this.addEventListener('close', (event): void => {
      if (event instanceof CloseEvent) this.onclose?.call(this, event);
    });
    this.addEventListener('message', (event): void => {
      if (event instanceof MessageEvent) this.onmessage?.call(this, event);
    });
  }

  private openSoon(): void {
    setTimeout(() => {
      if (this.readyState !== WebSocketMock.CONNECTING) return;
      this.readyState = WebSocketMock.OPEN;
      this.dispatchEvent(new Event('open'));
    });
  }

  isClosed(): boolean {
    return this.readyState === WebSocketMock.CLOSED;
  }

  send(data: Parameters<WebSocket['send']>[0]): void {
    if (data !== 'PING') {
      if (typeof data !== 'string') return;

      if (data.startsWith('{') || data.startsWith('['))
        this.dispatchRequests(data);

      return;
    }

    setTimeout(() => {
      this.receive('PONG');
    });
  }

  private receive(data: string): void {
    if (this.readyState !== WebSocketMock.OPEN) return;

    this.dispatchEvent(new MessageEvent('message', { data }));
  }

  private dispatchRequests(data: string): void {
    const address = new URL(this.url);
    const decoded: unknown = JSON.parse(data);
    const requests = Array.isArray(decoded) ? decoded : [decoded];

    for (const input of requests) {
      const request = ClientRequest.safeParse(input).data;

      if (!request) continue;

      if (address.port === String(pairedPort))
        this.respondToSystemInfo(request);

      if (ConversationUpdatesRequest.safeParse(request).success)
        conversationSubscriptions.push(address.port);

      onRequest?.(address, request, (reply) =>
        queueMicrotask(() => this.receive(reply)),
      );
    }
  }

  private respondToSystemInfo(message: ClientRequest): void {
    const request = SystemInfoRequest.safeParse(message);

    if (!request.success) return;

    const response = {
      id: request.data.id,
      result: { data: { name: pairedComputerName } },
    };

    queueMicrotask(() => {
      this.receive(JSON.stringify(response));
    });
  }

  // Native control pongs have no JavaScript event; only the connecting-state error is observable.
  ping(): void {
    if (this.readyState === WebSocketMock.CONNECTING)
      throw new Error('INVALID_STATE_ERR');
  }

  close(
    code: Parameters<WebSocket['close']>[0] = 1000,
    reason: Parameters<WebSocket['close']>[1] = '',
  ): void {
    this.closeWith({ code, reason });
  }

  private closeWith(init: CloseEventInit): void {
    if (this.isClosed()) return;
    this.readyState = WebSocketMock.CLOSED;
    this.dispatchEvent(new CloseEvent('close', init));
    changed();
  }
}

function resetReport(): void {
  sockets.splice(0);
  conversationSubscriptions.splice(0);
  screenSubscriptions = 0;
  statesScreensSaw.clear();
  cachesScreensSaw.clear();
  answersScreensSaw.clear();
  changed();
}

// Swaps the browser's WebSocket for WebSocketMock; the returned function swaps it back.
export function mockWebSocket(): () => void {
  return mockWebSocketRequests();
}

export function mockWebSocketRequests(respond?: OnRequest): () => void {
  const browserWebSocket = globalThis.WebSocket;

  onRequest = respond;
  resetReport();
  globalThis.WebSocket = WebSocketMock;

  return (): void => {
    onRequest = undefined;
    globalThis.WebSocket = browserWebSocket;
  };
}
