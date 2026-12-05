import { createHash } from 'node:crypto';
import {
  needsInputNotificationChannel,
  type NotificationEvent,
} from '@repo/contracts';
import { ExpoPush, type ExpoMessage } from './expo-push';
import { notificationQueueLimit } from './options';
import type { PushRegistrations } from './push-registrations';

type InputEvent = Extract<NotificationEvent, { kind: 'input_requested' }>;

type PendingPush = {
  deviceId: string;
  event: InputEvent;
  attempt: number;
  dueAt: number;
};

const dispatchDelayMs = 300;
const sendIntervalMs = 40;
const pushLifetimeMs = 60_000;
const sendAttempts = 3;
const receiptDelayMs = 15 * 60_000;
const receiptLimit = 256;

function inputMessage(
  serverPublicKey: string,
  event: InputEvent,
  token: string,
): ExpoMessage {
  const eventKey = createHash('sha256')
    .update(`${event.serverId}:${event.id}`)
    .digest('base64url');

  return {
    to: token,
    title: 'Needs your input',
    sound: 'default',
    channelId: needsInputNotificationChannel,
    collapseId: eventKey,
    tag: eventKey,
    threadId: `${event.serverId}:${event.sessionId}`,
    ttl: pushLifetimeMs / 1000,
    data: {
      argoServerId: serverPublicKey,
      argoSessionId: event.sessionId,
      argoRequestId: event.requestId,
      argoNotificationId: event.id,
    },
  };
}

export class PushDelivery {
  private readonly pending = new Map<string, PendingPush>();
  private readonly receipts = new Set<ReturnType<typeof setTimeout>>();
  private readonly stop = new AbortController();
  private readonly expo = new ExpoPush();
  private timer?: ReturnType<typeof setTimeout>;
  private dispatching = false;
  private nextSend = 0;

  public constructor(
    private readonly serverPublicKey: string,
    private readonly registrations: PushRegistrations,
    private readonly eligible: (deviceId: string, event: InputEvent) => boolean,
  ) {}

  public enqueue(event: InputEvent): void {
    for (const deviceId of this.registrations.list()) {
      if (!this.eligible(deviceId, event)) continue;
      const key = JSON.stringify([deviceId, event.id]);
      if (this.pending.has(key)) continue;
      this.makeRoom();
      this.pending.set(key, {
        deviceId,
        event,
        attempt: 0,
        dueAt: Date.now() + dispatchDelayMs,
      });
    }

    this.schedule();
  }

  public suppress(deviceId: string, sessionId: string): void {
    for (const [key, delivery] of this.pending)
      if (
        delivery.deviceId === deviceId &&
        delivery.event.sessionId === sessionId
      )
        this.pending.delete(key);
  }

  public close(): void {
    this.stop.abort();
    clearTimeout(this.timer);
    for (const receipt of this.receipts) clearTimeout(receipt);
    this.receipts.clear();
    this.pending.clear();
  }

  private makeRoom(): void {
    if (this.pending.size < notificationQueueLimit) return;
    const first = this.pending.keys().next().value;
    if (first !== undefined) this.pending.delete(first);
  }

  private schedule(): void {
    clearTimeout(this.timer);
    if (this.dispatching || this.stop.signal.aborted || this.pending.size === 0)
      return;

    const dueAt = Math.min(
      ...[...this.pending.values()].map((entry) => entry.dueAt),
    );
    this.timer = setTimeout(
      () => this.dispatch(),
      Math.max(dueAt, this.nextSend) - Date.now(),
    );
    this.timer.unref();
  }

  private dispatch(): void {
    const next = [...this.pending].find(
      ([, delivery]) => delivery.dueAt <= Date.now(),
    );
    if (!next) return this.schedule();
    const [key, delivery] = next;
    this.pending.delete(key);
    this.dispatching = true;

    void this.deliver(key, delivery)
      .catch(reportPushFailure)
      .finally(() => {
        this.dispatching = false;
        this.schedule();
      });
  }

  private async deliver(key: string, delivery: PendingPush): Promise<void> {
    const { deviceId, event, attempt } = delivery;
    const now = Date.now();
    if (
      this.stop.signal.aborted ||
      event.occurredAt + pushLifetimeMs <= now ||
      !this.eligible(deviceId, event)
    )
      return;

    const token = this.registrations.token(deviceId);
    if (!token) return;
    this.nextSend = now + sendIntervalMs;

    const ticket = await this.expo.send(
      inputMessage(this.serverPublicKey, event, token),
      this.stop.signal,
    );
    if (this.stop.signal.aborted) return;

    if (ticket.kind === 'unregistered') {
      await this.registrations.invalidate(deviceId, token);
    } else if (ticket.kind === 'accepted') {
      console.info(
        `Expo accepted Session notification ${event.id} for Device ${deviceId}`,
      );
      this.checkReceipt({
        receiptId: ticket.receiptId,
        deviceId,
        token,
        eventId: event.id,
        attempt: 0,
      });
    } else if (ticket.kind === 'retry' && attempt + 1 < sendAttempts) {
      this.makeRoom();
      this.pending.set(key, {
        ...delivery,
        attempt: attempt + 1,
        dueAt: Date.now() + 1000 * 2 ** attempt,
      });
    }
  }

  private checkReceipt(check: ReceiptCheck): void {
    if (this.receipts.size >= receiptLimit || this.stop.signal.aborted) return;
    const timer = setTimeout(() => {
      this.receipts.delete(timer);
      void this.readReceipt(check).catch(reportPushFailure);
    }, receiptDelayMs);

    timer.unref();
    this.receipts.add(timer);
  }

  private async readReceipt(check: ReceiptCheck): Promise<void> {
    const outcome = await this.expo.receipt(check.receiptId, this.stop.signal);
    if (this.stop.signal.aborted) return;

    if (outcome === 'unregistered') {
      await this.registrations.invalidate(check.deviceId, check.token);
    } else if (
      (outcome === 'pending' || outcome === 'retry') &&
      check.attempt < 2
    ) {
      this.checkReceipt({ ...check, attempt: check.attempt + 1 });
    } else {
      console.info(
        `Expo receipt for Session notification ${check.eventId} on Device ${check.deviceId}: ${outcome}`,
      );
    }
  }
}

interface ReceiptCheck {
  receiptId: string;
  eventId: string;
  deviceId: string;
  token: string;
  attempt: number;
}

function reportPushFailure(): void {
  console.error('A Session push notification could not be processed');
}
