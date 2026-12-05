import { expect, it, vi } from 'vitest';
import { ExpoPush } from './expo-push';

it('distinguishes Expo acceptance from a revoked Device reported by a receipt', async () => {
  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(
      Response.json({ data: { status: 'ok', id: 'receipt' } }),
    )
    .mockResolvedValueOnce(
      Response.json({
        data: {
          receipt: {
            status: 'error',
            details: { error: 'DeviceNotRegistered' },
          },
        },
      }),
    );

  const transport = new ExpoPush(fetch);
  const signal = new AbortController().signal;

  const ticket = await transport.send(
    {
      to: 'ExpoPushToken[fixture]',
      title: 'Needs your input',
    },
    signal,
  );

  expect(ticket).toEqual({ kind: 'accepted', receiptId: 'receipt' });
  await expect(transport.receipt('receipt', signal)).resolves.toBe(
    'unregistered',
  );
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([
    'https://exp.host/--/api/v2/push/send',
    'https://exp.host/--/api/v2/push/getReceipts',
  ]);
});

it('counts malformed successful replies without logging remote request data', async () => {
  const privateToken = 'ExpoPushToken[private-fixture]';

  const fetch = vi
    .fn<typeof globalThis.fetch>()
    .mockResolvedValueOnce(Response.json({ data: privateToken }))
    .mockResolvedValueOnce(new Response(privateToken))
    .mockResolvedValueOnce(Response.json({ data: { invalid: privateToken } }));

  const transport = new ExpoPush(fetch);
  const signal = new AbortController().signal;
  const log = vi.spyOn(console, 'error').mockImplementation(() => {});

  try {
    await expect(transport.send({ to: privateToken }, signal)).resolves.toEqual(
      { kind: 'rejected' },
    );
    await expect(transport.send({ to: privateToken }, signal)).resolves.toEqual(
      { kind: 'rejected' },
    );
    await expect(transport.receipt('receipt', signal)).resolves.toBe(
      'rejected',
    );

    expect(log.mock.calls).toEqual([
      ['Expo push: malformed push ticket #1'],
      ['Expo push: invalid successful response JSON #2'],
      ['Expo push: malformed push receipt #3'],
    ]);
  } finally {
    log.mockRestore();
  }
});
