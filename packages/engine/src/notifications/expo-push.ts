import type { NotificationPushRoute } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import { z } from 'zod';
import { notificationQueueLimit } from './options';
import type { PushRegistrations } from './push-registrations';
import { schedulePush } from './push-timer';

const pushBase = 'https://exp.host/--/api/v2/push';

const requestTimeoutMs = 10_000;

const sendIntervalMs = 40;

const sendAttempts = 3;

const receiptDelayMs = 900_000;

const receiptChecks = 3;

const receiptLimit = 256;

const millisecondsPerSecond = 1000;

const serviceError = 500;

const tooManyRequests = 429;

/** One Expo push message. The outbox adds its time to live. */
export interface OutboxMessage {
  to: string;
  title?: string;
  data?: NotificationPushRoute;
  sound?: 'default';
  threadId?: string;
  collapseId?: string;
  tag?: string;
  channelId?: string;
  badge?: number;
}

type ExpoMessage = OutboxMessage & { ttl: number };

type DeliveryFailure = 'unregistered' | 'retry' | 'rejected';

/** Why Expo did not take a push: its error code, or what went wrong reaching it. Never Expo's message. */
interface Refusal {
  kind: DeliveryFailure;
  reason: string;
}

type PushTicket = { kind: 'accepted'; receiptId: string } | Refusal;

type ReceiptOutcome = { kind: 'handed-off' } | { kind: 'pending' } | Refusal;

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

function failure(code: string | undefined): Refusal {
  const reason = code ?? 'unnamed error';

  if (code === 'DeviceNotRegistered') return { kind: 'unregistered', reason };

  if (code === 'MessageRateExceeded') return { kind: 'retry', reason };

  return { kind: 'rejected', reason };
}

type ReceiptRequest = { ids: string[] };

type ExpoResult =
  | { kind: 'response'; data: unknown }
  | (Refusal & { kind: 'retry' | 'rejected' });

interface ExpoPushInput {
  registrations: Pick<PushRegistrations, 'invalidate'>;
  log: (line: string) => void;
  fetch?: typeof globalThis.fetch;
}

interface ReceiptCheck {
  receiptId: string;
  key: string;
  deviceId: string;
  token: string;
  attempt: number;
}

/**
 * One message for a Device. `message` is read again before every attempt,
 * retries included, so the sender can recheck that it still applies; returning
 * undefined drops the entry. The outbox sends no earlier than `notBefore`,
 * drops the entry at `until`, both in epoch milliseconds, and gives Expo the
 * time left as its TTL.
 */
export interface OutboxEntry {
  deviceId: string;
  message: () => OutboxMessage | undefined;
  until: number;
  notBefore?: number;
}

interface Outgoing extends OutboxEntry {
  attempt: number;
  dueAt: number;
}

/**
 * Sends Expo push messages for paired Devices. One message waits per key, and
 * a later send with the same key replaces it. The outbox owns Expo's ticket and
 * receipt protocol, send spacing, retries, and retiring rejected push tokens.
 */
export class ExpoPush {
  private readonly rejected = createRejectionCounter('Expo push');
  private readonly queue = new Map<string, Outgoing>();
  private readonly receipts = new Set<() => void>();
  private readonly stop = new AbortController();
  private readonly fetch: typeof globalThis.fetch;
  private cancelTimer?: () => void;
  // The key Expo is answering, until it is cancelled or replaced.
  private sending?: string;
  private busy = false;
  private nextSend = 0;

  public constructor(private readonly input: ExpoPushInput) {
    this.fetch =
      input.fetch ??
      ((request, init): Promise<Response> => globalThis.fetch(request, init));
  }

  /** Queues `entry`, replacing any entry waiting under `key`. */
  public send(key: string, entry: OutboxEntry): void {
    if (this.stop.signal.aborted) return;

    if (!this.queue.has(key)) this.makeRoom();
    this.queue.delete(key);
    this.queue.set(key, {
      ...entry,
      attempt: 0,
      dueAt: entry.notBefore ?? Date.now(),
    });
    this.schedule();
  }

  public cancel(key: string): void {
    this.queue.delete(key);

    if (this.sending === key) this.sending = undefined;
  }

  public close(): void {
    this.stop.abort();
    this.cancelTimer?.();
    this.queue.clear();

    for (const cancelReceipt of this.receipts) cancelReceipt();
    this.receipts.clear();
  }

  private makeRoom(): void {
    if (this.queue.size < notificationQueueLimit) return;
    const first = this.queue.keys().next().value;

    if (first !== undefined) this.queue.delete(first);
  }

  private schedule(): void {
    this.cancelTimer?.();

    if (this.busy || this.stop.signal.aborted || this.queue.size === 0) return;

    const dueAt = Math.min(
      ...Array.from(this.queue.values(), (entry) => entry.dueAt),
    );

    this.cancelTimer = schedulePush(
      () => this.dispatch(),
      Math.max(dueAt, this.nextSend) - Date.now(),
    );
  }

  private dispatch(): void {
    const next = [...this.queue].find(([, entry]) => entry.dueAt <= Date.now());

    if (!next) return this.schedule();
    const [key, entry] = next;
    this.queue.delete(key);
    this.busy = true;
    this.sending = key;

    void this.deliver(key, entry)
      .catch(reportPushFailure)
      .finally(() => {
        this.busy = false;
        this.sending = undefined;
        this.schedule();
      });
  }

