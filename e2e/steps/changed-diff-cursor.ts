import type { Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';

const cursor = 17;

type Relay = {
  continuationReads: number;
  held: (() => void)[];
  hold: 'first' | 'continuation' | 'refresh' | undefined;
};

const relays = new WeakMap<Page, Relay>();

export function greetingDiffRelay(page: Page): Relay {
  const relay = relays.get(page);

  if (!relay) throw new Error('The greeting diff relay is not installed');

  return relay;
}

export function releaseGreetingDiffs(relay: Relay): void {
  relay.hold = relay.hold === 'first' ? 'continuation' : undefined;

  for (const reply of relay.held.splice(0)) reply();
}

const DiffRequest = z.object({
  id: z.number(),
  params: z.object({
    path: z.literal('session.diff'),
    input: z.object({
      path: z.literal('greeting.txt'),
      cursor: z.number().optional(),
    }),
  }),
});

const RequestBatch = z.union([z.array(z.unknown()), z.looseObject({})]);

const DiffReply = z.looseObject({
  id: z.number(),
  result: z.looseObject({
    data: z.looseObject({
      nextCursor: z.number().nullable(),
      patch: z.looseObject({ text: z.string() }),
    }),
  }),
});

function readMessage<Result>(
  schema: z.ZodType<Result>,
  message: string | Buffer,
): Result | undefined {
  if (typeof message !== 'string') return;

  if (!message.startsWith('{') && !message.startsWith('[')) return;

  return schema.safeParse(JSON.parse(message)).data;
}

function relayRequests(
  app: WebSocketRoute,
  server: WebSocketRoute,
  relay: Relay,
): Map<number, number> {
  const reads = new Map<number, number>();

  app.onMessage((message) => {
    const requests = readMessage(RequestBatch, message);

    for (const request of Array.isArray(requests) ? requests : [requests]) {
      const { data } = DiffRequest.safeParse(request);

      if (!data) continue;

      const requested = data.params.input.cursor ?? 0;
      reads.set(data.id, requested);

      if (requested === cursor) relay.continuationReads += 1;
    }

    server.send(message);
  });

  return reads;
}

// The Server may return a shorter page. Give the first reply a continuation that differs from the requested limit.
function withContinuation(app: WebSocketRoute, relay: Relay): void {
  const server = app.connectToServer();
  const reads = relayRequests(app, server, relay);

  server.onMessage((message) => {
    const reply = readMessage(DiffReply, message);

    if (!reply || !reads.has(reply.id)) return app.send(message);

    const { id, result } = reply;
    const requested = reads.get(id);
    reads.delete(id);

    if (requested === 0) result.data.nextCursor = cursor;

    if (requested === cursor) {
      result.data.patch.text = [
        'diff --git a/greeting.txt b/greeting.txt',
        '--- a/greeting.txt',
        '+++ b/greeting.txt',
        '@@ -1,0 +2 @@',
        '+Second page of the greeting',
        '',
      ].join('\n');
    }

    const send = (): void => app.send(JSON.stringify(reply));

    if (
      relay.hold === 'refresh' ||
      (relay.hold === 'first' && requested === 0) ||
      (relay.hold === 'continuation' && requested === cursor)
    )
      relay.held.push(send);
    else send();
  });
}

export async function giveGreetingAContinuation(
  page: Page,
  httpUrl: string,
): Promise<void> {
  const relay: Relay = { continuationReads: 0, held: [], hold: 'first' };
  relays.set(page, relay);

  await page.routeWebSocket(
    (url) => url.host === new URL(httpUrl).host,
    (socket) => withContinuation(socket, relay),
  );
}
