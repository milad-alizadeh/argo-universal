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
