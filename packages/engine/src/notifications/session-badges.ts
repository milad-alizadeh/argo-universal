import type { Sessions } from '../sessions';
import type { ExpoPush } from './expo-push';
import { pushLifetimeMs } from './options';
import type { PushRegistrations } from './push-registrations';

const badgeCollapseId = 'argo-session-badge';

// Let a burst of count changes settle into one badge.
const badgeDelayMs = 300;

// One key per Device, so the outbox sends only its latest Session badge.
const badgeKey = (deviceId: string): string => `badge:${deviceId}`;

/** Sends each badge-enabled phone the Session badge count as it changes. */
export class SessionBadgeUpdates {
  private devices: ReadonlyMap<string, string> = new Map();
  private watcher?: AbortController;
  private latest?: number;
  private readonly stopRegistrations: () => void;

  public constructor(
    private readonly counts: Sessions['counts'],
    registrations: PushRegistrations,
    private readonly outbox: ExpoPush,
  ) {
    this.stopRegistrations = registrations.observeBadgeDevices((devices) =>
      this.registrationsChanged(devices),
    );
  }

  public close(): void {
    this.stopRegistrations();
    this.stopCounts();
  }

  private registrationsChanged(devices: ReadonlyMap<string, string>): void {
    const previous = this.devices;
    this.devices = devices;

    for (const id of previous.keys()) {
      if (!devices.has(id)) this.outbox.cancel(badgeKey(id));
    }

    if (devices.size === 0) {
      this.stopCounts();
    } else if (!this.watcher) {
      const watcher = new AbortController();
      this.watcher = watcher;
      void this.observe(watcher.signal).catch(() => {
        if (watcher.signal.aborted) return;
        this.stopCounts();
        console.error('Could not observe Session badges');
      });
    } else if (this.latest !== undefined) {
      for (const [id, token] of devices)
        if (previous.get(id) !== token) this.send(id, token, this.latest);
    }
  }

  private async observe(signal: AbortSignal): Promise<void> {
    for await (const { attention } of this.counts(signal)) {
      if (signal.aborted || this.latest === attention) continue;
      this.latest = attention;

      for (const [id, token] of this.devices) {
        this.send(id, token, attention);
      }
    }
  }

  private send(deviceId: string, token: string, count: number): void {
    const message = { to: token, badge: count, collapseId: badgeCollapseId };

    this.outbox.send(badgeKey(deviceId), {
      deviceId,
      message: () => message,
      notBefore: Date.now() + badgeDelayMs,
      until: Date.now() + pushLifetimeMs,
    });
  }

  private stopCounts(): void {
    this.watcher?.abort();
    this.watcher = undefined;
    this.latest = undefined;
  }
}
