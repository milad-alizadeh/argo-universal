import type { Page, WebSocketRoute } from '@playwright/test';
import { z } from 'zod';

const cursor = 17;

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

// The Server may return a shorter page. Give the first reply a continuation that differs from the requested limit.
function withContinuation(app: WebSocketRoute): void {
  const server = app.connectToServer();
  const reads = new Map<number, number>();

  app.onMessage((message) => {
    const requests = readMessage(RequestBatch, message);

    for (const request of Array.isArray(requests) ? requests : [requests]) {
      const { data } = DiffRequest.safeParse(request);

      if (data) reads.set(data.id, data.params.input.cursor ?? 0);
    }

    server.send(message);
  });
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

    app.send(JSON.stringify(reply));
  });
}

export async function giveGreetingAContinuation(
  page: Page,
  httpUrl: string,
): Promise<void> {
  await page.routeWebSocket(
    (url) => url.host === new URL(httpUrl).host,
    withContinuation,
  );
}
