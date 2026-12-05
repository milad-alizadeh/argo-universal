import type { NotificationPushRoute } from '@repo/contracts';
import { z } from 'zod';

const pushBase = 'https://exp.host/--/api/v2/push';
const requestTimeoutMs = 10_000;

export interface ExpoMessage {
  to: string;
  title?: string;
  data?: NotificationPushRoute;
  sound?: 'default';
  threadId?: string;
  collapseId?: string;
  tag?: string;
  channelId?: string;
  ttl?: number;
  badge?: number;
}

type DeliveryFailure = 'unregistered' | 'retry' | 'rejected';

type PushTicket =
  | { kind: 'accepted'; receiptId: string }
  | {
      kind: DeliveryFailure;
    };

const Failed = z.object({
  status: z.literal('error'),
  details: z.object({ error: z.string().optional() }).optional(),
});

const Ticket = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok'), id: z.string() }),
  Failed,
]);

const Receipt = z.discriminatedUnion('status', [
  z.object({ status: z.literal('ok') }),
  Failed,
]);

const TicketResponse = z.object({ data: Ticket });
const ReceiptResponse = z.object({ data: z.record(z.string(), Receipt) });

function failure(code: string | undefined): DeliveryFailure {
  if (code === 'DeviceNotRegistered') return 'unregistered';
  if (code === 'MessageRateExceeded') return 'retry';
  return 'rejected';
}

type ExpoResult =
  | { kind: 'response'; data: unknown }
  | { kind: 'retry' | 'rejected' };

export class ExpoPush {
  public constructor(
    private readonly fetch: typeof globalThis.fetch = (request, init) =>
      globalThis.fetch(request, init),
  ) {}

  public async send(
    message: ExpoMessage,
    signal: AbortSignal,
  ): Promise<PushTicket> {
    const response = await this.post('send', message, signal);
    if (response.kind !== 'response') return { kind: response.kind };

    const ticket = TicketResponse.safeParse(response.data).data?.data;
    if (!ticket) return { kind: 'rejected' };

    return ticket.status === 'ok'
      ? { kind: 'accepted', receiptId: ticket.id }
      : { kind: failure(ticket.details?.error) };
  }

  public async receipt(
    id: string,
    signal: AbortSignal,
  ): Promise<'handed-off' | 'pending' | DeliveryFailure> {
    const response = await this.post('getReceipts', { ids: [id] }, signal);
    if (response.kind !== 'response') return response.kind;

    const receipts = ReceiptResponse.safeParse(response.data).data?.data;
    if (!receipts) return 'rejected';

    const receipt = Object.hasOwn(receipts, id) ? receipts[id] : undefined;
    if (!receipt) return 'pending';

    return receipt.status === 'ok'
      ? 'handed-off'
      : failure(receipt.details?.error);
  }

  private async post(
    operation: 'send' | 'getReceipts',
    data: object,
    signal: AbortSignal,
  ): Promise<ExpoResult> {
    // Provider error messages may quote a Device token. Only classify failures.
    try {
      const response = await this.fetch(`${pushBase}/${operation}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(data),
        signal: AbortSignal.any([
          signal,
          AbortSignal.timeout(requestTimeoutMs),
        ]),
      });

      if (response.ok) return { kind: 'response', data: await response.json() };

      return {
        kind:
          response.status === 429 || response.status >= 500
            ? 'retry'
            : 'rejected',
      };
    } catch {
      return { kind: 'retry' };
    }
  }
}
