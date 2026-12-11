import type { NotificationPushRoute } from '@repo/contracts';
import { createRejectionCounter } from '@repo/machine-log';
import {
  describeRefusal,
  failure,
  type Refusal,
  requestError,
} from './expo-refusal';
import { ReceiptResponse, TicketResponse } from './expo-responses';
import { notificationQueueLimit } from './options';
import type { PushRegistrations } from './push-registrations';
import { pause, schedulePush } from './push-timer';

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

// A test push lives a minute, and its receipt is read a few seconds after Expo takes it.
const probeTtlSeconds = 60;

const probeReceiptDelayMs = 3000;

const probeReceiptChecks = 4;

/** One Expo push message. The outbox adds its time to live. */
export interface OutboxMessage {
  to: string;
  title?: string;
  body?: string;
  data?: NotificationPushRoute;
  sound?: 'default';
  threadId?: string;
  collapseId?: string;
  tag?: string;
  channelId?: string;
  badge?: number;
}

type ExpoMessage = OutboxMessage & { ttl: number };

type PushTicket = { kind: 'accepted'; receiptId: string } | Refusal;

type ReceiptOutcome = { kind: 'handed-off' } | { kind: 'pending' } | Refusal;

type ReceiptRequest = { ids: string[] };

type ExpoResult =
  | { kind: 'response'; data: unknown }
  | (Refusal & { kind: 'retry' | 'rejected' });

interface ExpoPushInput {
  registrations: Pick<PushRegistrations, 'invalidate'>;
  log: (line: string) => void;
  fetch?: typeof globalThis.fetch;
}

/** What Expo answered a test push: refused with its code, or accepted with its ticket and the receipt read so far. */
export type PushProbe =
  | Refusal
  | {
      kind: 'accepted';
      ticketId: string;
      receipt: ReceiptOutcome;
    };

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

  /**
   * Sends `message` now, outside the queue, then reads its receipt a few times: what a diagnostic test reports.
   * A receipt Expo has not written yet stays pending.
   */
  public async probe(message: OutboxMessage): Promise<PushProbe> {
    const ticket = await this.ticket({ ...message, ttl: probeTtlSeconds });

    if (ticket.kind !== 'accepted') return ticket;

    let receipt: ReceiptOutcome = { kind: 'pending' };

    for (let check = 0; check < probeReceiptChecks; check += 1) {
      await pause(probeReceiptDelayMs, this.stop.signal);

      if (this.stop.signal.aborted) break;
      receipt = await this.receipt(ticket.receiptId);

      if (receipt.kind !== 'pending' && receipt.kind !== 'retry') break;
    }

    return { kind: 'accepted', ticketId: ticket.receiptId, receipt };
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
    this.input.log(`Expo refused push ${key}: ${describeRefusal(refusal)}`);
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

function reportPushFailure(): void {
  console.error('A Session push notification could not be processed');
}
