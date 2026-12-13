import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { ExpoPush } from './expo-push';

const sendUrl = 'https://exp.host/--/api/v2/push/send';

const receiptsUrl = 'https://exp.host/--/api/v2/push/getReceipts';

const token = 'ExpoPushToken[fixture]';

const minute = 60_000;

const accepted = (id = 'receipt'): Response =>
  Response.json({ data: { status: 'ok', id } });

const unavailable = (): Response => new Response(undefined, { status: 503 });

type Invalidate = (deviceId: string, token: string) => Promise<void>;

type Fetch = ReturnType<typeof vi.fn<typeof globalThis.fetch>>;

const SentMessage = z.looseObject({ to: z.string() });

const ReceiptRequest = z.object({ ids: z.array(z.string()) });

const body = (init: RequestInit | undefined): string =>
  z.string().parse(init?.body);

const sent = (fetch: Fetch): z.infer<typeof SentMessage>[] =>
  fetch.mock.calls
    .filter(([url]) => url === sendUrl)
    .map(([, init]) => SentMessage.parse(JSON.parse(body(init))));

interface Outbox {
  push: ExpoPush;
  invalidate: ReturnType<typeof vi.fn<Invalidate>>;
  log: ReturnType<typeof vi.fn<(line: string) => void>>;
}

function outbox(fetch: Fetch): Outbox {
  const invalidate = vi.fn<Invalidate>(async () => {});
  const log = vi.fn<(line: string) => void>();

  const push = new ExpoPush({ fetch, registrations: { invalidate }, log });

  return { push, invalidate, log };
}

beforeEach(() => {
  vi.useFakeTimers({ now: 0 });
});

afterEach(() => {
  vi.useRealTimers();
});

it('sends a queued message with the time left until it expires', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => accepted());
  const { push } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token, title: 'Hello' }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(0);

  expect(sent(fetch)).toEqual([{ to: token, title: 'Hello', ttl: 60 }]);
  push.close();
});

it('spaces sends and sends only the latest message queued under a key', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => accepted());
  const { push } = outbox(fetch);

  push.send('first', {
    deviceId: 'phone',
    message: () => ({ to: token, title: 'First' }),
    until: minute,
  });
  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 1 }),
    until: minute,
  });
  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 2 }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(39);

  expect(sent(fetch)).toEqual([{ to: token, title: 'First', ttl: 60 }]);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent(fetch)).toEqual([
    { to: token, title: 'First', ttl: 60 },
    { to: token, badge: 2, ttl: 60 },
  ]);
  push.close();
});

it('drops a message that expires or is cancelled while it waits', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => accepted());
  const { push } = outbox(fetch);

  push.send('first', {
    deviceId: 'phone',
    message: () => ({ to: token, title: 'First' }),
    until: minute,
  });
  push.send('expiring', {
    deviceId: 'phone',
    message: () => ({ to: token, title: 'Late' }),
    until: 20,
  });
  push.send('cancelled', {
    deviceId: 'phone',
    message: () => ({ to: token, title: 'Gone' }),
    until: minute,
  });
  push.cancel('cancelled');
  await vi.advanceTimersByTimeAsync(1000);

  expect(sent(fetch)).toEqual([{ to: token, title: 'First', ttl: 60 }]);
  push.close();
});

it.each([
  ['rate limiting', (): Response => new Response(undefined, { status: 429 })],
  ['a service error', unavailable],
  [
    'MessageRateExceeded',
    (): Response =>
      Response.json({
        data: { status: 'error', details: { error: 'MessageRateExceeded' } },
      }),
  ],
  [
    'a network failure',
    (): Response => {
      throw new TypeError('fetch failed');
    },
  ],
])('retries after %s with backoff, three attempts in all', async (_, reply) => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => reply());
  const { push } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: 10 * minute,
  });
  await vi.advanceTimersByTimeAsync(999);
  expect(sent(fetch)).toHaveLength(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent(fetch)).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(1999);
  expect(sent(fetch)).toHaveLength(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(sent(fetch)).toHaveLength(3);
  await vi.advanceTimersByTimeAsync(minute);
  expect(sent(fetch)).toHaveLength(3);
  push.close();
});