  private async deliver(key: string, entry: Outgoing): Promise<void> {
    const remaining = entry.until - Date.now();

    if (remaining <= 0) return;
    const message = entry.message();

    if (!message) return;
    this.nextSend = Date.now() + sendIntervalMs;

    const ticket = await this.ticket({
      ...message,
      ttl: Math.ceil(remaining / millisecondsPerSecond),
    });

    if (this.stop.signal.aborted) return;

    return this.settle(key, entry, { token: message.to, ticket });
  }

  private settle(
    key: string,
    entry: Outgoing,
    { token, ticket }: { token: string; ticket: PushTicket },
  ): Promise<void> | void {
    if (ticket.kind === 'unregistered') {
      this.refused(key, ticket);

      return this.input.registrations.invalidate(entry.deviceId, token);
    }

    if (ticket.kind === 'retry') return this.retry(key, entry, ticket);

    if (ticket.kind !== 'accepted') return this.refused(key, ticket);
    this.input.log(`Expo accepted push ${key}`);
    this.checkReceipt({
      receiptId: ticket.receiptId,
      key,
      deviceId: entry.deviceId,
      token,
      attempt: 0,
    });
  }

  private checkReceipt(check: ReceiptCheck): void {
    if (this.receipts.size >= receiptLimit || this.stop.signal.aborted) return;

    const cancelReceipt = schedulePush(() => {
      this.receipts.delete(cancelReceipt);
      void this.readReceipt(check).catch(reportPushFailure);
    }, receiptDelayMs);

    this.receipts.add(cancelReceipt);
  }

  private async readReceipt(check: ReceiptCheck): Promise<void> {
    const outcome = await this.receipt(check.receiptId);

    if (this.stop.signal.aborted) return;

    if (
      (outcome.kind === 'pending' || outcome.kind === 'retry') &&
      check.attempt + 1 < receiptChecks
    )
      return this.checkReceipt({ ...check, attempt: check.attempt + 1 });

    if (outcome.kind === 'handed-off' || outcome.kind === 'pending')
      return this.input.log(
        `Expo receipt for push ${check.key}: ${outcome.kind}`,
      );

    this.refused(check.key, outcome);

    if (outcome.kind === 'unregistered')
      return this.input.registrations.invalidate(check.deviceId, check.token);
  }

  private async receipt(id: string): Promise<ReceiptOutcome> {
    const response = await this.post(
      'getReceipts',
      { ids: [id] },
      this.stop.signal,
    );

    if (response.kind !== 'response') return response;

    const receipts = ReceiptResponse.safeParse(response.data).data?.data;

    if (!receipts) {
      this.rejected.report('malformed push receipt');

      return { kind: 'rejected', reason: 'malformed receipt' };
    }

    const receipt = Object.hasOwn(receipts, id) ? receipts[id] : undefined;

    if (!receipt) return { kind: 'pending' };

    return receipt.status === 'ok'
      ? { kind: 'handed-off' }
      : failure(receipt.details?.error);
  }

  private retry(key: string, entry: Outgoing, refusal: Refusal): void {
    if (this.sending !== key || this.queue.has(key)) return;

    if (entry.attempt + 1 >= sendAttempts)
      return this.refused(key, {
        ...refusal,
        reason: `${refusal.reason} after ${sendAttempts} attempts`,
      });

    this.makeRoom();
    this.queue.set(key, {
      ...entry,
      attempt: entry.attempt + 1,
      dueAt: Date.now() + millisecondsPerSecond * 2 ** entry.attempt,
    });
  }

  // By its error code only: Expo's message may quote a Device token.
  private refused(key: string, refusal: Refusal): void {
    this.input.log(`Expo refused push ${key}: ${refusal.reason}`);
  }

  private async ticket(message: ExpoMessage): Promise<PushTicket> {
    const response = await this.post('send', message, this.stop.signal);

    if (response.kind !== 'response') return response;

    const ticket = TicketResponse.safeParse(response.data).data?.data;

    if (!ticket) {
      this.rejected.report('malformed push ticket');

      return { kind: 'rejected', reason: 'malformed ticket' };
    }

    return ticket.status === 'ok'
      ? { kind: 'accepted', receiptId: ticket.id }
      : failure(ticket.details?.error);
  }

  private async post(
    operation: 'send' | 'getReceipts',
    data: ExpoMessage | ReceiptRequest,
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

      if (response.ok) return this.readResponse(response);

      return {
        kind:
          response.status === tooManyRequests || response.status >= serviceError
            ? 'retry'
            : 'rejected',
        reason: await requestError(response),
      };
    } catch {
      return { kind: 'retry', reason: 'network failure' };
    }
  }
  private async readResponse(response: Response): Promise<ExpoResult> {
    try {
      return { kind: 'response', data: await response.json() };
    } catch {
      this.rejected.report('invalid successful response JSON');

      return { kind: 'rejected', reason: 'invalid response JSON' };
    }
  }
}

const RequestErrors = z.object({
  errors: z.array(z.object({ code: z.string() })),
});

// Expo names a refused request in `errors[].code`; the status stands in when it does not.
async function requestError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined);
  const code = RequestErrors.safeParse(body).data?.errors[0]?.code;
  const status = `HTTP ${response.status}`;

  return code ? `${status} ${code}` : status;
}

function reportPushFailure(): void {
  console.error('A Session push notification could not be processed');
}
