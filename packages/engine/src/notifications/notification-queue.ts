import type { NotificationEvent } from '@repo/contracts';
import { NotificationAttention } from './attention';
import { notificationQueueLimit, type NotificationOptions } from './options';
import { schedulePush } from './push-timer';
import {
  NotificationReadOuts,
  type NotificationReadOutSource,
} from './read-outs';

// How soon to look again while a Read-out of the same Turn plays.
const speakingCheckMs = 150;

/** A Notification offered to one transport for one Device. */
export interface QueuedNotification {
  deviceId: string;
  event: NotificationEvent;
  expiresAt: number;
  /**
   * Claims the Notification for a send now. A transport that sends later
   * claims it again before every send. False drops that send: either the
   * Notification no longer applies, or its Read-out plays on this Device and
   * the queue takes it back to offer again once the Read-out ends.
   */
  claim: () => boolean;
}

/** Carries Notifications to Devices and reports when it has taken one. */
export interface NotificationTransport {
  /** The Devices this transport reaches now. */
  devices: () => Iterable<string>;
  /**
   * Carries `notification`. Returns true once the transport has taken it.
   * Until then the queue offers it again every retry interval, and the Device
   * takes it by acknowledging it.
   */
  offer: (notification: QueuedNotification) => boolean;
}

interface Queued {
  event: NotificationEvent;
  expiresAt: number;
  nextAt: number;
  offered: boolean;
  awaiting: Set<NotificationTransport>;
}

interface NotificationQueueInput {
  options: Required<NotificationOptions>;
  conversation?: NotificationReadOutSource;
  /** Whether the Session still owes the person this Notification. */
  stillApplies: (event: NotificationEvent) => boolean;
  /** Each decision about one Device: offered, or why not. */
  log?: (line: string) => void;
}

/** Why a Notification does not go to a Device. */
export type NotificationSkip =
  | 'the Device shows its Session'
  | 'its Read-out was heard on the Device'
  | 'it no longer applies';

/**
 * Every Device's Notifications, keyed by Device and Notification. It decides
 * when a Notification goes to a Device and whether it still should; the
 * transports only carry it.
 */
export class NotificationQueue {
  private readonly transports = new Set<NotificationTransport>();
  private readonly devices = new Map<string, Map<string, Queued>>();
  private readonly attention: NotificationAttention;
  private readonly readOuts: NotificationReadOuts;
  private cancelWake?: () => void;

  public constructor(private readonly input: NotificationQueueInput) {
    this.attention = new NotificationAttention(
      input.options.attentionLeaseMs,
      input.options.now,
    );
    this.readOuts = new NotificationReadOuts(input.conversation);
  }

  public attach(transport: NotificationTransport): void {
    this.transports.add(transport);
  }

  public detach(transport: NotificationTransport): void {
    this.transports.delete(transport);

    for (const queued of this.devices.values())
      for (const entry of queued.values()) entry.awaiting.delete(transport);
  }

  /** A Connection on `deviceId` shows `sessionId`, or no Session. */
  public view(
    connectionId: string,
    deviceId: string,
    sessionId: string | null,
  ): void {
    this.attention.report(connectionId, deviceId, sessionId);

    if (sessionId === null) return;

    const queued = this.devices.get(deviceId);

    for (const [id, entry] of queued ?? [])
      if (entry.event.sessionId === sessionId) queued?.delete(id);
  }

  public forget(connectionId: string): void {
    this.attention.forget(connectionId);
  }

  public publish(event: NotificationEvent): void {
    const recipients = this.recipients();

    if (recipients.size === 0)
      this.log(event.id, 'held for no Device: none takes notifications');

    for (const [deviceId, transports] of recipients) {
      const skip = this.skip(deviceId, event);

      if (skip) this.log(event.id, `skipped for ${deviceId}: ${skip}`);
      else this.admit(deviceId, event, transports);
    }

    this.wake();
  }

  public acknowledge(transport: NotificationTransport, id: string): boolean {
    for (const queued of this.devices.values()) {
      const entry = queued.get(id);

      if (entry && !this.expired(entry) && entry.awaiting.delete(transport))
        return true;
    }

    return false;
  }

  public close(): void {
    this.cancelWake?.();
    this.devices.clear();
    this.transports.clear();
    this.readOuts.close();
  }

  private recipients(): Map<string, Set<NotificationTransport>> {
    const recipients = new Map<string, Set<NotificationTransport>>();

    for (const transport of this.transports)
      for (const deviceId of transport.devices())
        recipients.set(
          deviceId,
          (recipients.get(deviceId) ?? new Set()).add(transport),
        );

    return recipients;
  }