it('does not retry a rejected message', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(
    async () => new Response(undefined, { status: 400 }),
  );

  const { push } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(sent(fetch)).toHaveLength(1);
  push.close();
});

it('rereads the message before a retry and drops it when the sender withdraws it', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => unavailable());
  const { push } = outbox(fetch);
  let current: { to: string } | undefined = { to: token };

  push.send('alert', {
    deviceId: 'phone',
    message: () => current,
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(0);
  current = undefined;
  await vi.advanceTimersByTimeAsync(minute);

  expect(sent(fetch)).toHaveLength(1);
  push.close();
});

it('replaces a waiting retry with a newer message under the same key', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(unavailable())
    .mockResolvedValue(accepted());

  const { push } = outbox(fetch);

  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 1 }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(0);
  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 0 }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(sent(fetch)).toEqual([
    { to: token, badge: 1, ttl: 60 },
    { to: token, badge: 0, ttl: 60 },
  ]);
  push.close();
});

const notRegistered = {
  status: 'error',
  details: { error: 'DeviceNotRegistered' },
};

const receiptChecks = (fetch: Fetch): z.infer<typeof ReceiptRequest>[] =>
  fetch.mock.calls
    .filter(([url]) => url === receiptsUrl)
    .map(([, init]) => ReceiptRequest.parse(JSON.parse(body(init))));

const receiptDelay = 15 * minute;

it('retires the push token Expo reports unregistered in a ticket', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ data: notRegistered }),
  );

  const { push, invalidate } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(invalidate.mock.calls).toEqual([['phone', token]]);
  expect(sent(fetch)).toHaveLength(1);
  push.close();
});

it('checks the receipt fifteen minutes after Expo accepts and retires an unregistered token', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    url === sendUrl
      ? accepted('receipt-1')
      : Response.json({ data: { 'receipt-1': notRegistered } }),
  );

  const { push, invalidate } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(receiptDelay - 1);
  expect(receiptChecks(fetch)).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);

  expect(receiptChecks(fetch)).toEqual([{ ids: ['receipt-1'] }]);
  expect(invalidate.mock.calls).toEqual([['phone', token]]);
  push.close();
});

it('checks a receipt Expo has not settled three times in all', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    url === sendUrl ? accepted() : Response.json({ data: {} }),
  );

  const { push, invalidate } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(5 * receiptDelay);

  expect(receiptChecks(fetch)).toHaveLength(3);
  expect(invalidate).not.toHaveBeenCalled();
  push.close();
});

it('keeps at most 256 receipt checks waiting', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    url === sendUrl
      ? accepted()
      : Response.json({ data: { receipt: { status: 'ok' } } }),
  );

  const { push } = outbox(fetch);

  for (let index = 0; index < 300; index += 1) {
    push.send(`alert-${index}`, {
      deviceId: 'phone',
      message: () => ({ to: token }),
      until: receiptDelay,
    });
    await vi.advanceTimersByTimeAsync(40);
  }

  expect(sent(fetch)).toHaveLength(300);
  await vi.advanceTimersByTimeAsync(receiptDelay);
  expect(receiptChecks(fetch)).toHaveLength(256);
  push.close();
});

it('stops waiting sends and receipt checks when closed', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => accepted());
  const { push } = outbox(fetch);

  push.send('first', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  push.send('second', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(0);
  push.close();
  push.send('third', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(2 * receiptDelay);

  expect(fetch).toHaveBeenCalledOnce();
});

it('counts malformed Expo replies without logging the push token', async () => {
  const privateToken = 'ExpoPushToken[private-fixture]';

  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ data: privateToken }))
    .mockResolvedValueOnce(new Response(privateToken))
    .mockResolvedValueOnce(accepted())
    .mockResolvedValueOnce(Response.json({ data: { invalid: privateToken } }));

  const { push, log: notificationLog } = outbox(fetch);
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  try {
    for (const key of ['first', 'second', 'third'])
      push.send(key, {
        deviceId: 'phone',
        message: () => ({ to: privateToken }),
        until: receiptDelay * 2,
      });
    await vi.advanceTimersByTimeAsync(receiptDelay + minute);

    expect(log.mock.calls).toEqual([
      ['Expo push: malformed push ticket #1'],
      ['Expo push: invalid successful response JSON #2'],
      ['Expo push: malformed push receipt #3'],
    ]);
    expect(JSON.stringify(notificationLog.mock.calls)).not.toContain(
      privateToken,
    );
  } finally {
    log.mockRestore();
    push.close();
  }
});