  private admit(
    deviceId: string,
    event: NotificationEvent,
    awaiting: Set<NotificationTransport>,
  ): void {
    const queued = this.devices.get(deviceId) ?? new Map<string, Queued>();
    this.devices.set(deviceId, queued);

    // One completion per Session: a newer one replaces any not yet offered.
    if (event.kind === 'turn_ended')
      for (const [id, entry] of queued)
        if (
          !entry.offered &&
          entry.event.kind === 'turn_ended' &&
          entry.event.sessionId === event.sessionId
        )
          queued.delete(id);

    if (queued.size >= notificationQueueLimit) {
      const oldest = queued.keys().next().value;

      if (oldest !== undefined) queued.delete(oldest);
    }

    queued.set(event.id, {
      event,
      expiresAt: event.occurredAt + this.input.options.lifetimeMs,
      nextAt: this.now() + this.delay(deviceId, event),
      offered: false,
      awaiting,
    });
  }

  private wake(): void {
    this.cancelWake?.();
    let next = Infinity;

    for (const [deviceId, queued] of this.devices)
      for (const entry of queued.values())
        next = Math.min(next, this.visit(deviceId, queued, entry));

    if (next !== Infinity)
      this.cancelWake = schedulePush(() => this.wake(), next - this.now());
  }

  /** Offers `entry` if it is due, and says when to look at it again. */
  private visit(
    deviceId: string,
    queued: Map<string, Queued>,
    entry: Queued,
  ): number {
    const dropped = this.dropReason(deviceId, entry);

    if (dropped !== undefined) {
      if (dropped)
        this.log(entry.event.id, `dropped for ${deviceId}: ${dropped}`);
      queued.delete(entry.event.id);

      return Infinity;
    }

    if (entry.nextAt <= this.now()) this.offer(deviceId, entry);

    return entry.awaiting.size > 0 ? entry.nextAt : Infinity;
  }

  private offer(deviceId: string, entry: Queued): void {
    if (this.held(deviceId, entry.event)) {
      entry.nextAt = this.now() + speakingCheckMs;

      return;
    }

    if (!entry.offered) this.log(entry.event.id, `offered to ${deviceId}`);
    entry.offered = true;
    entry.nextAt = this.now() + this.input.options.retryMs;

    for (const transport of entry.awaiting)
      if (
        transport.offer({
          deviceId,
          event: entry.event,
          expiresAt: entry.expiresAt,
          claim: () => this.claim(deviceId, entry, transport),
        })
      )
        entry.awaiting.delete(transport);
  }

  private claim(
    deviceId: string,
    entry: Queued,
    transport: NotificationTransport,
  ): boolean {
    const dropped = this.expired(entry)
      ? 'expired before a Device took it'
      : this.skip(deviceId, entry.event);

    if (dropped) {
      this.log(entry.event.id, `not sent to ${deviceId}: ${dropped}`);

      return false;
    }

    if (!this.held(deviceId, entry.event)) return true;

    this.takeBack(deviceId, entry, transport);

    return false;
  }

  /** Waits for `transport` again, unless a newer completion for the Session waits already. */
  private takeBack(
    deviceId: string,
    entry: Queued,
    transport: NotificationTransport,
  ): void {
    const queued = this.devices.get(deviceId) ?? new Map<string, Queued>();
    this.devices.set(deviceId, queued);
    const current = queued.get(entry.event.id);

    if (!current && this.newerCompletionWaits(queued, entry.event)) return;

    const waiting = current ?? {
      ...entry,
      offered: false,
      awaiting: new Set(),
    };

    waiting.awaiting.add(transport);
    waiting.nextAt = this.now() + speakingCheckMs;

    queued.set(entry.event.id, waiting);
    this.wake();
  }

  private newerCompletionWaits(
    queued: Map<string, Queued>,
    event: NotificationEvent,
  ): boolean {
    return [...queued.values()].some(
      (entry) =>
        !entry.offered &&
        entry.event.kind === 'turn_ended' &&
        entry.event.sessionId === event.sessionId,
    );
  }

  // Why the queued entry leaves: '' when every transport took it, so nothing is worth logging.
  private dropReason(deviceId: string, entry: Queued): string | undefined {
    if (entry.awaiting.size === 0) return '';

    if (this.expired(entry)) return 'expired before a Device took it';

    return this.skip(deviceId, entry.event);
  }

  private skip(
    deviceId: string,
    event: NotificationEvent,
  ): NotificationSkip | undefined {
    if (this.attention.includes(deviceId, event.sessionId))
      return 'the Device shows its Session';

    if (event.kind === 'turn_ended' && this.readOuts.heard(deviceId, event))
      return 'its Read-out was heard on the Device';

    return this.input.stillApplies(event) ? undefined : 'it no longer applies';
  }

  private log(id: string, decision: string): void {
    this.input.log?.(`Notification ${id} ${decision}`);
  }

  // Give a Read-out that may play on this Device time to finish on its own.
  private delay(deviceId: string, event: NotificationEvent): number {
    return event.kind === 'turn_ended' &&
      this.readOuts.mayHear(deviceId, event.sessionId)
      ? this.input.options.readOutGraceMs
      : 0;
  }

  private held(deviceId: string, event: NotificationEvent): boolean {
    return (
      event.kind === 'turn_ended' && this.readOuts.isSpeaking(deviceId, event)
    );
  }

  private expired(entry: Queued): boolean {
    return entry.expiresAt <= this.now();
  }

  private now(): number {
    return this.input.options.now();
  }
}