it('does not retry a message cancelled while Expo was answering', async () => {
  const reply = Promise.withResolvers<Response>();
  const fetch = vi.fn<typeof globalThis.fetch>(async () => reply.promise);
  const { push } = outbox(fetch);

  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 1 }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(0);
  push.cancel('badge');
  reply.resolve(unavailable());
  await vi.advanceTimersByTimeAsync(minute);

  expect(sent(fetch)).toHaveLength(1);
  push.close();
});

it('waits until a message is due before sending it', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => accepted());
  const { push } = outbox(fetch);

  push.send('badge', {
    deviceId: 'phone',
    message: () => ({ to: token, badge: 1 }),
    until: minute,
    notBefore: 300,
  });
  await vi.advanceTimersByTimeAsync(299);
  expect(sent(fetch)).toEqual([]);
  await vi.advanceTimersByTimeAsync(1);

  expect(sent(fetch)).toEqual([{ to: token, badge: 1, ttl: 60 }]);
  push.close();
});

const invalidCredentials = {
  status: 'error',
  message: `Could not find APNs credentials for ${token}`,
  details: { error: 'InvalidCredentials' },
};

it('logs the code of a ticket Expo refuses, never its message', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({ data: invalidCredentials }),
  );

  const { push, log } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(log.mock.calls).toEqual([
    [
      "Expo refused push alert: InvalidCredentials (Expo holds no push key for this App: upload one with `eas credentials` for the App's bundle id)",
    ],
  ]);
  push.close();
});

it('logs a push Expo would not take after its last attempt', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () => unavailable());
  const { push, log } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: 10 * minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(log.mock.calls).toEqual([
    ['Expo refused push alert: HTTP 503 after 3 attempts'],
  ]);
  push.close();
});

it('logs the code of a receipt Expo refuses', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    url === sendUrl
      ? accepted('receipt-1')
      : Response.json({ data: { 'receipt-1': invalidCredentials } }),
  );

  const { push, log, invalidate } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(receiptDelay);

  expect(log.mock.calls).toEqual([
    ['Expo accepted push alert'],
    [
      "Expo refused push alert: InvalidCredentials (Expo holds no push key for this App: upload one with `eas credentials` for the App's bundle id)",
    ],
  ]);
  expect(invalidate).not.toHaveBeenCalled();
  push.close();
});

it('logs the code Expo gives for a request it refuses', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json(
      { errors: [{ code: 'PUSH_TOO_MANY_EXPERIENCE_IDS', message: token }] },
      { status: 400 },
    ),
  );

  const { push, log } = outbox(fetch);

  push.send('alert', {
    deviceId: 'phone',
    message: () => ({ to: token }),
    until: minute,
  });
  await vi.advanceTimersByTimeAsync(minute);

  expect(log.mock.calls).toEqual([
    ['Expo refused push alert: HTTP 400 PUSH_TOO_MANY_EXPERIENCE_IDS'],
  ]);
  push.close();
});

it('sends a test push at once and reports the receipt Expo writes', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async (url) =>
    url === receiptsUrl
      ? Response.json({ data: { receipt: { status: 'ok' } } })
      : accepted(),
  );

  const { push } = outbox(fetch);

  const probe = push.probe({ to: token, title: 'Test' });
  await vi.advanceTimersByTimeAsync(3000);

  await expect(probe).resolves.toEqual({
    kind: 'accepted',
    ticketId: 'receipt',
    receipt: { kind: 'handed-off' },
  });
  expect(sent(fetch)).toEqual([{ to: token, title: 'Test', ttl: 60 }]);
  push.close();
});

it('reports a test push Expo refuses by its code', async () => {
  const fetch = vi.fn<typeof globalThis.fetch>(async () =>
    Response.json({
      data: { status: 'error', details: { error: 'InvalidCredentials' } },
    }),
  );

  const { push } = outbox(fetch);

  await expect(push.probe({ to: token })).resolves.toEqual({
    kind: 'rejected',
    reason: 'InvalidCredentials',
  });
  push.close();
});
